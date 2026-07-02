# Meld Code

Meld Code is a multi-provider coding-agent shell forked from T3 Code. It keeps the local provider/session foundation for Codex, Claude, Cursor, OpenCode, and compatible backends, then adds Meld Smart Mode for quota-aware routing and verification receipts.

This fork preserves upstream T3 Code attribution and MIT licensing while the product surface is rebranded to Meld Code.

## Installation

> [!WARNING]
> Meld Code currently supports Codex, Claude, Cursor, and OpenCode.
> Install and authenticate at least one provider before use:
>
> - Codex: install [Codex CLI](https://developers.openai.com/codex/cli) and run `codex login`
> - Claude: install [Claude Code](https://claude.com/product/claude-code) and run `claude auth login`
> - Cursor: install [Cursor CLI](https://cursor.com/cli) and run `cursor-agent login`
> - OpenCode: install [OpenCode](https://opencode.ai) and run `opencode auth login`

### Run without installing

```bash
pnpm --filter t3 start
```

Tip: the server package still exposes a `t3` compatibility binary while Meld Code packaging settles.

### Desktop app

Desktop packaging is inherited from upstream T3 Code. Meld Code release packaging should use the fork repository and the Meld Code product name.

## Meld Smart Mode

Meld Smart Mode sits above `ProviderService.sendTurn` and chooses the best active provider session for each turn. It scores candidate providers by task importance, normalized quota pressure, provider strength, cost, explicit priority overrides, and recent routing context. Near-exhausted quota windows are avoided automatically unless the user pins a provider.

The router emits `meld.routing.decision` receipts for every routed turn and `model.rerouted` when it moves a turn away from the current provider. Quota snapshots can come from provider runtime events, manual settings overrides, or CodexBar-style usage windows.

See [Meld Code architecture](./docs/meld-code.md).

## Some notes

We are very very early in this project. Expect bugs.

We are not accepting contributions yet.

There's no public docs site yet, checkout the miscellaneous markdown files in [docs](./docs).

## Documentation

- [Getting started](./docs/getting-started/quick-start.md)
- [Architecture overview](./docs/architecture/overview.md)
- [Provider guides](./docs/providers/codex.md)
- [Operations](./docs/operations/ci.md)
- [Reference](./docs/reference/encyclopedia.md)

## If you REALLY want to contribute still.... read this first

### Install `vp`

Meld Code currently inherits T3 Code's Vite+ tooling, so you'll need to install the global `vp` command-line tool for the full upstream workflow.

#### macOS / Linux

```bash
curl -fsSL https://vite.plus | bash
```

#### Windows

```bash
irm https://vite.plus/ps1 | iex
```

Checkout their getting started guide for more information: https://viteplus.dev/guide/

### Install dependencies

```bash
vp i
```

Read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening an issue or PR.

Need support? Join the [Discord](https://discord.gg/jn4EGJjrvv).
