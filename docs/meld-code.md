# Meld Code Architecture

Meld Code is a fork of T3 Code that keeps the upstream local provider shell and adds Meld routing semantics above the provider service.

## Compatibility Boundary

The fork is rebranded at the product, desktop, README, and server package entrypoint layers. Internal `@t3tools/*` package names, app protocol schemes, and old state-directory names are intentionally left in place unless a migration owns the storage and protocol break. This keeps upstream merges practical while Meld-specific behavior lands behind explicit contracts.

## Smart Mode

`apps/server/src/provider/MeldRouter.ts` is the pure routing core. `ProviderService.sendTurn` asks the router for a decision before forwarding a turn to the selected adapter.

The router considers:

- task importance from user text and attachments
- provider strength and estimated cost
- active-session availability
- normalized quota pressure
- provider override priority
- current-session continuity
- explicit provider pinning through the `meld.pinProvider` option

When Smart Mode chooses a provider, the service persists the chosen model selection and routing metadata in the provider session directory.

## Multi-Agent Workflow

Meld workflow contracts live in `packages/contracts/src/meldWorkflow.ts`. The first workflow slice models a provider-agnostic team with these roles:

- `architect`: frontier planner, read-only.
- `code_mapper`: read-only repo explorer.
- `worker`: bounded implementation agent.
- `qa_verifier`: verification/check runner.
- `reviewer`: frontier final code reviewer.
- `docs_researcher` and `repair`: optional support roles for docs-sensitive work and one repair pass.

`apps/server/src/meld/MeldWorkflowOrchestrator.ts` owns the v1 scheduler and prompt/handoff builders. It is intentionally provider-service-compatible: it produces role-specific prompts, model selections, ready-task batches, review prompts, and reroute handoff packets without depending on a provider-specific adapter.

Workflow mode defaults to `guided`; `auto` is opt-in and `manual` remains available. Worker fan-out uses a pool: ready tasks start as soon as slots are available, bounded by `meld.workflow.maxParallelWorkers`. Depth is capped at `1`.

`apps/web/src/components/meld/MeldWorkflowBoard.tsx` renders a workflow snapshot as planner/worker/verifier/reviewer status rows for the upcoming kickoff surface.

## Quota Model

Quota state is normalized to windows shaped as:

```ts
{
  window: "5h" | "24h" | "7d" | "unknown",
  used?: number,
  limit?: number,
  remaining?: number,
  resetAt?: string,
  confidence: "exact" | "observed" | "manual" | "inferred" | "unknown"
}
```

Provider runtime events with type `account.rate-limits.updated` update the in-memory quota cache. Manual provider overrides can supply the same data when a provider cannot report limits.

The Codex quota normalization follows CodexBar's useful split between primary session windows and secondary weekly windows. CodexBar-style `usage.primary` and `usage.secondary` objects with `usedPercent`, `windowMinutes`, and `resetsAt` are accepted directly.

## Receipts

Meld Code adds these runtime events:

- `meld.routing.decision`: records selected provider/model, task importance, policy labels, reasons, and scored candidates.
- `meld.verification.completed`: reserved for verifier/repair follow-up work.
- `meld.workflow.started`, `meld.plan.proposed`, `meld.task.assigned`, `meld.task.completed`, `meld.agent.rerouted`, and `meld.review.completed`: workflow-level planner, worker, reroute, and review receipts.

The service also emits upstream-compatible `model.rerouted` events when Smart Mode selects a different provider instance than the thread's current binding.

## Next Backend Work

The current implementation covers routing, workflow contracts, role scheduling, handoff packets, and a UI board projection. The next backend pieces are:

- RPC/persistence wiring for durable workflow snapshots
- provider-session execution of orchestrator-generated planner, worker, verifier, reviewer, and repair prompts
- durable quota persistence across server restarts
- richer provider usage import from Meld backend traces
- kickoff controls for approving plans, switching Auto Mode, pausing workers, pinning providers, and rerouting live tasks
