# Idlewood Dev Workflow, Headless Prompt Runner & Usage Tracking

This document summarizes the local dev launcher, master agent context, headless `agy` prompt bridge, 3-tier routing, and quota/usage tracking mirrored from `my-game` and adapted for **Idlewood**.

---

## 1. Quick Start (`start-dev.bat`)

Double-click [`start-dev.bat`](../start-dev.bat) (or run it from a terminal):

1. Adds `C:\Program Files\nodejs` and `%LOCALAPPDATA%\agy\bin` to `PATH`.
2. Starts the Vite dev server on `http://localhost:5173` if port `5173` is not already listening.
3. Waits for port `5173` to become ready and opens `http://localhost:5173` in your default browser.

---

## 2. Canonical Agent Context Docs

Before running edits or headless prompts, agents reference these canonical project docs:

- [`DESIGN.md`](../DESIGN.md) — Master start/context document (Three.js + Vite + TypeScript stack, `world/worldLayout.json` schema, 2.0m × 2.0m modular building grid, controls, file map, and `npm run build` verification guardrails).
- [`docs/art-style.md`](art-style.md) — Chunky faceted low-poly medieval PBR visual standard (8–12 sided rounds, thick bevels, 3D rivets, matte weathered PBR palette & roughness ranges, `Box3`-grounded `.glb` decor).
- [`world/worldLayout.json`](../world/worldLayout.json) — Single source of truth for terrain paths, Idlewood Lake, zones, landmarks, resources, spawns, interiors, and placed props.

---

## 3. Vite Dev Middleware (`vite.config.ts`, `devPromptRouter.ts`, `devQuota.ts`)

Active **only** in dev mode (`apply: 'serve'`) and locked strictly to `localhost` / `127.0.0.1` / `::1` (rejects remote and reverse-proxy/tunnel headers):

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/prompt` | `POST` | Enqueues a prompt into the strict FIFO runner (3-tier routing + 15% quota failover) |
| `/api/prompt/status` | `GET` | Returns `{ activeJob, queue, completed, lastConversationId }` |
| `/api/prompt?id=<jobId>` | `DELETE` | Cancels a queued (not yet running) job |
| `/api/quota` (`?refresh=1`) | `GET` | Runs `agy usage --json` (cached 60s) and returns Gemini & Claude 5h/weekly remaining % |
| `/api/upload` | `POST` | Saves uploaded `.glb`/`.gltf` into `public/models/decor/`, images into `public/textures/`, audio into `public/audio/` |

### 3-Tier Automatic Routing (`devPromptRouter.ts`)

- **Tier 1 (`LOCAL` — Ollama `qwen3:8b`):** Simple single-file edits in `src/` (labels, comments, value tweaks) and log summaries, with Vite 8 Oxc syntax validation (`transformWithOxc`) before write. Falls back automatically to Cloud if Ollama is offline, times out, or escalates.
- **Tier 2 (`GEMINI` — `agy` default):** Multi-file feature builds, 2.0m × 2.0m modular building/interior work, PBR materials/lighting, `.glb` decor integration, `world/worldLayout.json` updates, and general tasks.
- **Tier 3 (`CLAUDE` — `agy --model` Sonnet/Opus 5.5):** Bug fixes, physics/collision/camera occlusion debugging, architectural refactors, and build/config changes.
- **15% Quota-Aware Failover:** Automatically fails over between `GEMINI` and `CLAUDE` when a pool's 5-hour or weekly remaining quota drops below `15%` (unless both pools are below `15%`).

---

## 4. Headless CLI Scripts (`scripts/`)

Run directly from `C:\Games\rpg`:

```powershell
# Check live Antigravity quota (Gemini & Claude 5h / weekly remaining %)
npm run quota
npm run quota -- --json
npm run quota -- --log

# Run a headless prompt (auto-routes, prepends Idlewood context, logs usage)
npm run prompt -- "Add a warm lantern post beside the Tailor shop"

# Force a route tier and verify with `npm run build` afterwards
npm run prompt -- --route gemini --verify "Add a 2.0m modular timber awning to the Apothecary"

# Preview routing, quota snapshot, and full prompt without executing
npm run prompt -- --dry-run "Fix player capsule clipping near the Inn doorway"

# Enqueue through the running Vite dev server instead of spawning directly
npm run prompt -- --server "Update the zone banner label"
```

---

## 5. Usage & Run Logs (Gitignored)

Both the Vite bridge and headless CLI scripts append structured JSONL records to gitignored local log files:

- `logs/prompt-usage.jsonl` — Timestamp, source (`vite-bridge` / `cli`), job ID, status, route mode/target/executor, model, duration, conversation ID, prompt preview, and before/after quota snapshots.
- `logs/quota-usage.jsonl` — Timestamped quota snapshots written when running `npm run quota -- --log`.
