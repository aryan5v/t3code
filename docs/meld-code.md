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

The service also emits upstream-compatible `model.rerouted` events when Smart Mode selects a different provider instance than the thread's current binding.

## Next Backend Work

The current implementation is the routing substrate. The next backend pieces are:

- verifier execution using the `verification` policy in server settings
- repair turns when verification fails
- durable quota persistence across server restarts
- richer provider usage import from Meld backend traces
- UI controls for Smart Mode, quota overrides, and provider pinning
