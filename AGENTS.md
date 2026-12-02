# Working on CS2GO

## Scope and stack

CS2GO is a desktop Counter-Strike-inspired browser FPS with single-player and private multiplayer Dust II rounds. Use TypeScript, Three.js, Bun, and Vite. Keep gameplay responsive. Development/offline assets stay local; production may load pinned asset releases from R2 (see docs/deployment.md). The game supports CS2 Dust II casual 10v10 and competitive 5v5 bomb rounds, Dust II practice/deathmatch, all 34 firearms, and 22 knives. Competitive uses paid armor, friendly fire, round economy and halftime; casual grants armor/helmets and CT kits. See docs/weapon-data.md for pinned current values.

Read the relevant implementation before editing. Preserve the user's changes and existing gameplay unless the task calls for a change. Do not add multiplayer, services, major dependencies, or a new engine as a routine implementation choice.

## Toolchain

- Package manager: Bun 1.4.5, pinned in `package.json`. Commit `bun.lock` when dependencies change; keep one package-manager lockfile.
- Vite: 8.3.6. Import `defineConfig` from `vite` and unit-test helpers from `vitest`. Use standalone Oxlint 1.92.0 and Oxfmt 0.77.0. Keep TypeScript on v6 (currently 6.0.3); Playwright is 1.65.1.
- `bunfig.toml` enables Bun for local JavaScript CLIs launched through `bun run`.
- Install with `bun install --frozen-lockfile`. Use `bun add` / `bun remove` to update dependencies. Do not use npm, npx, or generate `package-lock.json`.

Run from this directory:

```sh
bun run dev                 # Vite development server
bun run check               # Formatting, linting, and type-aware checks
bun run test                # Vite / Vitest unit tests
bun run test:browser         # Playwright browser tests
bun run build               # TypeScript checking and production build
bun run preview             # Serve the production build
```

Install browser binaries when needed with `bun run --bun playwright install chromium`. For formatting fixes, use `bun run format`. Use `bun run test`, since bare `bun test` selects Bun's separate test runner.

## Project map

- `apps/game/src/main.ts`: UI markup, controls, settings bindings, and game initialization.
- `apps/game/src/game.ts`: fixed-step simulation, input, bot AI, hitscan, state transitions, scope, kill feed, and rendering.
- `apps/game/src/physics.ts`: movement, collision, and weapon definitions.
- `apps/game/src/ballistics.ts`: archived weapon attributes, range attenuation, and penetration damage loss.
- `apps/game/src/dust2.ts`: native Dust II rendering and lighting.
- `apps/game/src/map-visibility.ts`: baked per-NAV-area visibility culling of static map draws; rebake with `bun scripts/bake-visibility.mjs <map>` after map geometry changes.
- `packages/simulation/src/`: shared Dust II collision, movement, C4, weapon and round rules.
- `apps/server/src/`: authoritative Bun match server; deploy with the root DHI Dockerfile.
- `apps/game/src/weapons.ts`: GLB loading, first-person hands, and sampled weapon animation tracks.
- `apps/game/src/soldier.ts`: articulated soldiers and walking/death animation.
- `apps/game/src/agent-animations.ts`, `gloves.ts`, `cosmetic-menu.ts`: native animation packs, per-team gloves/arms and Inventory cosmetics.
- `apps/game/src/viewmodel-settings.ts`, `viewmodel-controls.ts`: Source viewmodel projection and saved preview controls.
- `apps/game/src/audio.ts`: weapon clips and bounded Web Audio voices.
- `apps/game/src/spatial-audio.ts`: camera-relative HRTF positioning and bounded wall-occlusion filtering.
- `apps/game/src/bot-tactics.ts`: perception, aim, hit-region, burst, and defuser helpers.
- `apps/game/src/soundscape.ts`: music, movement/UI cues, and master/music/effects volume buses.
- `apps/game/src/style.css`: menu, settings, HUD, scope, and kill-feed styling.
- `packages/assets/public/`: bundled models, audio, icons, and fonts.
- `packages/assets/manifest.json`: checked-in SHA-256 release manifest; regenerate with `bun run assets:prepare` after any change under `packages/assets/public/` (READMEs included). `bun run check` fails while it is stale; see `packages/assets/README.md`.
- `apps/game/`: Vite app workspace and Vercel project root.
- `turbo.json`: task inputs, cache outputs, and environment configuration.
- `scripts/`: only the active asset build plugin (`build-assets.mjs`), service worker (`service-worker.js`), container smoke check (`smoke-container.py`), asset server sync, and the map visibility baker (`bake-visibility.mjs`). Recover historical import/conversion and diagnostic tools with `git show 98ab4b7:scripts/<filename>`; their recorded generator names in asset provenance describe historical runs.
- `apps/game/tests/game.spec.ts`: browser integration checks. Unit tests live beside source files.

