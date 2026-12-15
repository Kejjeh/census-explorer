"""Hospital-level LabID measures from figures 16 and 26 of NY's 2024 HAI report."""
import re


def _cell(token):
    if token in (".", "NA"):
        return None
    if not re.fullmatch(r"(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?", token):
        raise ValueError(f"Unrecognized LabID table cell {token!r}")
    cleaned = token.replace(",", "")
    return float(cleaned) if "." in cleaned else int(cleaned)


def _figure_rows(pdf, first_page, figure, expected_counts, columns, axis):
    for offset, count in enumerate(expected_counts):
        page_no = first_page + offset
        lines = pdf.pages[page_no - 1].extract_text().splitlines()
        if not lines[0].startswith(f"Figure {figure}.") or f"Page {offset + 1} of 4" not in lines[0]:
            raise ValueError(f"Expected figure {figure} on page {page_no}")
        if axis not in lines or lines.index(axis) != 3 + count:
            raise ValueError(f"Unexpected number of hospital rows on page {page_no}")
        for line in lines[3:3 + count]:
            # Only the printed numeric columns precede the plotted intervals.
            # The pinned PDF splits individual words; Appendix 4 supplies display names.
            alias, *tokens = line.rsplit(None, columns)
            if len(tokens) != columns or not any(c.isalpha() for c in alias):
                raise ValueError(f"Unrecognized hospital row on page {page_no}: {line}")
            yield page_no, alias.rstrip("^").strip(), alias.endswith("^"), [_cell(t) for t in tokens]


def labid_rows(pdf):
    """Yield published rates and numeric evidence. Source omissions remain unavailable."""
    figures = _figure_rows(pdf, 49, 16, (40, 40, 40, 39), 7, "0.0 0.4 0.8 1.2 1.6 2.0 2.4")
    for page, alias, marked, cells in figures:
        community, community_rate, days, onset, raw_rate, predicted, sir = cells
        common = {"alias": alias, "page": page}
        yield dict(common, measure="C. difficile — community onset on admission", value=community_rate,
                   unit="per 100 admissions", numerator=community, denominator=None,
                   note="Figure 16 prints the event count and rate; the admission denominator is not printed.")
        yield dict(common, measure="C. difficile — hospital onset, raw incidence", value=raw_rate,
                   unit="per 10,000 patient-days", numerator=onset, denominator=days,
                   note="Figure 16. Unadjusted hospital-onset LabID incidence.")
        note = "Figure 16. NHSN standardized infection ratio; state reference 0.38."
        if sir is None:
            note += " State reports the ratio as unavailable."
        elif marked:
            note += " The state marks this hospital with a comparison symbol in the figure."
        yield dict(common, measure="C. difficile — hospital onset, standardized infection ratio", value=sir,
                   unit="observed / predicted infections", numerator=onset, denominator=predicted,
                   observed=onset, expected=predicted, note=note)

    figures = _figure_rows(pdf, 62, 26, (40, 40, 40, 36), 8, "0 1 2 3 4")
    for page, alias, _, cells in figures:
        admission_cases, admissions, admission_rate, days, blood, blood_rate, all_cases, all_rate = cells
        common = {"alias": alias, "page": page,
                  "note": "Figure 26. Unadjusted LabID rate. NYS did not perform a comparison to the state rate."}
        yield dict(common, measure="CRE — admission prevalence, all specimens", value=admission_rate,
                   unit="per 1,000 admissions", numerator=admission_cases, denominator=admissions)
        yield dict(common, measure="CRE — hospital onset, bloodstream", value=blood_rate,
                   unit="per 10,000 patient-days", numerator=blood, denominator=days)
        yield dict(common, measure="CRE — hospital onset, all specimens", value=all_rate,
                   unit="per 10,000 patient-days", numerator=all_cases, denominator=days)
