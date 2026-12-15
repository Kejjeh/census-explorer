"""Static front door for the hospital atlas, rendered from the verified registry."""
from html import escape
from itertools import groupby
from urllib.parse import quote


def _project(point):
    lon, lat = point[:2]
    return round((lon + 80) * 75), round((45.3 - lat) * 102)


def _reduce_path(points, tolerance=0.8):
    """Simplify a display-only polyline in projected pixels."""
    if len(points) <= 2:
        return points
    (x, y), (end_x, end_y) = points[0], points[-1]
    dx, dy = end_x - x, end_y - y
    span = dx * dx + dy * dy
    def squared_distance(p):
        t = max(0, min(1, ((p[0]-x)*dx + (p[1]-y)*dy)/span)) if span else 0
        return (p[0]-x-t*dx)**2 + (p[1]-y-t*dy)**2
    cut = max(range(1, len(points)-1), key=lambda i: squared_distance(points[i]))
    if squared_distance(points[cut]) <= tolerance*tolerance:
        return [points[0], points[-1]]
    return _reduce_path(points[:cut+1], tolerance)[:-1] + _reduce_path(points[cut:], tolerance)


def map_preview(geo):
    parts = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 650 493" fill="none">',
             '<g fill="#daebe0" stroke="#749b88" stroke-width=".8" stroke-linejoin="round" fill-rule="evenodd">']
    for feature in geo["counties"]["features"]:
        geom = feature["geometry"]
        polygons = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
        paths = []
        for polygon in polygons:
            for ring in polygon:
                points = [p for p, _ in groupby(map(_project, ring))]
                points = _reduce_path(points)
                if len(set(points)) < 3:
                    continue
                paths.append("M" + " ".join(f"{x},{y}" for x, y in points) + "Z")
        if paths:
            parts.append('<path d="' + "".join(paths) + '"/>')
    parts.append('</g><g fill="#0b6657" stroke="#fff" stroke-width=".65">')
    for point in geo["points"].values():
        x, y = _project(point)
        parts.append(f'<circle cx="{x}" cy="{y}" r="2.65"/>')
    parts.append('</g></svg>')
    return "".join(parts)


def finder_list(sites):
    hospitals = sorted((s for s in sites if s["type_group"] == "hospital"),
                       key=lambda s: (s["name"].casefold(), s["fac_id"]))
    rows = []
    for s in hospitals:
        ident = s["fac_id"]
        place = " · ".join(v for v in (s["city"], (s["county_name"] + " County") if s["county_name"] else "") if v)
        rows.append(f'<li><a href="../#hospitals/site/{quote(ident, safe="")}" data-pfi="{escape(ident)}">'
                    f'<strong>{escape(s["name"])}</strong><span>{escape(place)}</span></a></li>')
    return "\n".join(rows), len(rows)
