# Product principles

How to choose when two good options conflict. This page is short on purpose. The detail is in [product direction](PRODUCT_DIRECTION.md) for Census Explorer, [project context](platform/PROJECT_CONTEXT.md) for the hospital work, and the README's "What the interface insists on".

Lines marked **(inferred)** were read from the code and history, not from anything the owner wrote. Owner: correct or delete them.

## Who it is for

- **Census Explorer:** someone who must turn a question about a place into a brief that others will check. This audience is still a hypothesis.
- **The hospital Atlas:** someone investigating the activity, finances, access and competition of a named New York hospital.

## Principles

1. **Start from a question about a named place or hospital.** Do not change its scope along the way without saying so.
2. **Refuse rather than guess.** When the evidence is missing, say what is missing and stop.
3. **Unknown is not zero.** A published zero stays zero. A missing, withheld or suppressed value says which it is.
4. **State identifiers decide what a hospital is.** A site is its HFIS facility number. A CMS number, an operating certificate and an audited group are other things, shown side by side and never merged.
5. **Money belongs to the filing.** Never give one campus a filing that covers several.
6. **Every number carries its source, period and denominator,** on the page and in the export.
7. **Describe, don't diagnose.** A loss is not insolvency. A model estimate is research, shown with its error.
8. **The map, table, CSV and brief agree,** because one selection makes all of them.
9. **Hospitals come first, clinics are extra.** The hospital picker holds hospitals only. The directory opens on hospitals, adds extension sites only when asked, and says in every count which it covers. **(inferred)**
10. **It costs nothing to run.** Free public sources, no account, no paid API.

## The owner's calls

Record these in the [decision log](platform/DECISIONS.md). Do not settle them in code.

- Merges, publication and any new charge.
- A denominator, a match rule, a boundary equivalence or a hospital link.
- The five-year default. Pull request 16 says elapsed years were chosen on December 24, 2026; the decision log does not record it yet.

## Out of scope

- Patient records and private data.
- An AI answer layer over the data, a single trust or distress score, and claims of cause.
- Neighbourhood names, and any feature the data doesn't support.
