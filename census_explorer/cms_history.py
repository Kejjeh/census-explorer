"""Build a local New York panel from reviewed annual CMS hospital cost report CSVs."""
import argparse
import csv
import datetime as dt
import hashlib
import io
import json
import re
import tempfile
from collections import Counter
from decimal import Decimal
from pathlib import Path

from .atlas import HCRIS_SHA
from .config import CONFIG_DIR


SOURCES = CONFIG_DIR / 'cms_history_sources.json'
REVIEW = json.loads((CONFIG_DIR / 'cms_review.json').read_bytes())
# Two short periods in the original CMS files end just before the edition year.
PRIOR_PERIODS = {
    (2012, '7716', '330409', '2011-10-17', '2011-12-31'),
    (2019, '671156', '331320', '2018-10-15', '2018-12-31'),
}


def prior_period(year, report, ccn, start, end, digest):
    return ((year, report, ccn, start.isoformat(), end.isoformat()) in PRIOR_PERIODS
            and REVIEW[str(year)]['sha256'] == digest)

REVIEWED_2024 = {
    'sha256': HCRIS_SHA,
    'retrieved_utc': '2026-12-13T00:48:14.848859+00:00',
    'url': 'https://data.cms.gov/sites/default/files/2026-10/46b1f5a0-a9dd-4431-beee-2ee7194b4135/CostReport_2024_Final.csv',
}
MEASURES = {
    'npr': 'Net Patient Revenue',
    'expense': 'Less Total Operating Expense',
    'income': 'Net Income',
    'service_income': 'Net Income from Service to Patients',
    'medicaid': 'Net Revenue from Medicaid',
    'cash': 'Cash on Hand and in Banks',
    'current_assets': 'Total Current Assets',
    'current_liabilities': 'Total Current Liabilities',
    'salary': 'Total Salaries From Worksheet A',
    'fte': 'FTE - Employees on Payroll',
    'assets': 'Total Assets',
    'liabilities': 'Total Liabilities',
    'temporary_investments': 'Temporary Investments',
    'depreciation': 'Depreciation Cost',
    'uncompensated_care': 'Cost of Uncompensated Care',
}
IDENTITY = {'State Code', 'Provider CCN', 'rpt_rec_num', 'Hospital Name',
            'Fiscal Year Begin Date', 'Fiscal Year End Date'}


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def utc_now():
    return dt.datetime.now(dt.timezone.utc)


def unique_fields(pairs):
    fields = dict(pairs)
    if len(fields) != len(pairs):
        raise ValueError('Duplicate JSON field in CMS catalog or review pins')
    return fields


def amount(s):
    s = s.strip()
    if s in ('', 'Not Available', 'Not Applicable'):
        return None
    if not re.fullmatch(r'[+-]?[0-9]{1,20}(?:\.[0-9]{1,4})?', s):
        raise ValueError('Invalid or out-of-precision financial measure')
    return Decimal(s)


def parse(raw, year, meta):
    """Validate national CSV structure, retain every NY report and measure missingness."""
    rows = csv.DictReader(io.StringIO(raw.decode('utf-8-sig'), newline=''), strict=True)
    names = rows.fieldnames or []
    missing = (IDENTITY | set(MEASURES.values())) - set(names)
    if missing or len(names) != len(set(names)):
        raise ValueError(f'Changed CMS schema for {year}, missing {sorted(missing)} or duplicate field')
    seen, reports = set(), []
    digest = sha(raw)
    modified = dt.date.fromisoformat(meta['publisher_modified'])
    for r in rows:
        if None in r or None in r.values() or not r['State Code'].strip():
            raise ValueError(f'Invalid CSV record {rows.line_num} in {year}')
        report = r['rpt_rec_num'].strip()
        if not re.fullmatch('[0-9]+', report) or report in seen:
            raise ValueError(f'Invalid or duplicate report for {year}')
        seen.add(report)
        if r['State Code'].strip() != 'NY':
            continue
        ccn = r['Provider CCN'].strip()
        start, end = (dt.datetime.strptime(r['Fiscal Year '+k+' Date'], '%m/%d/%Y').date()
                      for k in ('Begin', 'End'))
        days = (end - start).days + 1
        if (not re.fullmatch('[0-9A-Z]{6}', ccn) or days < 1 or start.year > year
                or (end.year < year and not prior_period(year, report, ccn, start, end, digest))):
            raise ValueError(f'Invalid NY identifier or fiscal period in {year} report {report}')
        reports.append(dict(vintage_year=year, report_id=report, ccn=ccn,
                            provider_name=r['Hospital Name'], fiscal_start=start, fiscal_end=end,
                            period_days=days, irregular_period=days not in (365, 366),
                            publisher_modified=modified, url=meta['url'], source_sha256=digest,
                            **{k: amount(r[field]) for k, field in MEASURES.items()}))
    if not reports:
        raise ValueError(f'No New York reports in {year}')
    counts = Counter(r['ccn'] for r in reports)
    coverage = dict(rows=len(reports), national_rows=len(seen), ccn_count=len(counts),
                    multiple_report_ccns=sum(n > 1 for n in counts.values()),
                    irregular_periods=sum(r['irregular_period'] for r in reports),
                    ending_outside_vintage=sum(r['fiscal_end'].year != year for r in reports),
                    populated={k: sum(r[k] is not None for r in reports) for k in MEASURES})
    return reports, coverage


