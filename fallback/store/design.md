# Does checking the same answer twice buy anything?

16 December 2026 (Beijing). A separate extension written after the two template batches. The title classification sample has been extracted and counted. No label frequencies or model predictions on this sample have been examined. Local design record, no external registration.

## Population

Use the Amazon Science Shopping Queries Dataset, ESCI large test split, fixed by two SHA-256s in selection.py. Use search text and product title only. No descriptions, user histories, post data, paid calls or tool execution. Use the supplied four-way relevance annotation as the target. Product titles can be ambiguous and the original annotation can reflect information outside the title. Treat a hit here as agreement with that label.

Prespecify an everyday apparel and home-textiles subset. Require the query and title each match at least one term in the locale list. This deliberately narrows coverage and may enrich for relevant products. It excludes many accessories, unrelated products and queries in other languages. Include three locales (US, ES and JP), with English instructions common to all. Take 96 distinct normalized queries per locale in deterministic hashed order, one deterministically chosen qualifying result per query. No stratification by label. Cohort counts before selection were 2,172, 243, 214 respectively. Preserve every selected case after inference, including parse failures. A locale is a marketplace, not a guarantee of language. The dataset predates these models. There is no assurance the models have never seen it.

## Decision to test

Compare 4B once (B) against **1.7B agreement**. Ask the latter twice, independently. Pass the same structured input with query first, then title first. No chat history. Keep its answer only when both runs give the same valid class. On disagreement or either invalid answer, use the original B prediction. B runs independently on all rows so that both sides are observable. Reordering fields is a cheap consistency check. Very similar prompts can share the same wrong answer. Charge both small calls at the assumed rate even when the first is invalid. No free vote or free retries. All models local, fixed weights, greedy, non-thinking, one letter requested, 32 generated tokens maximum. Accept a single uppercase class letter with optional surrounding whitespace. Do not scrape it from longer text. Report invalids and coverage.

Main criterion on all 288 cases pooled with equal counts per locale, 1.7B unit rate 25% of B, output token weight 4. Success requires both lower total weighted cost and **no losses of any existing B hit**. Also report whether the total number of hits was preserved, hits gained and lost, per-hit cost if defined, cost on the selected second calls, and per-locale results. Print all four label counts, confusion matrices, exact agreement with labels and macro F1 as a guard against an easy majority shortcut. Macro F1 averages E,S,C,I, with zero for a class with no positive or predicted examples. Invalids are wrong. Report each class's true count next to this measure.

## Secondary comparisons

- Use 1.7B once with query first and retry on invalid format only. Repeat the single-call and agreement checks with 0.6B.
- A fixed baseline that always predicts E, with no model calls. A literal-match baseline that returns E when the normalized case-folded query occurs in the corresponding title and uses B otherwise. Their implementation, review and computation are real work. Only model-token fees enter this comparison.
- No tuning, additional few-shot examples, translated prompts or reselection. Repeat the cost calculation at 10%, 25%, 50%, 100% unit rates and 1×, 4×, 8× output weights, holding answers fixed. Publish all primary and secondary results whether successful or not.

Do not pool this dataset with generated records. The sample mix and checks differ. Do not publish query text, titles, original row identifiers, model weights, entire raw generations or full prompts containing someone else's text. Publish the query selection and inference code, opaque study ordinals, labels, predicted classes or invalid status, measured token counts and checksums. Use only the fixed source. No decisions about actual orders, no charge estimates for current providers, and no claims of buyer demand from this experiment.
