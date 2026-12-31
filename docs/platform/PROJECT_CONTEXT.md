# Inside New York Hospitals · project context

The Atlas serves people investigating NY hospital activity, finances, access and market competition. Start with an auditable question at a named hospital. Follow it into a reporting entity, geography or historical series without silently changing scope.

The December 2026 starting point is [draft PR 8](https://github.com/Kejjeh/census-explorer/pull/8), head 54690fbbe3fa69d104a6135162026fa36bef1c86. Production runs independently on gh-pages at 3a94fd1ff7632e75ff1e4e82cc1d309bcfb7606f. Main was 9db68c7c0ff10b0e1a4c58e81ce9e8cf0ba0ea8d. The PR is a source workbench on the Census repository. It does not contain the private build cache or all legacy hospital extractors.

- [Dashboard](https://kejjeh.github.io/census-explorer/atlas.html) has 14 routes, 218 current sites, 62 counties and optional case costs, prices and projects. Initial loads were reduced from 22 files to four on Explore and three on Markets.
- [Market example](https://kejjeh.github.io/census-explorer/atlas.html#markets/1176?zip=104&year=2024&base=2023&payer=Medicaid&view=areas) has 2019–24 grouped ZIP origin requests, masking, a 30-day browser save by choice, paired effects, briefs and workbooks. The direct [model lab](https://kejjeh.github.io/census-explorer/models/) has six rolling tests, calibration, peer groups and paired resampling. See [Atlas workbench](../ATLAS.md) for commands, limitations and scope.
- The source branch also contains small-share precision, ZIP sparklines and a model link that were not in the starting Atlas deployment. Prior approval review declined a data snapshot and generated dashboard publication. Do not resubmit those payloads.
- Preserve the existing website during development. Only use public and reviewed data. No employer data, patient records, secrets, paid services or automatic downloads. Recommended open-source dependencies and parallel independent review authorized for this project.

Start at [Handoff](HANDOFF.md) for the current checkpoint. See the [decision log](DECISIONS.md) before changing methodology.

## Financial intelligence update · 13 December 2026

The [deployed application](https://kejjeh.github.io/census-explorer/intelligence/) now opens the Executive dashboard. Historical links still open the site-specific views. Start future work from [Handoff](HANDOFF.md) and the phase-specific [acceptance register](ROADMAP.md). The owner emphasizes reproducibility, source inspection, meaningful financial definitions, independent audit, linked market maps and evidence on commercial mix. See [Research studio](STUDIO.md) for the distinction between operating results and service margins. Preserve the original release history and the later [publication scope](DECISIONS.md).
