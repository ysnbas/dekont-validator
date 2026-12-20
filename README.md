# Dekont Validator

Extracting structured data from Turkish bank receipts ("dekont") with LLMs, and measuring how well it actually works.

This is a small project built the way I'd approach a customer deployment: start from real documents, let the data correct the spec, measure every change, and keep customer data out of places it shouldn't be.

## What it does

```
receipt (PDF / PNG / JPG)
   │
   ▼
LLM extraction          flat schema, provider-agnostic (OpenAI / Anthropic via AI SDK)
   │
   ▼
deterministic post-processing (code, not prompt)
   • bank name normalization        "T. Garanti Bankası A.Ş." → "Garanti BBVA"
   • amounts are always positive    -831 → 831
   • time derived from sequence no  "2026-11-26-10.58.26.734613" → 10:58:26
   • card numbers masked (PCI)      first 6 + last 4 only, never stored in full
   │
   ▼
typed result:  TRANSFER | CARD | UNSUPPORTED | NOT_RECEIPT
```

Guiding principle: **the model reads, the code infers.** Anything that can be computed deterministically (normalization, masking, parsing a timestamp out of an ID) is done in code, where it is testable and does not vary between runs.

## Evaluation

- **Dataset:** 28 real receipts from several banks (transfers, card payments, one unsupported transaction type, two non-receipts). Every label was reviewed by hand against the document. The data is private and never committed.
- **Labeling guide:** written rules for every field (which number counts as the reference number, transaction date vs. value date, how masked values are written). The prompt follows the same rules.
- **Metrics:** each field is scored as `correct`, `wrong`, `missed` (model returned null) or `hallucinated` (model returned a value the document doesn't have). Each model runs **3 times** per receipt; the report shows mean / min / max accuracy and how many receipts gave **different answers across runs** (instability).

### Model comparison (28 receipts × 3 runs)

> Numbers from the latest run. *Update after the final re-run.*

|                         | gpt-5.4-mini | Claude Haiku 5.5 | Claude Sonnet 5.5 |
|-------------------------|-------------:|-----------------:|------------------:|
| Cost per receipt        | $0.00213     | **$0.00092**     | $0.01077          |
| Avg latency             | **6.5 s**    | 9.2 s            | 6.9 s             |
| Field errors (3 runs)   | 115          | 101              | **71**            |
| Unstable receipts       | 19           | 10               | **9**             |
| kind / amount / bank    | 100 / 100 / 100 % | 100 / 100 / 97 % | 100 / 100 / 100 % |
| Sender / receiver name  | 83 / 81 %    | 95 / 95 %        | **100 / 100 %**   |
| Sender / receiver IBAN  | 90 / 69 %    | 69 / 93 %        | 88 / 90 %         |

Caveat: label drafts were generated with Sonnet before human review, which may favor Anthropic models slightly.

**Recommendation:** not a single model but a cascade. Read every receipt with Haiku (cheap, stable, and when unsure it returns `null` instead of guessing), validate, send only failing receipts to Sonnet, and route the rest to a human. If ~20% escalate, the estimated cost is ~$0.003 per receipt. *(Estimate, not yet measured.)*

## What I learned

1. **The spec was wrong, the data said so.** "Bank receipt" turned out to be several document types. Card payments have no IBANs, so the original schema forced models to put card numbers into IBAN fields. Splitting the schema into transfer and card types removed a whole class of errors.
2. **Two models agreeing doesn't make them right.** An incoming-EFT receipt was classified as a card payment by both the model that drafted the label and the model being evaluated. The eval showed 100%. Only human review caught it.
3. **Prompt examples leak into answers.** On a blurry receipt, a model returned the exact masked IBAN I had used as an example in the prompt. Examples are now format descriptions, not realistic values.
4. **A single eval run lies.** Fields I never touched moved by up to 10 points between runs. One "misclassification" I almost fixed in the prompt turned out to be a one-off. Multi-run evals made it possible to tell signal from noise.
5. **Error type matters as much as accuracy.** GPT tends to guess when unsure; Claude models tend to return `null`. A `null` is a visible problem a validator can flag; a wrong value can pass silently.
6. **Some errors are consistent, so self-consistency won't catch them.** Instability across runs is a good "send to a human" signal, but a model that is wrong the same way three times looks stable.
7. **Masked IBANs need their own matching.** Models count asterisks inconsistently and drop visible groups. Masked IBANs are matched against a known full IBAN by checking that the visible digit groups appear in order, not by string equality.
8. **Receipts can contain full card numbers.** Some receipts print the full PAN. A masking layer now runs on every model output, and a label check fails the build if an unmasked card number appears anywhere in the labels.
9. **Provider limits shape the design.** Anthropic structured outputs accept at most 16 nullable/union fields. The model gets a flat extraction schema; a small mapping layer converts it into the typed domain model.
10. **Labels have bugs too.** Two "model errors" were zero-width spaces copied from PDFs into the labels. The label check now catches invisible characters.

## Data & privacy

- Real receipts, labels and per-receipt eval output live in `data/`, which is git-ignored. Only aggregate scores (no names, IBANs or card numbers) are committed under `evals/results/`.
- Free API tiers that may use inputs for training were deliberately not used with real receipts.
- Full card numbers are never stored: masking happens in code before anything is written.

## Project structure

```
packages/core/   schema, extraction, normalization (bank, IBAN, card), shared by evals and app
evals/           eval runner, field comparison, results (aggregates only)
scripts/         label drafting, label checks, one-off label migrations
data/            private: receipts, labels, eval details (git-ignored)
```

## Running it

```bash
pnpm install
cp .env.example .env          # add API keys, model and prices
pnpm draft                    # draft labels for new receipts (review them by hand!)
pnpm check                    # schema, invisible characters, unmasked card numbers
pnpm eval --runs 3            # evaluate the model in EVAL_MODEL
```

## Next steps

- **Validation layer:** IBAN format + mod-97 checksum, transaction date vs. sequence-number timestamp conflicts, plausible date range, duplicate detection by reference number.
- **Customer configs:** per-customer rules (allowed transaction types, own IBAN allow-list, max receipt age) on top of a shared core.
- **Cascade:** Haiku → validation → Sonnet → human, measured end to end: accuracy, cost, and how many model errors the validator catches.
- **Unit tests** (Vitest) for the deterministic rules.