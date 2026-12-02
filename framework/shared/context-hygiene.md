# context-hygiene.md

**Purpose.** Canonical wording + placement rule for the non-blocking "clear the conversation" suggestion each pipeline emits when it finishes successfully. This replaces the retired context-bloat preflight (`RF-05`, removed 2026-06-15 — see `framework/shared/refusal-registry.md`). Instead of a blocking gate keyed to a disk-byte proxy that did not track conversation context, the system offers a one-line suggestion at the point where `/clear` is actually actionable: the boundary between commands.

## The tip (canonical text — emit verbatim)

> Tip: before running another workflow in this conversation, consider `/clear` to keep context sharp. The resumable pipelines (`/requirements`, `/generate-prd`, `/prototype`) pick up where they left off when you re-invoke them after clearing.

## Placement rule

- Emit **once**, only on a pipeline's **successful completion** terminal — the consultant has accepted the final artefact / the orchestrator has reached its Definition of Done. **Never** on a cancel, prerequisite-exit, or refusal-halt branch.
- Plain text only. **No `AskUserQuestion`, no gate, no state write.** It is advisory; the consultant ignores or acts on it freely.
- The review pipelines (`/review-requirement`, `/review-inputs`) do **not** emit the tip — they emit the **review completion message** below in its place.
- The analysis pipelines (`/analyse-inputs`, `/analyse-requirement`) do **not** emit the tip — each emits its **analysis completion message** below in its place.
- The `/start` dispatcher carries a softer, conditional variant in its menu (see `.claude/commands/start.md`).

## The review completion message (canonical text — emit verbatim, placeholders filled)

A review run ends the moment its artefact is accepted — the conversation is then carrying a full review, so the useful next steps are `/clear` and `/resolve-review`, not another review in the same context.

> ✓ {{method_name}} review accepted and saved to `{{output_path}}`.
> Next: 1) `/clear` to free up context. 2) `/resolve-review` and pick **{{METHOD_DIR}}** under *{{group}}* to turn its findings into decisions.

- `{{method_name}}` — the chosen registry row's `name`; `{{output_path}}` — its `output_path`.
- `{{METHOD_DIR}}` — the directory name directly containing `output_path` (e.g. `ADVERSARIAL`), which is how the `/resolve-review` picker labels the artefact.
- `{{group}}` — the `/resolve-review` picker group the artefact appears in: `Requirement reviews` for `/review-requirement`, `Input reviews` for `/review-inputs`. Needed because the same method dir can exist under both roots.

Placement: once, on the accepted-review terminal only (after the completion commit) — never on a cancel, `Keep`, prerequisite-exit, or refusal-halt branch. Plain text only; no `AskUserQuestion`, no gate, no state write.

## The analysis completion message (canonical text — emit verbatim, placeholders filled)

### `/analyse-inputs`

An `/analyse-inputs` run ends the moment its artefact is accepted, for the same reason as a review: the conversation is then carrying the full input set plus a finished analysis, so the useful next steps are `/clear` and a fresh command, not another analysis in the same context. The second line depends on the consultant's choice at the analyser's handback prompt, because only `Accept & use` writes the re-ingestion extract that `/requirements` and `/generate-prd` read.

After **`Accept & use`** (the extract was written, or the consultant's edited one kept):

> ✓ {{method_name}} analysis accepted and saved to `{{output_path}}`.
> Next: 1) `/clear` to free up context. 2) `/requirements` or `/generate-prd` to draft from it — or `/analyse-inputs` for another lens.

After plain **`Accept`** (no extract written):

> ✓ {{method_name}} analysis accepted and saved to `{{output_path}}`.
> Next: 1) `/clear` to free up context. 2) `/analyse-inputs` for another lens.

- `{{method_name}}` — the chosen registry row's `name`; `{{output_path}}` — its `output_path`.
- The variant follows the choice the consultant made in-thread, never disk state: a stale extract from an earlier run can exist after a plain `Accept`.

### `/analyse-requirement`

An `/analyse-requirement` run ends the moment its artefact is accepted, for the same reason: the conversation is then carrying the full requirements document plus a finished analysis. There is a single variant — these analysers have no `Accept & use` (nothing is written back into `documentation/`).

> ✓ {{method_name}} analysis accepted and saved to `{{output_path}}`.
> Next: 1) `/clear` to free up context. 2) `/export-requirements` to get an application-ready document — or `/analyse-requirement` for another lens.

- `{{method_name}}` — the chosen registry row's `name`; `{{output_path}}` — its `output_path`.
- `/export-requirements` does not read the analysis; it is named as the next step in the requirements flow, not as a consumer of the artefact.

Placement (both pipelines): once, on the accepted-analysis terminal only (after the completion commit) — never on a cancel, `Keep`, prerequisite-exit, or refusal-halt branch. Plain text only; no `AskUserQuestion`, no gate, no state write.

## Referenced by

`framework/orchestrators/{requirements,generate-prd,design-system,analyse-requirement,analyse-inputs,review-requirement,review-inputs,wireframe,prototype,export-requirements,resolve-review}-orch.md` and `.claude/commands/start.md`. The review completion message is referenced by `framework/orchestrators/{review-requirement,review-inputs}-orch.md`; the analysis completion message by `framework/orchestrators/{analyse-inputs,analyse-requirement}-orch.md`. The wording is defined **here only** (canonical-source rule); callers reference this file, they do not restate the line.
