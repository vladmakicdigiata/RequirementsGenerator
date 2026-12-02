# ADR-0002 — Guess freely, never silently

**Status:** proposed (2026-11-05)
**Principles:** `SP-02`, `SP-03` in `docs/strategy.md`

## Context

**History.**
- An earlier version of the generator made **no assumptions**: every open question went to the consultant. The mental load was too high and made the generator cumbersome to use.
- The current design fills gaps with the pipeline's **best guess**, marked `[AI-SUGGESTED]`, and the resolver asks the consultant to confirm or correct each one. Many guesses are reasonable; confirming a guess is far cheaper than writing an answer. Blocking items are asked individually, non-blocking ones in batches, and `GR-22` caps the total.

**How the current design decides what to ask.** Three layers, only one of which judges individual items:

1. **Category score — decided once, in the framework.** Every gap-pass rule carries a fixed priority score (10 / 7 / 5 / 3) — `framework/skills/completeness-gap-pass.md > Priority scoring`.
2. **Blocking vs non-blocking — judged per item by the drafter.** A rubric (material rework, compliance or security exposure, contractual mismatch, downstream divergence) with the tie-breaker "when in doubt, blocking" — `framework/agents/requirements-drafter.md > Classification`.
3. **Demotion — mechanical.** Only when the `GR-22` cap is exceeded: the lowest-scoring non-blocking items are dropped from Q&A first.

Judging the cost of a wrong guess item by item is rarely reliable. Judging it per category is tractable — a wrong permission guess costs more than a wrong rationale cell on every project. The current design already puts the hard judgement in layer 1. But its scores measure cost against the **prototype** ("a wrong guess cannot propagate into the prototype build"); server-side business rules (D1), hidden fields (D2) and entity stubs (A6) score 3 and are demoted first — exactly the guesses that become tables, constraints and service logic under a generated backend. Demotion also depends on project size rather than cost: the same guess is asked on a small project and silently defaulted on a large one.

**What changed.** Under `ADR-0001` the exported document feeds Stadium, which elicits **only the gaps it can see**. A guess that reaches Stadium looking like a confirmed requirement is never questioned — it becomes generated code and data-store constraints.

**Where guesses currently lose their label.**
- Domain defaults (`[OUT-OF-SCOPE: domain-default]` — gap-pass Tier C and D1–D3, including server-side business rules) are never asked, and the merger strips the marker.
- Non-blocking suggestions demoted by the `GR-22` cap become unmarked fills.
- After the merge, the export cannot distinguish a consultant-confirmed value from a guess nobody saw; its `Input recovery` provenance row says as much.

The problem is not guessing, and not the number of questions. It is guesses becoming invisible.

## Decision

**Guess freely, never silently.** The pipeline keeps filling gaps with its best guess. Every value carries a visible **confidence state** from draft to export, and the consultant **confirms by exception**.

### Confidence states

| State | How a value gets there | Consultant effort | What Stadium receives |
|---|---|---|---|
| **Cited** | Stated in the inputs (`[SRC: …]`) | none | confirmed |
| **Confirmed** | A guess accepted or corrected — individually or in a batch | one click | confirmed |
| **Standard rule** | Applied deterministically (`GR-NN`) | none | confirmed |
| **Unconfirmed default** | Guessed and never shown to the consultant — low stakes only | none | proposed default |
| **Open** | No reasonable guess, or the consultant answered "don't know" | one click | must be resolved |

### Confirm-by-exception rules

