# Executive dashboard and Research studio

[Dashboard](https://kejjeh.github.io/census-explorer/intelligence/) · [Research](https://kejjeh.github.io/census-explorer/intelligence/#studio) · [Model evidence](https://kejjeh.github.io/census-explorer/intelligence/#evidence)

## Start with a question

Try **Lowest margins in Bronx 2024**. The result contains five eligible certificates whose current linked sites all fall in the Bronx. Check the year, location and count before interpreting the ranking. The service margin is the difference between net patient revenue and reported expenses divided by net patient revenue. Selecting a row opens its 2024 accounts or the historical finance page. A point can stand for several sites.

For the commercial question, choose 2024, **Broad commercial proxy** horizontally and **Operating margin** vertically. The graph shows 120 matched certificates out of 126. Select the narrow definition to review the 104 comparable certificates. The selection also follows links and exported records. Switch the vertical axis to service margin and review the same cohort. Select [SBH Health System](https://kejjeh.github.io/census-explorer/intelligence/#accounts?site=1176) to trace a difference between service and operating results. See [payer construction](PAYERS.md) and [financial reconciliation](ACCOUNTS.md).

Use slash to search hospitals, provider numbers, systems, certificates or workspace names. Arrow keys and Enter select a match. Escape closes results. The site picker and hospital links keep the selected PFI in the URL fragment. A star watches the individual site. A saved group freezes the sites linked to the current results. Filters, names and questions remain local. Groups and stars use browser storage when available. A share link carries no group membership, text searches or assumed rates. Clearing browser site data removes local lists.

## Calculation contract

Use one current-directory-linked, verified certificate per year, positive net patient revenue and a service identity within one dollar. For a county, require every currently linked site to be in that county, including sites outside the selected watchlist. Watchlists include whole certificates whenever any linked site is watched. The result describes those filings, with no allocation of their financial totals to individual campuses or residents. Changes in ownership, fiscal periods or linked facilities can break historical continuity. Use nominal dollars throughout.

The cohort changes when the year changes. The 2010–24 bars preserve the county and group and precede text and outcome filters. They use the ratio of sums. The ranked-measure average in the narrative gives each valid certificate equal weight. Filings with unavailable measures sort last and stay out of the chart and that average. Earlier years use the linked historical accounts and the reviewed payer panel. Coverage may change. Comparisons with shared denominators need special care.

The research input ranks a single supported measure with an optional county and year. Supported measures include service margins and balances, net patient revenue, expense, operating margin, net income and the selected commercial share. Operating margin, income and share are available for eligible periods throughout 2010–24. A question starts a fresh cohort and uses the currently selected year if omitted. It rejects unsupported words and periods, keeps the previous results and reports an error. This is a local template interpreter. It cannot infer causal effects, answer free-form clinical questions, generate arbitrary SQL or infer actual payments. Review the displayed filters after each query.

Use CSV for full numeric values, a text brief for the selected cohort and first ten rows, SVG for the scatterplot, or print. CSV stores shares as fractions and blanks for missing values. Quoted text fields beginning with a spreadsheet formula indicator receive a protective apostrophe. Import the certificate field as text. Use [Briefing](BRIEF.md) for an individual site’s editable Office outputs.

## Operating comparison · 2024

From the 126 linked filings, 114 showed patient service losses, 50 showed operating losses and 45 showed net losses. The summed service balance was −$17,932,851,522. Adding $21,334,104,327 other operating revenue gave $3,401,252,805 operating income on $121,947,575,568 of operating revenue. The aggregate operating margin was 2.79%. The [link review](ENTITY_LINKS.md) removed the Mount Sinai Beth Israel filing (7002002H), which covers no current site. With it, the 13 December figures were 127 filings and 2.65%. These are linked filings only. Other revenue includes grants and some investment earnings and cannot be equated with subsidies.

The table and the loss counts below it are the 13 December estimates on 127 filings. They still include 7002002H and have not been refitted.

| 2024 observed relationship | Certificates | Operating margin difference per 10 percentage points of estimated commercial share | 95% interval |
|---|---:|---:|---:|
| Core | 105 | +1.42 pp | +0.27 to +2.57 pp |
| Core plus mixed HMO/PHSP Other, same cohort | 105 | +1.48 pp | +0.17 to +2.78 pp |
| Expanded, all usable allocations | 121 | +0.91 pp | −0.17 to +2.00 pp |

Run `python -B -m tests.verify_operating "$AUDIT/unrounded.json"` with the [offline rebuild](VALIDATION.md). Fit separate equal-weight ordinary least squares models of Exhibit 26A operating income divided by net patient plus other operating revenue, with an intercept and the specified unrounded share. Use HC3 residual adjustments and Student t intervals with n−2 degrees of freedom. A separate reviewer reconstructed these results from ICR inputs. Public rounded percentages can differ in the last decimal. The browser displays the observations. These inferential checks apply to the stated cohorts only.

Of 105 core observations, 38 had operating losses. Among 22 excluded filings, 13 had operating losses. Mixed products, measurement uncertainty, common ownership, selection, payer coding and cost structures may influence the estimates. Independent-error intervals cannot account for every system or market dependency. The checks are exploratory with no multiple-testing adjustment. They do not identify a contracting effect. The historical [panel analysis](EVIDENCE.md) addresses a different question concerning changes in **service** margin. Neither panel interval established a reliable direction. The [operating panel](MIX.md) now uses harmonized Exhibit 26A accounts and both payer definitions on shared observations.
