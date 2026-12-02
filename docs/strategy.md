# Strategy — what the requirements generator is for

> **Status:** proposed (2026-11-05). Principles become binding when their ADR is `accepted`.
> **Use this page as a decision test.** Before planning a system change, check it against the principles below. If a change conflicts with one, either change the plan or supersede the principle's ADR — never drift silently.
> The reasoning, the rejected alternatives and the history live in the ADRs under `docs/decisions/`; this page states only the current direction.

## 1. Position in the delivery pipeline

```
client material ─► requirements generator ─────────────► Stadium development pipeline
                   • mine + cite the inputs               • builds the frontend
                   • consultant Q&A (the one place        • builds the backend-for-frontend
                     client intent is confirmed)            (backend + permanent data store),
                   • reviews + analyses reveal gaps         or binds to an existing one
                   • prototype = validate with the client • resolves remaining gaps with
                   • export = the handoff                   the consultant
```

The generator's unique asset is **not** producing a frontend definition — any AI app builder can produce screens from a description. It is that this is the **one stage where client intent is captured, grounded in citations, and confirmed by a human**, while the consultant can still go back to the client. Everything downstream is implementation.

Stadium receives two things: the exported application-audience document (`/export-requirements`) and the prototype. Stadium elicits only what the document leaves open, incomplete or contradictory.

## 2. The job

**Turn client intent into confirmed, traceable application requirements — and reveal what is still unknown, early enough for the consultant to ask the client.**

The scope boundary is **requirements vs implementation**, not frontend vs backend:

| In scope — the application *what* | Out of scope — the implementation *how* (Stadium's) |
|---|---|
| What users do and see; required interactions | Database schema design, indexes, storage layout |
| The domain model: concepts, relationships, lifecycles | Endpoint and API design |
| Business rules, wherever they are enforced (UI, service, data) | Infrastructure, deployment, monitoring |
| Data integrity as business fact (identity, uniqueness, required relationships, delete behaviour) | Performance engineering, caching, query optimisation |
| Who may do what (permissions) | Security implementation (encryption, token handling) |
| Whether each entity's data already exists, is extended, or is new | Integration internals (SDKs, webhooks, keys) |

The existing *what*/*how* authority split in `CLAUDE.md` §1 is the guard against scope creep: backend *what* is authoritative and citation-bound; backend *how* belongs to Stadium.

## 3. Principles

| ID | Principle | ADR |
|---|---|---|
| **SP-01** | **Frontend-led, not frontend-only.** Screens are how requirements are elicited and validated, not the limit of what is captured. The backend *what* is in scope; the backend *how* is not. | `ADR-0001` |
| **SP-02** | **Guess freely, never silently.** The pipeline fills gaps with its best guess; every value carries a visible confidence state from draft to export. | `ADR-0002` |
| **SP-03** | **Confirm by exception.** Consultant load is a design constraint. Which gaps are asked is decided **per category, in the framework**, by how far a wrong guess travels downstream — not judged item by item at run time. Run-time judgement only breaks ties, toward asking. A fixed cap bounds the load, and every guess left unasked stays labelled. Repeating gaps are asked as policies; "don't know" is always an answer. | `ADR-0002` |
| **SP-04** | **Backend status is a requirement fact, per entity** — existing, extended, or new. | `ADR-0003` (planned) |
| **SP-05** | **The export is the handoff contract with Stadium.** Confirmed requirements, unconfirmed defaults and open items arrive labelled as such. | `ADR-0004` (planned) |

The standing principles in `CLAUDE.md` — citation-grounding, determinism and auditability, the *what*/*how* authority split, consultant gates in-thread — continue to apply and are not restated here.

## 4. Decision test for a proposed change

1. Does it keep the generator at the *what* level, or does it start designing implementation (SP-01)?
2. Can any value it produces reach Stadium looking more certain than it is (SP-02)?
3. Does it add consultant questions? If so, is the decision to ask made per category in the framework (not per item at run time), and is each question high-stakes, batched, or phrased as a policy (SP-03)?
4. Does it hold for all three backend situations — new, existing, and existing-but-extended data (SP-04)?
5. Does it change what Stadium receives? If so, is the handoff contract updated (SP-05)?

## 5. Where the current system diverges from this direction

Known gaps between this strategy and the implementation, so implementers do not mistake current behaviour for intended behaviour:

- `CLAUDE.md` §1 still describes the outputs as "frontend requirements" (SP-01).
- Many framework files defer backend content to a "sibling backend requirements document" that nothing produces; the export's §6.10 points at a placeholder for it (SP-01, SP-05).
- The merger strips `[OUT-OF-SCOPE: domain-default]`, and suggestions demoted by the `GR-22` cap become unmarked fills — both reach the export looking confirmed (SP-02).
- Data integrity (identity, uniqueness, foreign keys, delete behaviour) is excluded from §7 as "the backend doc's concern" (SP-01).
- There is no per-entity backend status (SP-04), and no open-items list in the export (SP-05).

## 6. Open questions

- **Open-items format** — what Stadium's gap resolver can consume (blocks `ADR-0004`).
- **Stadium's treatment of unconfirmed defaults** — accept, or confirm with the consultant (`ADR-0002`, `ADR-0004`).
- **Non-Stadium existing databases** — schema dumps or ERDs are not yet a recognised input type (`ADR-0003`).
- **Volume** — how many unconfirmed defaults a real run produces; decides inline labels vs a sidecar (`ADR-0002`).
