# Architecture Decision Records

One file per strategic or architectural decision: `NNNN-<kebab-slug>.md`, numbered in order of creation. The current direction is summarised in `docs/strategy.md`; these records keep the *why* — context, the alternatives rejected, and the consequences accepted.

**Rules**

- **Append-only.** Never rewrite an accepted ADR's decision. To change it, write a new ADR and set the old one's status to `superseded by ADR-NNNN`.
- **Status** is one of `proposed`, `accepted`, `superseded by ADR-NNNN`, `rejected`. Only `accepted` ADRs bind implementation.
- **Sections:** Status · Context · Decision · Alternatives considered · Consequences · Open questions.

## Index

| ADR | Title | Status |
|---|---|---|
| [0001](0001-scope-application-what-frontend-led.md) | Scope is the application *what*, frontend-led | proposed |
| [0002](0002-guess-freely-never-silently.md) | Guess freely, never silently | proposed |
| 0003 | Backend status recorded per entity | planned |
| 0004 | The export is the handoff contract with Stadium | planned |
