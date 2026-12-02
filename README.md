# GARAM: ZERO HOUR

<p align="center">
  <img src="docs/assets/hero-banner.svg" alt="GARAM: ZERO HOUR project banner" width="100%">
</p>

<p align="center">
  <strong>A work-in-progress browser-based tactical FPS project.</strong><br>
  Three.js client · Bun multiplayer server · Shared simulation · Asset pipeline
</p>

<p align="center">
  <a href="https://github.com/EldarJamiyev/GARAM/actions/workflows/ci.yml"><img src="https://github.com/EldarJamiyev/GARAM/actions/workflows/ci.yml/badge.svg?branch=main" alt="GARAM CI"></a>
  <a href="https://github.com/EldarJamiyev/GARAM/actions/workflows/deploy.yml"><img src="https://github.com/EldarJamiyev/GARAM/actions/workflows/deploy.yml/badge.svg?branch=main" alt="Deployment workflow"></a>
  <img src="https://img.shields.io/badge/Client-Three.js-black?logo=threedotjs" alt="Three.js">
  <img src="https://img.shields.io/badge/Server-Bun-000000?logo=bun" alt="Bun">
  <img src="https://img.shields.io/badge/Status-Work%20in%20progress-orange" alt="Work in progress">
</p>

GARAM: ZERO HOUR is an independent game-development repository focused on a competitive, Counter-Strike-inspired tactical FPS. The codebase contains a browser game, an online match server, reusable gameplay and protocol packages, and a substantial runtime asset collection.

**This is not presented as a finished commercial game or a production-verified multiplayer service.** The repository is still being integrated: an earlier GARAM workspace and a newer CS2GO-branded runtime currently coexist. This README distinguishes those parts and reports the verification state visible on the default branch rather than treating planned or partially integrated work as completed.

