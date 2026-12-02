# GARAM Zero-Idle Agent Architecture

Token-disciplined, event-driven routing and verification layer for **GARAM: ZERO HOUR**, running natively on TypeScript (`bun` or Node 24+).

## Architecture Map

```text
Event (CLI / Inbox / Webhook)
   │
   ▼
dispatcher/dispatcher.ts  ──(atomic lock + job_id dedupe)──▶ logs/runs.jsonl
   │
   ├──▶ router/agent_router.ts  ──▶ agents/{scout,maker,checker}.md
   │       └─ LoopGuard: MAX_STEPS=8, MAX_SEARCH_CALLS=3,
   │          MAX_RETRIES=2, REPEAT_HASH=2, TOKEN_CEILING=12000
   │
   ├──▶ router/skill_router.ts  ──▶ reads ONLY skills/INDEX.json
   │       └─ Lazy-loads top 1–2 matched skills (.agents/skills + skills/)
   │
   └──▶ verifier/checker.ts     ──▶ logs/receipts/<job_id>.json
           └─ Output existence/non-empty/syntax check + restart guard
```

## Folder Layout

| Directory | Purpose |
| :--- | :--- |
| `vault/` | Shared context (`CONFIG.yaml`, `SOP.md`, `ROUTING_RULES.yaml`, `SYNC_LOG.md`) |
| `router/` | Deterministic agent router (`agent_router.ts`), lazy skill router (`skill_router.ts`), shared YAML helper (`yaml_mini.ts`) |
| `dispatcher/` | Zero-idle event listener, lockfile/job-ID deduplicator, `logs/runs.jsonl` logger |
| `verifier/` | Post-run file validation, JSON receipt writer, timeout/retry restart inspector |
| `agents/` | Minimal role specs for `scout`, `maker`, and `checker` |
| `skills/` | Curated `best-skills` index + 25 GARAM-aligned skills + `INDEX.json` (29 total incl. `.agents/skills/*`) |
| `logs/` | Runtime `runs.jsonl`, `locks/`, `receipts/`, and `inbox/` (gitignored except `.gitkeep`) |

## 3-Command Quickstart

```sh
# 1. Route a task to an agent + top 1–2 lazy skills
node router/agent_router.ts "fix threejs gltf weapon viewmodel recoil"

# 2. Dispatch a single zero-idle event with lock dedupe + receipt verification
node dispatcher/dispatcher.ts --task "verify raycast hitbox invariants" --job-id smoke-01

# 3. Run the deterministic smoke test suite
node tests/zero_idle.smoke.ts
```

*(Swap `node` with `bun` in Bun environments; both execute `.ts` directly.)*