def build(out, hcris=None, inputs=None, pins=None):
    """Require the approved release or explicit year-by-year URL, digest and retrieval time."""
    import pyarrow as pa
    import pyarrow.parquet as pq

    if out.exists():
        raise FileExistsError(out)
    catalog = json.loads(SOURCES.read_bytes(), object_pairs_hook=unique_fields)
    available = catalog.pop('sources')
    selected = json.loads(pins.read_bytes(), object_pairs_hook=unique_fields) if pins else {}
    if inputs is not None:
        if not inputs.is_dir():
            raise ValueError('Missing CMS input folder')
        unreviewed = [k for k in available if (inputs / f'CostReport_{k}_Final.csv').exists()
                      and k not in selected and not (k == '2024' and hcris is not None)]
        if unreviewed:
            raise ValueError(f'Unreviewed CMS inputs need pins for {unreviewed}')
    if hcris is not None:
        if '2024' in selected:
            raise ValueError('Use only one 2024 source')
        selected['2024'] = REVIEWED_2024
    if not selected or set(selected) - set(available):
        raise ValueError('Select reviewed CMS editions from 2011 through 2024')
    panel, sources, seen = [], {}, set()
    for key, pin in sorted(selected.items()):
        desc = available[key]
        if pin['url'] != desc['url'] or (key == '2024' and pin['sha256'] != HCRIS_SHA):
            raise ValueError(f'Unrecognized vintage or source for {key}')
        timestamp = dt.datetime.fromisoformat(pin['retrieved_utc'])
        if timestamp.utcoffset() != dt.timedelta(0) or timestamp.date() < dt.date.fromisoformat(desc['publisher_modified']):
            raise ValueError('Retrieval must be UTC and on or after this release')
        if timestamp > utc_now():
            raise ValueError('Retrieval timestamp is in the future')
        if key == '2024' and hcris is not None:
            path = hcris
        elif inputs is not None:
            path = inputs / desc['url'].rsplit('/', 1)[1]
        else:
            raise ValueError('Supply --inputs for additional editions')
        raw = path.read_bytes()
        if sha(raw) != pin['sha256']:
            raise ValueError(f'Checksum mismatch in {key}')
        reports, coverage = parse(raw, int(key), desc)
        ids = {r['report_id'] for r in reports}
        if ids & seen:
            raise ValueError('Review repeated New York report numbers across CMS editions')
        seen.update(ids)
        panel.extend(reports)
        sources[key] = {**desc, **coverage, 'sha256': sha(raw), 'bytes': len(raw),
                        'retrieved_utc': timestamp.isoformat()}
    schema = pa.schema([
        ('vintage_year', pa.int16()), ('report_id', pa.string()), ('ccn', pa.string()),
        ('provider_name', pa.string()), ('fiscal_start', pa.date32()), ('fiscal_end', pa.date32()),
        ('period_days', pa.int32()), ('irregular_period', pa.bool_()), ('publisher_modified', pa.date32()),
        ('url', pa.string()), ('source_sha256', pa.string()),
        *((k, pa.decimal128(24, 4)) for k in MEASURES),
    ])
    table = pa.Table.from_pylist(panel, schema=schema).sort_by([('vintage_year','ascending'),('report_id','ascending')])
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as temp:
        stage = Path(temp) / 'panel'
        stage.mkdir()
        path = stage / 'cms_reports.parquet'
        pq.write_table(table, path, compression='zstd')
        if not pq.read_table(path).equals(table):
            raise ValueError('CMS Parquet round trip mismatch')
        manifest = dict(catalog=catalog, sources=sources, columns=MEASURES, rows=len(panel),
                        omitted_editions=sorted(set(available) - set(selected)),
                        transform_sha256=sha(Path(__file__).read_bytes()), pyarrow=pa.__version__,
                        files={path.name: sha(path.read_bytes())})
        (stage / 'manifest.json').write_text(json.dumps(manifest, indent=2, sort_keys=True)+'\n', encoding='utf8')
        stage.rename(out)
    return manifest


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--hcris', type=Path, help='Original pinned FY2024 CSV from the Atlas release')
    parser.add_argument('--inputs', type=Path, help='Directory of downloaded annual CMS CSVs')
    parser.add_argument('--pins', type=Path, help='JSON keyed by reviewed source year')
    parser.add_argument('--out', type=Path, required=True)
    info = build(**vars(parser.parse_args()))
    print('CMS NY reports', info['rows'], 'included editions', sorted(info['sources']))