## Gameplay and performance

- Keep the fixed 128 Hz simulation independent of render frame rate. Bot movement runs every simulation step; navigation/targeting update at 16 Hz.
- Preserve counter-strafing, grounded/air movement, movement-dependent accuracy, and weapon cooldowns across switching. Mouse-wheel cycling wraps through owned primary, sidearm, knife, and carried grenade slots. Weapon IDs 0–6 remain stable for saved skins; use `isKnife` and `weaponSlot`, not numeric range assumptions.
- Keep camera/scoping, ammo transfer, animation phases, and sound cues synchronized with simulation state. Switching, death, respawn, and pause must handle cancellation coherently.
- Knives are equipped through Inventory, not purchased in the buy menu. Preserve native knife clip seconds and frame intervals; melee recovery must not compress animation playback.
- Maintain the AWP's two zoom levels, bolt lockout, and automatic rescope. The moving bolt shaft must remain inside the receiver, and reload hands must follow the magazine/action.
- Penetration must account for material, thickness, range attenuation, and the four-barrier budget. Damage each enemy once per shot despite overlapping decorative meshes. Thick cover must stop bullets.
- Use instancing/batching for static geometry. Avoid unnecessary per-frame work, bound transient audio/effect resources, and dispose owned GPU resources without disposing shared templates.
- Keep production free of development hooks such as `window.__game`. Preserve pointer-lock and user-gesture audio behavior.

## Assets and references

Read `README.md` and `packages/assets/public/audio/source/manifest.json` before modifying imported assets. Weapon OBJs and the first sound pack came from user-supplied Downloads folders. Those original source files are external inputs; leave them intact and keep converted runtime assets in `packages/assets/public/`.

The additional historical sound library comes from pinned `sourcesounds/csgo` inputs. Kill-feed icons come from the user's Killfeed Generator reference. Provenance and licenses remain beside runtime assets; docs/assets.md covers maintained tools and historical converter recovery. Keep attribution and regeneration instructions accurate, and retain local assets for development/offline play; production may use the pinned R2 CDN and optional Steam API.

The supplied OBJs are static meshes. Runtime combines imported native clips with reconstructed playback, retargeting and procedural behavior; imported samples do not establish complete native animation-graph parity. Ballistic and economy attributes use the documented pinned shipped-data snapshot, while body thickness and collision behavior retain approximations. Distinguish verified source values from approximations when changing or describing behavior.

## Documentation

- Write documentation only in `README.md` files in the folder that needs it. Update an existing local README or create one alongside the affected code or assets when documentation is needed.
- Never update the root `README.md` unless absolutely necessary for repository-wide setup, installation, or basic usage. Feature details, asset provenance, regeneration instructions, and limitations belong in the relevant folder's README.
- Do not create separate documentation files or a central docs directory. This restriction does not apply to required machine-readable asset manifests, licenses, or agent instruction files such as `AGENTS.md`.

## Validation and delivery

Run `bun run check` and `bun run build` for code/toolchain changes. Run relevant unit tests for movement, collision, or ballistics changes. Use browser tests for input, pointer lock, weapons, scopes, audio, menus, or gameplay integration.

Visually inspect meaningful rendering and animation changes in Chromium; passing numeric checks alone does not establish a convincing animation. Screenshots go in the ignored `artifacts/` directory. Check browser errors and external requests when changing asset loading. Avoid adding tests that merely repeat implementation details.

Keep relevant folder-local README instructions, controls, toolchain commands, asset provenance, and limitations current, following the documentation rules above. Report the behavior changed, verification performed, and any material limitations. Do not commit generated `dist/`, `node_modules/`, test reports, or screenshots.

## Zero-Idle Agent & Skill Router

- Shared context & guardrails live in `vault/SOP.md` and `vault/CONFIG.yaml` (`MAX_STEPS=8`, `MAX_SEARCH_CALLS=3`, `MAX_RETRIES_PER_TOOL=2`, `REPEAT_ACTION_HASH_LIMIT=2`, `TOKEN_BUDGET_CEILING=12000`). Read them before duplicating rules across agent prompts.
- `.agents/skills/` holds always-discovered domain skills; `skills/` holds the curated lazy-loaded catalog indexed in `skills/INDEX.json`. Select at most 1–2 skills per task via `router/skill_router.ts` (never bulk-load `skills/`).
- Route tasks via `router/agent_router.ts` (`agents/{scout,maker,checker}.md`), dispatch events via `dispatcher/dispatcher.ts`, verify outputs with `verifier/checker.ts`, and run `node router/build_index.ts` (or `bun router/build_index.ts`) after adding/editing skills in either `.agents/skills/` or `skills/`.