1. **Decide per category, in the framework — not per item at run time.** Each gap category's cost is fixed in the framework by **how far a wrong guess travels downstream**:
   - **Tier 1 — becomes generated code or data structure in Stadium.** Most costly, and costlier still once real data exists in a data store.
   - **Tier 2 — shapes the prototype's design.**
   - **Tier 3 — stays advisory text.**

   Run-time judgement (the drafter's blocking rubric) only breaks ties within a category, toward asking. A fixed cap bounds the total load; the categories decide which questions fall under it. Every guess left unasked — below the cap or demoted by it — stays labelled as an unconfirmed default (SP-02), so project size can change *whether* a guess is asked but never *whether it is visible*.
2. **A fixed, conservative always-ask list.** Guesses in these categories are never carried silently as unconfirmed defaults: data integrity (identity, uniqueness, required relationships) · delete and archive behaviour · money and financial calculation · permissions · compliance, privacy and retention. The list is fixed in the framework, not judged per run, and may only grow by a later ADR.
3. **"Don't know — ask the client" is always a valid answer.** One click turns the item into an open item. The open items form the consultant's list to take back to the client.
4. **Ask policies, not fields, where a gap repeats.** One app-wide policy question ("delete is blocked while dependent records exist, unless stated otherwise?") replaces one question per entity; exceptions are stated per item.
5. **An item is confirmed if it was shown to the consultant when accepted** — individually or as part of a displayed batch. Items accepted without being shown ("accept all remaining") are unconfirmed defaults. Whether the consultant read a shown item closely is the consultant's responsibility, not the system's. *(Rule text agreed 2026-11-05; the ADR as a whole remains proposed.)*
   - Why the line is *shown*, not *read*: `accept-all-remaining-non-blocking` / `-blocking` accept items in batches never displayed, so they cannot have been reviewed whatever the consultant's diligence. Reading is behaviour the system cannot observe; display is a fact it records.
   - The batch option is already recorded in `resolver-answers.ndjson > consultant_answer`, so the rule also applies to older runs whose resolver recorded section-batch accepts as `confirmed`.

The optional reviews and analyses remain the tool for the long tail: they reveal gaps without adding resolver questions.

## Evidence (2026-11-05)

Tested against 25 past `/requirements` drafts (May–November 2026) from `D:\Development\AIProjects\Examples` and `D:\Development\AIProjects\Training\Implementations`: 1,647 in-scope guesses (`[AI-SUGGESTED]` + `[OUT-OF-SCOPE: domain-default]`), five client domains, 14 of the 25 runs on transaction import. The tier table used was a first draft by judgement, not yet validated against blind ratings.

**What the evidence covers — and what it does not.** All but one run were developer tests or training sessions. The findings below concern **what the generator writes**, which does not depend on who answered afterwards. The recorded **consultant answers are not evidence of real-world consultant behaviour** and were not used. The single real project run (Login & Application Shell, 2026-05-12: 58 suggestions, 1 blocking; 1 confirmed individually, 36 accepted section by section, 21 via "accept all remaining", none corrected) cannot settle any behavioural question on its own. Older resolver versions also recorded section-batch accepts as `confirmed`, so status values are not comparable across versions.

**Does location give a clear tier?** 79% of guesses mapped to a tier by location alone (tier 1: 30%, tier 2: 41%, tier 3: 8%, ambiguous: 21%) — short of a 95% bar. The ambiguity is concentrated:
- **One-off decisions needed** (one tier per section, decided once): §1.7 capability plan (165 items — advisory text, but read by the backend generator), §10 volumes (59 — UI pattern choice, and backend sizing), §1 application context (23). Deciding these raises clarity to about 94%.
- **Genuinely mixed content:** §7 field `notes` on visible fields (58) and §6.6.4 compliance bullets (29). These need a column split or the always-ask topic flag.

**A neighbouring cell can itself be a wrong guess.** Of 18 §6.2 rules labelled `Enforcement point = ui`, 8 read like authorisation ("permitted only for a persona authorised to …"). Hiding an action is not authorisation; under a generated backend these need server enforcement. A tier derived from `ui` would drop them to tier 2. The permissions topic flag must catch them, and a permission rule labelled `ui` should be treated as a template defect under a generated backend.

**Does tier 1 fit under the cap?** Yes, comfortably, on these runs. Median tier-1 guesses per run: 18 raw, **9 after collapsing repeats into policy questions** (3 or more items in the same column count as one). Worst run: 47 raw, 18 collapsed. With every ambiguous item counted as tier 1: median 15, worst 24 collapsed. No run exceeded the cap of 50. Asking about tier-1 items that today are never-asked domain defaults adds a median of about 6 questions per run. Two caveats: test briefs may be thinner than real client material, so real runs may produce more tier-1 items; and the policy-collapse rule is optimistic until policy questions are designed.

Scripts used: `extract.py` and `analyse.py` (session scratchpad; not retained in the repository).

## Alternatives considered

**Ask about everything (the earlier design).** *Rejected* — measured consultant overload; the reason the AI-suggested model exists.

**Keep the current model unchanged.** *Rejected* — domain defaults and cap-demoted suggestions reach Stadium unlabelled, so Stadium cannot see them as gaps. Acceptable while the document fed only a prototype; not once it feeds generated backends.

**Treat every batch-accepted item as unconfirmed.** *Rejected* in favour of rule 5's shown/not-shown line. The consultant on the one real project run read each item in the section batches; downgrading displayed batches would distrust that review and could make Stadium ask about the same items again. (Test-run answer data suggested bulk acceptance dominates, but test and training answers are not evidence of consultant behaviour.)

**Treat every batch-accepted item as confirmed, including "accept all remaining".** *Rejected* — items in never-displayed batches cannot have been reviewed.

**Remove guessing for backend content only.** *Rejected* — reintroduces the overload exactly where clients' business analysts are least able to answer on the spot.

## Consequences

**Positive**
- Consultant load stays at or below today's level; the change is about labelling, not questioning.
- Stadium sees every gap: unconfirmed defaults and open items arrive labelled.
- "Don't know" turns the resolver into a client-follow-up list generator, matching how consultants already use the tool.
- The prototype keeps working: it still needs values to render, so defaults remain legitimate for the prototype build.

**Negative / costs**
- The always-ask list is itself a judgement. An item it misses travels as an unconfirmed default — mitigated by keeping the list conservative and by Stadium treating unconfirmed defaults as reviewable (`ADR-0004`).
- "Don't know" can become an escape hatch that moves work downstream. The export must show the open-item count so the cost is visible.
- The merger stops discarding the information that a value was defaulted. That touches the gap pass, the resolver's answer set, the merger and the export.

**Follow-up work (not designed here)**
- Carry the unconfirmed-default state through the merge instead of stripping it — inline marker or sidecar (open question below).
- Add "don't know" to the resolver's answer set, producing an open item.
- Introduce policy-level questions in the gap pass for repeating backend gaps.
- **Recalibrate the gap pass's priority-scoring table against the generated backend** using the three propagation tiers. D1 server-side business rules, D2 hidden fields, A4/A5 entity- and flow-permission columns and A6 entity stubs are the first candidates to move up; `B7` application-build guidance likely stays low. Re-score against a real run before committing the new table.
- **Decide the tier once for §1.7, §10 and §1**, and split or topic-flag §7 field `notes` and §6.6.4 bullets (see *Evidence*).
- **Make the permissions topic flag catch §6.2 rules labelled `Enforcement point = ui` that express authorisation**, and decide whether the template should forbid `ui` as the sole enforcement point for a permission rule.
- **Mark real project runs as distinct from tests and training**, e.g. a field in the source manifest, so that real consultant-behaviour data accumulates in `resolver-answers.ndjson` and can be analysed separately.
- Apply the always-ask list to the cap: always-ask items are never demoted, as `B8` is today.
- Revisit whether the domain-default route (Tier C, D1–D3) still fits, given `ADR-0001` brings backend *what* into scope.

## Open questions

- **Inline marker or sidecar.** If a real run produces hundreds of unconfirmed defaults, inline labels become noise and a sidecar is better. An inline marker would also widen the closed provenance-marker set in `CLAUDE.md`, which needs its own decision. Measure the volume on a real run first.
- **What Stadium does with an unconfirmed default** — accept it, or confirm it with the consultant. Settled in `ADR-0004`.
- **Tier-1 overflow.** On 25 past drafts, tier 1 fits well under the cap once repeats are collapsed into policy questions (*Evidence*). Still open: whether real client material produces more tier-1 items than test briefs, and whether policy questions can really cover the repeats they are counted as covering.
- **Blocking items accepted via `accept-all-remaining-blocking`** become unconfirmed defaults under rule 5, but they are high-stakes by definition. *Resolved for `/requirements` (2026-11-05):* the requirements resolver no longer offers the option, so every blocking item is answered individually and none can become an unconfirmed default. Still open for `/generate-prd` and the `/prototype` spec resolver, which keep the option; decide there whether to remove it too.
- **How consultants treat displayed batches.** Rule 5 resolved where the line sits (evidence: the one real-run consultant read each section-batch item; others may skim or trust). Once real runs are marked, rerun the answer analysis after 3–5 real engagements to see how often displayed batches are corrected.
- **Blind validation of the tier table** (planned test H2): the consultant rates the cost of a wrong guess for ~40 sampled items without seeing their location; the location tier must match those ratings at least 80% of the time and do better than the current rule-based scores.
- **Whether a policy answer needs per-entity confirmation** when the policy is applied to an always-ask category.
