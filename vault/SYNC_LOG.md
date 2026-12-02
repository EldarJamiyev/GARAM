# Source Sync Log

Date: 2026-12-02
Workspace: `C:\Users\eldar\OneDrive\Documenti\GARAM`

| Source Repository | Clone Status | Curated Output | Notes |
| :--- | :--- | :--- | :--- |
| `https://github.com/LinklyAI/best-skills` | `OK` (`--depth 1`) | `skills/best-skills/SKILL.md`, `skills/best-skills/llms.txt` | Reference index only; skipped `data/` CSV history. |
| `https://github.com/shahinkarimov/AI-Agent-Hub` | `OK` (`--depth 1`) | Audited structure (`AGENTS.md`, `command-center/`, `projects/`) | Skipped unrelated Flutter/mobile game projects (`katana_slash_samurai`, `zuma_radiant_quest`). |
| `https://github.com/shahinkarimov/claude-skills` | `OK` (`--depth 1`) | 25 skills copied to `skills/` via `skills_manifest.json` allowlist + GARAM stack filter | 9 core guardrails + 16 TS/Three.js/WebGL/Bun/WebSocket/Vitest/CI skills; skipped Flutter/Dart/mobile/Python-only/unrelated skills; preserved `.agents/skills/*` without duplication. |

- Index generated: `skills/INDEX.json` (29 total skills: 3 local domain `.agents/skills/*`, 9 core guardrails, 16 GARAM tech-stack skills, 1 `best-skills` reference).
- Agent definitions created: `agents/scout.md`, `agents/maker.md`, `agents/checker.md`.
- Temporary clone folder `%TEMP%\garam_src\` deleted after curation.
