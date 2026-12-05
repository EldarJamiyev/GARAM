# Google AI Studio Import Snapshot

> **Temporary branch only.** This is a curated import snapshot, not a replacement for the full repository. The canonical source of truth remains `main`.

## Branch identity

- Repository: `EldarJamiyev/GARAM`
- Import branch: `temp/google-ai-studio-import`
- Snapshot source: `main` at `b2127864a34d6d19e5245951d735546ba7b4db37` (2026-12-04)
- Purpose: keep the Git-tracked file count below Google AI Studio's 1,000-file import ceiling while retaining the active, runnable GARAM application source and its build/test instructions.
- Snapshot size: 417 tracked files after this import guide is added. Verify the live count before importing if further commits have been made.

## Canonical application architecture retained

The repository root's npm workspace configuration is authoritative for the main browser application:

- `packages/client` — browser client, Three.js rendering, UI, game systems and client-side networking.
- `packages/shared` — shared deterministic gameplay, physics, combat, maps, economy, AI, protocol and simulation logic.
- `packages/server` — authoritative multiplayer server, room registry, lag compensation, match state and RCON.
- `third_party/cs2-inspect-lib` — checked-in dependency used by the shared workspace.
- Root-level `package.json`, `package-lock.json`, TypeScript/Vitest configuration, scripts, CI configuration, instructions, skills and technical documentation are retained.

Use the root scripts as the standard workflow:

```bash
npm install
npm run dev
npm run typecheck
npm run test
npm run build
```

These are the repository's configured commands. Do not report a command as passing unless it has actually been run and its result observed.

## Asset handling

The large binary asset trees are intentionally not copied into this branch:

- `packages/client/public/**` is fetched on demand by the existing Vite asset middleware from the unchanged `main` branch. `EXPORT_MANIFEST.json` is retained because the middleware uses it to resolve known client assets.
- `packages/assets/public/**` is not copied. `packages/assets/cs2go-zip-index.json` and `scripts/cs2go-zip-indexer.mjs` are retained so the existing release-archive asset streamer can resolve published assets.
- Root `csgo-rank-icons/**` has an on-demand fallback to the same paths on `main`.
- Runtime assets remain sourced from real repository files and the existing published release assets. Do not replace missing assets with generated placeholders, synthetic content, or fake success states.

The asset fallback requires network access to GitHub raw/media endpoints and the configured release assets. If an environment cannot reach them, state that limitation; do not claim the full asset set is locally available.

Do not run asset regeneration/publication workflows from this import snapshot. The local payloads needed for those operations are deliberately absent. Asset changes belong in the full repository workflow on `main`.

## Deliberately excluded from this snapshot

The following trees remain intact on `main` but are omitted here to meet the import limit and keep the AI workspace focused on the root npm application:

- Large payloads: `packages/client/public/`, `packages/assets/public/`, root `csgo-rank-icons/`, root `csgo-icons/`, root `maps/`, and root `public/`.
- The separate CS2GO/Bun application and its associated server/test trees: `apps/game/`, `apps/server/`, `packages/simulation/`, and `packages/protocol/`.
- Nonessential export inventory and binary documentation image files.
- Deployment and asset-sync GitHub Actions workflows are omitted from this temporary branch to prevent accidental deployment or asset publication from an import-only snapshot. The normal CI workflow is retained.

These exclusions are snapshot-only. They are not requests to delete, replace, or deprecate those paths in the full repository.

## Mandatory branch safety rules

1. Work only on `temp/google-ai-studio-import`. Never push, commit, reset, rebase, or force-push `main` from the AI Studio session.
2. `main` is the canonical complete repository. Do not treat this branch as a new canonical baseline.
3. Do not open or merge a normal pull request from this branch directly into `main`. Its initial snapshot commit intentionally removes thousands of files from this branch; a normal merge would interpret those omissions as deletions in `main`.
4. Keep AI Studio changes focused on real code changes. Preserve the existing architecture and working features; run the relevant real tests and build checks.
5. Before promotion, compare changes relative to the snapshot baseline—not relative to `main`—and apply only the work performed after the baseline commit.

## Safe promotion back to main

The first commit on this branch after the recorded source commit is the **snapshot/bootstrap commit**. Identify its SHA from branch history. Once AI Studio development is complete:

1. Fetch the latest repository refs and switch to the latest `main`.
2. Inspect the commits made after the snapshot/bootstrap commit.
3. Apply only the diff from the snapshot/bootstrap commit to the final import-branch head onto the latest `main`. For example:

```bash
git fetch origin
git switch main
git pull --ff-only origin main
git diff --binary <SNAPSHOT_BOOTSTRAP_COMMIT_SHA>..origin/temp/google-ai-studio-import | git apply
git status
```

4. Review the resulting working tree, run the actual checks (`npm run typecheck`, `npm run test`, and `npm run build` as applicable), then commit the promoted changes on a separate integration branch or through the normal main-branch review process.
5. Never apply the diff from `main` to the import branch or merge the bootstrap commit itself into `main`.

The `git diff <bootstrap>..temp/google-ai-studio-import` comparison deliberately excludes the initial file-pruning commit and therefore avoids reintroducing its mass-deletion effect.

## Engineering requirements

- No mock functionality, simulated telemetry, fabricated metrics, placeholder AI responses, fake API success, or synthetic test results.
- Every new capability must be implemented against real project code and real data sources.
- Preserve module boundaries, TypeScript strictness, server authority, deterministic gameplay logic, and existing tests.
- Do not silently weaken tests, remove failing tests, bypass validation, or report unexecuted verification as successful.
- Keep documentation accurate to what is actually implemented and verified.
