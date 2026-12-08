# JARVIS Architecture

## Process boundary

```text
Renderer (React + Zustand)
  -> preload contextBridge
  -> typed IPC channel catalog
  -> authorized main-process registrar
  -> application services / ports
  -> adapters (pi, SQLite, filesystem, MCP, external agents)
```

The renderer owns presentation state only. Credentials, filesystem access, commands, models, MCP connections, and persistence remain in the Electron main process.

## Agent layers

- `src/main/agent/core`: deterministic domain logic. It must not import Electron, Node infrastructure, SQLite, MCP, or stores.
- `src/main/agent/app`: use-case orchestration and application services.
- `src/main/agent/ports.ts`: interfaces owned by the application layer.
- `src/main/agent/adapters`: implementations for pi, processes, IPC events, clocks, and external services.

Filesystem persistence for oversized tool-result sidecars belongs to the application layer; budgeting and projection remain in `core`.

## IPC rules

- Invoke channels are cataloged in `src/common/ipcChannels.ts`.
- Main-process handlers use `createIpcRegistrar`; direct `ipcMain.handle` calls are forbidden elsewhere.
- The registrar validates the active renderer sender, TypeBox request/response contracts, normalizes errors, and records payload-free diagnostics.
- Preload calls use the typed `invoke` helper; renderer code never imports Electron.
- Public Project, Session, Canvas, and Memory DTOs live in `src/common/contracts`; persistence records never cross IPC directly.
- Memory, MCP, and external-agent notifications use revisioned envelopes retained by the main-process event journal. Preload detects gaps and replays `event:snapshot` before delivering payloads.

## Renderer state

`src/renderer/src/workspace/store.ts` is the source of truth for project, Session, Node, live-turn, approval, todo, and Session UI projection state. Components may keep ephemeral dialog or input state locally, but must not create a parallel durable navigation state.

## Automated guardrails

Run:

```bash
pnpm run check:architecture
```

The check enforces process/layer import boundaries, the centralized IPC boundary, and non-growth budgets for current hotspot files. A hotspot budget is not a target size; it prevents further growth until responsibilities are extracted into focused modules.