> **Repository review snapshot:** 2 December 2026  
> **Default branch:** main  
> **Inspected source revision:** [9aa62b2](https://github.com/EldarJamiyev/GARAM/commit/9aa62b2b671f923536fb0b2c25f0ece237e0cfcd)

## Project structure

The newer browser/multiplayer path is primarily organised as follows:

| Area | Location | Responsibility |
|---|---|---|
| Browser game | [apps/game](apps/game) | Vite application using Three.js for the 3D client, UI, weapons, agents, maps, effects and audio |
| Multiplayer service | [apps/server](apps/server) | Bun-based WebSocket server, match rooms, lobby lifecycle and server-side bot inputs |
| Gameplay simulation | [packages/simulation](packages/simulation) | Match rules, movement, collision, combat, damage, economy, utility, doors, breakables and map interactions |
| Network protocol | [packages/protocol](packages/protocol) | Shared message types, validation, map identifiers and binary snapshot encoding |
| Runtime assets | [packages/assets](packages/assets) | Runtime asset tree, manifest and asset integrity/publication pipeline |
| Earlier GARAM workspaces | [packages/client](packages/client), [packages/server](packages/server), [packages/shared](packages/shared) | The earlier GARAM client/server/shared implementation still referenced by the root package scripts and current root CI |

### Important integration distinction

The root package.json, root TypeScript project references, and root Vitest configuration still describe the earlier workspaces: packages/shared, packages/client, and packages/server.

The newer application is in apps/game and apps/server, and those packages refer to packages/protocol and packages/simulation using workspace dependencies. Those newer directories are **not included in the root package's declared workspace list**. The deployment workflow targets the newer apps/* path, while the current root CI invokes root scripts that target the earlier workspaces.

Consequently, a passing root typecheck or root test run would not, by itself, prove that the newer browser application and multiplayer server had been built and tested. This workspace/CI boundary needs consolidation before the repository has one unambiguous clean-install and verification path.

## Runtime architecture

The newer application separates browser presentation, shared simulation rules, wire protocol, and server-owned match state.

~~~mermaid
flowchart TB
    subgraph Browser["Browser"]
        Client["apps/game<br/>Vite + Three.js client"]
    end

    subgraph Shared["Shared game packages"]
        Simulation["packages/simulation<br/>movement · collision · combat<br/>match rules · economy · utility"]
        Protocol["packages/protocol<br/>message contract · validation<br/>map registry · snapshot codec"]
    end

    subgraph Backend["Online service"]
        Server["apps/server<br/>Bun WebSocket server"]
        Rooms["Rooms · lobbies<br/>match lifecycle · bot inputs"]
        Server --> Rooms
    end

    Assets["packages/assets<br/>runtime files + manifest"]

    Client <-->|"WebSocket /ws<br/>inputs and snapshots"| Server
    Client --> Simulation
    Client --> Protocol
    Server --> Simulation
    Server --> Protocol
    Assets --> Client
~~~

The diagram describes the source-level dependency structure. It is not a claim that every deployment environment or end-to-end path has passed production testing.

## Current runtime facts

The following values are defined by the newer protocol and server source:

| Item | Current source value |
|---|---:|
| Server simulation tick rate | 128 Hz |
| Snapshot send rate | 32 Hz |
| Maximum players constant | 20 |
| Protocol version | 17 |
| Online match modes | Casual, Competitive, Deathmatch |
| Enabled map identifiers | 6 |

### Enabled maps

The current shared protocol registry enables these map IDs:

| Map ID | Display name |
|---|---|
| dust2 | Dust II |
| mirage | Mirage |
| vertigo | Vertigo |
| nuke | Nuke |
| inferno | Inferno |
| cache | Cache |

Other map files or map-related assets may exist in the repository, but an asset being present does not automatically make it selectable in the game. The protocol registry is the current source for maps accepted by the newer server.

### Multiplayer rooms and bots

The newer server implements casual, competitive and deathmatch modes, public/private rooms, persistent public rooms, room PINs, match rotation and bot-filled rooms. By default, persistent public rooms are enabled for Casual and Deathmatch; the configured mode list can be changed with the PERSISTENT_MODES environment variable.

Bots generate ordinary player inputs and use the same shared match rules as connected players. The server documentation describes navigation over map NAV data, delayed target acquisition, skill-scaled aim and firing bursts. It also records current limitations: bots do not use utility, do not coordinate as a team, do not handle every ladder or jump route, and may need to choose a new route when stuck. They should not be described as human-equivalent opponents.

See [apps/server/README.md](apps/server/README.md) for the server's configuration and bot behaviour.

## Gameplay systems in the source

The codebase contains implementation work across these areas:

| System | Source areas |
|---|---|
| Match flow and round state | [match.ts](packages/simulation/src/match.ts), [deathmatch.ts](packages/simulation/src/deathmatch.ts) |
| Player movement and physics | [movement.ts](packages/simulation/src/movement.ts), [physics.ts](packages/simulation/src/physics.ts), [actor-collision.ts](packages/simulation/src/actor-collision.ts) |
| Weapons, ballistics and damage | [combat.ts](packages/simulation/src/combat.ts), [bullet-solver.ts](packages/simulation/src/bullet-solver.ts), [damage.ts](packages/simulation/src/damage.ts), [player-hitboxes.ts](packages/simulation/src/player-hitboxes.ts) |
| Economy and loadouts | [economy.ts](packages/simulation/src/economy.ts), [loadouts.ts](packages/simulation/src/loadouts.ts) |
| Grenades and utility | [grenade-physics.ts](packages/simulation/src/grenade-physics.ts), [utility.ts](packages/simulation/src/utility.ts) |
| Doors and breakable objects | [doors.ts](packages/simulation/src/doors.ts), [breakables.ts](packages/simulation/src/breakables.ts) |
| Online rooms and bots | [server.ts](apps/server/src/server.ts), [bots.ts](apps/server/src/bots.ts) |
| Browser rendering and player interface | [apps/game/src](apps/game/src) |

These references establish that the systems have source implementations; they do not establish feature completeness, balance quality, exploit resistance, frame-rate targets, or release readiness.

## Run the newer application

The package manifests define separate development commands. The browser app uses Vite's default development port, and the server defaults to port 3001.

~~~bash
# Terminal 1 — multiplayer server
cd apps/server
bun run dev

# Terminal 2 — browser client
cd apps/game
bun run dev
~~~

Default server endpoints:

| Endpoint | Default |
|---|---|
| WebSocket | ws://127.0.0.1:3001/ws |
| Health check | http://127.0.0.1:3001/healthz |
| Client origin allowed by default | http://localhost:5173 and http://127.0.0.1:5173 |

The server also reads environment variables for its port, allowed browser origins, map selection, persistent modes and bot fill. Their defaults and accepted values are documented in [apps/server/README.md](apps/server/README.md).

**Clean-install caveat:** the root workspace metadata does not currently include all of apps/game, apps/server, packages/protocol and packages/simulation. The commands above are the scripts declared by the application packages; this review has not established a reliable clean-clone install flow for the complete newer application. Do not interpret them as proof that a fresh root-level dependency install is already reproducible.

### Earlier root workspace commands

The root scripts still operate on the earlier GARAM workspaces:

~~~bash
npm run dev
npm run typecheck
npm run test
npm run build
~~~

In particular, root npm run dev, npm run typecheck, npm run test and npm run build refer to the @garam/* packages under packages/. They are not a substitute for building and exercising the newer apps/game and apps/server application.

## Verification and deployment status

The status below is based on the actual GitHub Actions runs inspected for the latest main commit at the time of this review. It is intentionally not described as green.

### CI — failed

[GitHub Actions run #154](https://github.com/EldarJamiyev/GARAM/actions/runs/46734807278) for commit 9aa62b2 completed on 1 December 2026 with **failure**.

- The **TypeScript Static Analysis** step completed successfully.
- The **Vitest Deterministic Test Suite** step failed with six failed tests.
- Failures included the CS2GO asset-catalog check, map-hydrator expectations, the full-export completeness check, and all three full-export HTTP endpoint tests.
- The export audit reported 6,474 errors. Its output included files represented in the checkout by Git LFS pointer text instead of the expected binary payloads, and the export endpoint tests could not find the expected GARAM-ZERO-HOUR-FULL-EXPORT.tar.gz archive.
- After test failures, the Vitest reporter also emitted Map.groupBy is not a function, which affected error-summary reporting.
- The production workspace build step was skipped because the test step failed.

The successful typecheck should not be mistaken for a successful CI run.

### Deployment — failed

[Deployment run #46](https://github.com/EldarJamiyev/GARAM/actions/runs/46734807300) for the same source revision also completed with **failure**.

- The asset-publication prerequisite stopped because packages/assets/manifest.json was stale for 11,508 source files.
- The server-image job failed at the dhi.io login step with Username and password required; the image build and publish steps therefore did not run.
- The client deployment job was skipped after its prerequisites failed.

This run does not provide evidence of a successful production deployment. Deployment also depends on external asset-publication and hosting configuration described in the workflow and asset documentation.

## Assets and visual material

The newer client points Vite's public asset directory at [packages/assets/public](packages/assets/public). The asset collection is indexed by [packages/assets/manifest.json](packages/assets/manifest.json) and managed by [packages/assets/pipeline.mjs](packages/assets/pipeline.mjs). The deployment workflow checks the asset tree and waits for the external publication receipt before proceeding with dependent deployment work.

There is an important repository-display limitation: the committed files under docs/assets/brand/ and docs/assets/playtests/ currently appear in GitHub as small Git LFS pointer files, not as their original image bytes. The CI export audit also reported size mismatches for these pointer-backed files. They are therefore not embedded as screenshots in this README. The banner above is the regular SVG asset at [docs/assets/hero-banner.svg](docs/assets/hero-banner.svg).

Before distributing or repackaging content, inspect the actual asset and its source licence. The repository's [MIT licence](LICENSE) applies to original GARAM project material unless a file or accompanying notice says otherwise; it does not relicense third-party models, textures, fonts, audio, libraries or upstream code. The [asset attribution register](docs/ASSET_LICENSES.md) is a useful starting point, but its paths and entries should be checked against the current asset layout before being treated as a complete legal audit.

## Project identity and attribution

The repository is named **GARAM: ZERO HOUR**, but the current browser entry page still uses the title **CS2GO | 3kh0.net** and includes a source-credit comment linking to [3kh0/cs2go](https://github.com/3kh0/cs2go). The startup code also retains CS2GO wording. The GARAM rebrand is therefore not yet consistently reflected in the running client.

That attribution should remain visible until the origin, applicable licence terms and any required notices have been reviewed and the runtime branding has been deliberately reconciled. The repository-level MIT licence must not be presented as permission to remove third-party attribution or to use restricted assets commercially.

## Documentation

- [Multiplayer server configuration and current bot limitations](apps/server/README.md)
- [Asset collection and publication notes](packages/assets/README.md)
- [Asset branch and release layout](docs/ASSETS_ARCHITECTURE.md)
- [Asset attribution and licensing register](docs/ASSET_LICENSES.md)
- [AI services router](docs/AI_SERVICES_ROUTER.md)
- [Contributing guidelines](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [Code of conduct](CODE_OF_CONDUCT.md)
- [MIT licence and licence scope](LICENSE)

---

GARAM: ZERO HOUR is actively being developed. The most useful next engineering steps are to consolidate the root workspace/lockfile configuration, make CI exercise the newer application and server, restore or correctly fetch the Git LFS objects, regenerate and verify the asset manifest, and resolve the outstanding deployment credentials and publication prerequisites.
