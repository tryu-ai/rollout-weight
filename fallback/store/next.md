# What carries to the next 96 queries per locale?

Follow-up written after observing all first-cohort results in results.csv on 16 December 2026 (Beijing). This does not alter the first experiment. All five calls per case, labels, costs, predictions and outcomes for it remain fixed.

Take positions 97 through 192 for each of the same three marketplaces in the frozen hashed query order and repeat the same five calls, exact parser and full report without modification. Assert that the first 96 are byte-equivalent as data records and that there are no shared example identifiers or within-market normalized queries. Number new rows from 001 to 096 again in an independent folder. The identifier is the full (cohort, locale, ordinal) triple. Same product may occur for another query. Never treat these as fresh web traffic.

The second cohort will test three observations. Keep results separate.

1. Did two calls to the 1.7B model and an independent 4B fallback again raise total weighted cost but lower cost per agreement with the supplied label? On cohort one the change in the second measure was only about 1.1%. Use the initial 25% and 4× price assumptions.
2. Did answering E for all examples again beat B on raw correct count but lose on macro F1? Include this shortcut to expose the imbalance, especially on the rare classes. Publish the class counts and composition even if the direction changes.
3. Did the literal substring shortcut still reduce weighted costs without losing any baseline hit on the next cohort? Freeze that rule for every locale, even ES where the initial shortcut triggered on no cases. Preserve errors by type and total savings separately. The priority is an exact paired comparison, not significance.

No new models, updated responses, retuned thresholds or filtering by outcome. Score all scheduled methods. Descriptive replication within the same source and selection frame, not a general product-search accuracy test. Writing this protocol after the first observation means none of these follow-up hypotheses were prospective in cohort one.
