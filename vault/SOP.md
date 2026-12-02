# GARAM Zero-Idle Standard Operating Procedure (SOP)

Single shared context store for all agents (`scout`, `maker`, `checker`). Do not duplicate these rules into per-agent prompts.

## 1. Execution Pipeline
1. **Event-Only Activation**: Work runs only when `dispatcher/dispatcher.ts` receives a new valid event (CLI payload, inbox file, or webhook POST) and acquires an atomic job lock.
2. **Agent + Skill Routing**:
   - `router/agent_router.ts` classifies the task to `scout`, `maker`, or `checker` and enforces hard loop guardrails.
   - `router/skill_router.ts` reads ONLY `skills/INDEX.json` and selects at most **1–2** skills by trigger/tag score for lazy loading.
3. **Domain Precedence**:
   - GARAM domain skills in `.agents/skills/` (`garam-fps-invariants`, `garam-3d-assets`, `garam-threejs-visuals`) always outrank generic external skills on FPS, 128Hz kinematics, SAT collision, RaycastEngine, GLB normalization, or Three.js dual-pass rendering.
   - External skills in `skills/` load strictly on demand (never bulk-injected).
4. **Post-Run Verification**:
   - `verifier/checker.ts` checks expected artifacts exist, are non-empty, and pass validation, writing `logs/receipts/<job_id>.json`.
   - Before restarting any stalled job, `checker.ts` inspects the prior receipt and lock age.

## 2. Hard Loop & Token Guardrails
- `MAX_STEPS = 8` per job
- `MAX_SEARCH_CALLS = 3` per job
- `MAX_RETRIES_PER_TOOL = 2`
- `REPEAT_ACTION_HASH_LIMIT = 2` (hard-stop on identical `tool + args` hash)
- `TOKEN_BUDGET_CEILING = 12000` tokens per job
- Never run `git add -A` blindly across LFS/asset trees; stage explicit paths and verify with `npm run typecheck`, `npm run test`, and `npm run build`.
