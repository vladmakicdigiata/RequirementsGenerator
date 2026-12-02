# ADR-0001 — Scope is the application *what*, frontend-led

**Status:** proposed (2026-11-05)
**Principle:** `SP-01` in `docs/strategy.md`

## Context

- The exported requirements document and a prototype are passed to the **Stadium development pipeline**, which implements the application.
- Stadium will soon generate a **backend-for-frontend (BFF)**: a backend and a permanent data store built to serve the requirements. Not every project will use it — some clients bring an existing database or backend.
- **Most projects are expected to have no backend.** A common second case is existing data that must be managed by a new frontend, where the existing database must be **augmented** with the tables the frontend needs.
- **Stadium elicits only gaps.** It asks the consultant about what the documents it receives leave open, incomplete or contradictory. Whatever the generator covers, Stadium does not ask again.
- **Consultants use the generator to discover what they do not yet know** — through the resolver's Q&A, the reviews and the analyses — so they can return to the client before applications are generated.
- **The current system is already halfway to covering the backend.** `CLAUDE.md` §1 lists "how that data is processed; data-management rules; business rules for data processing" as authoritative *what*. The template carries server-enforced business rules (§6.2 `Enforcement point` = service / data / cross-layer), lifecycles (§2.3, §2.5), permissions (§6.5) and data shapes (§7), and names "a future BFF/DB generator" as a consumer (§1.7, §6.2). At the same time it defers integrity rules and operation contracts to a "sibling backend requirements document" that nothing produces.

## Decision

The generator's scope is the **application *what*** — frontend and backend alike — elicited and validated **through the frontend lens**. Screens remain how requirements are discovered and shown to the client; they are not the boundary of what is captured.

- **In scope:** business rules wherever enforced, the domain model and lifecycles, data integrity as business fact, permissions, operation behaviour and failure modes, retention or audit as a business need, and each entity's backend status (`ADR-0003`).
- **Out of scope:** implementation design — schema, indexes, endpoints, infrastructure, security and integration internals. These belong to Stadium.
- The existing *what*/*how* authority split (`CLAUDE.md` §1) is the boundary rule: backend *what* is authoritative and citation-bound; backend *how* is Stadium's.

## Alternatives considered

**Frontend only — the generator ignores the backend entirely.** *Rejected.*
- In data-management applications most of the risk sits in rules, permissions, integrity and lifecycles, not in screens. Excluding them optimises the easiest part.
- Backend requirements would surface only when Stadium asks — after the prototype has been shown and the document finalised, outside the window in which the consultant uses the generator to go back to the client.
- It would be a retreat, not the status quo: the project contract and template would have to be narrowed to remove content the system already collects.
- It would make the generator replaceable: a frontend-specification generator competing with tools that generate screens without a specification.

**Backend-complete — the generator collects everything a backend needs.** *Rejected.*
- It drifts from requirements into implementation design (schemas, endpoints), which is Stadium's authority.
- It multiplies consultant questions, including ones the client's business analysts cannot answer in the room — the overload `ADR-0002` exists to prevent.

**A full-stack requirements tool (template, gap pass, reviews and scope rules rebuilt around the backend).** *Rejected.* Disproportionate cost; it would undo the prototype scope filter and reposition the product.

## Consequences

**Positive**
- One elicitation and one domain model for the whole application; the client is not interviewed twice.
- Confirmed, cited rules flow into generated code and data stores rather than being inferred downstream.
- The reviews and analyses can reveal backend gaps while the client is still reachable.

**Negative / costs**
- More content to elicit — kept bounded by `ADR-0002` (confirm by exception) and by `ADR-0003` (backend questions switch off for existing data).
- A standing risk of scope creep into backend *how*; every change must pass the decision test in `docs/strategy.md` §4.

**Follow-up work (not designed here)**
- Update `CLAUDE.md` §1 ("frontend requirements") once accepted.
- Replace the "sibling backend requirements document" deferrals across the framework.
- Bring data-integrity facts into scope in §2.2 / §7, excluding storage design.
- Make §6.10 describe each operation (inputs, outputs, permissions, rules, failure modes) rather than point at a placeholder — shape set by `ADR-0004`.
- Define the precedence between the requirements document and the prototype for Stadium: the document is authoritative for the *what*; the prototype's data layer is derived and advisory.

## Open questions

- Whether the frontend lens can surface backend-only rules (scheduled jobs, server-side reconciliation) well enough, or whether a dedicated review lens is needed.
- The term "BFF": the conventional pattern is a thin client-specific layer over existing backends, not an owner of the primary data store. Confirm with the Stadium team what their BFF owns, especially in the existing-backend case.
