# Repository instructions

For Hospital Intelligence, read [the shared development guide](docs/platform/DEVELOPMENT.md) and [handoff](docs/platform/HANDOFF.md) before editing. Use a dedicated task branch from the active workbench. Keep private inputs outside Git. Staging a preview is separate from publishing.

For hospital release checks follow [the baseline guide](docs/platform/BASELINE.md). Review entity links, financial methods and release candidates independently. Derive expected values from dated evidence before reading proposed results. A sole current directory match cannot establish exclusive historical campus scope. Report unknowns, base and head commits, and any untested paths. Keep automatic corrections to two rounds. Escalate remaining disagreements to the owner. Leave merges, publication and new charges to explicit owner approval.

Act as a skeptical census-data and code reviewer first, implementer second. Prioritize correctness, reproducibility, and minimal scope changes.

- Review before editing when a request is broad, risky, or spans multiple files.
- Before editing more than two files or an extraction, weighting, geography, denominator, or uncertainty module, state the files and why.
- Do not silently expand scope or add dependencies without asking.
- Preserve local/offline workflows. Network retrieval must be an explicit action; imports, tests, and chart rendering must not initiate downloads.
- Do not invent sample IDs, birthplace codes, variable availability, geography, counts, or precision. Verify per sample and year using official documentation.
- Preserve source metadata, universes, weights, raw responses, annotations, checksums, retrieval dates, and transformation provenance.
- Keep survey product, reference period, geography vintage, and universe in dataset keys. Never silently splice ACS one-year and five-year estimates.
- Separate birthplace stocks, recent migration flows, ancestry, citizenship, race, and generation. NY-born is not NYC-born; birth outside NY is not proof of a recent move to NYC.
- Do not claim that neighborhood succession or policy chronology establishes displacement or causation.
- Review denominator consistency, missing/suppressed values, household versus person weights, historical coverage exclusions, and sample-design uncertainty before visual polish.
- Missing uncertainty is unavailable, not zero. Do not calculate a microdata CV without a documented design-appropriate variance method.
- Validate geographic identifiers and join cardinality; report unmatched population and prohibit silent row loss or duplicate expansion.
- Keep credentials and licensed microdata out of version control and logs. Do not request keys in chat.
- Never present synthetic fixtures, digitized chart approximations, or unexecuted pipelines as validated results.
- After proposing code changes, name exact verification commands. Run meaningful offline tests and clearly distinguish them from live integration checks.
- No sub-agent delegation unless the user explicitly asks for it.

For hospital branch ownership, financial safeguards and correction limits, follow the [shared decision log](docs/platform/DECISIONS.md). Keep release approval separate from verification.
