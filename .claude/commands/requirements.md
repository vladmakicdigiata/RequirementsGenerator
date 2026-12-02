---
description: Run the requirements pipeline (draft → resolve → merge) end-to-end.
---

Launch the requirements orchestrator at `framework/orchestrators/requirements-orch.md`.

Follow the orchestrator exactly — run its four steps in the prescribed order:

1. The input-handler — wait for the source manifest to be accepted.
2. The drafter — *dispatched as a worker by the orchestrator (do not Read its spec yourself)* — followed by the orchestrator's in-thread draft gate.
3. `framework/agents/requirements-resolver.md` — wait for the last question to be answered (or accept-all-remaining).
4. `framework/agents/requirements-merger.md` — wait for the merged requirements document to be accepted.

Honour every handback gate defined in the orchestrator. Do not perform any task that is not listed in the orchestrator. The final artefact is `generated-docs/requirements/requirements-prototype.md`.
