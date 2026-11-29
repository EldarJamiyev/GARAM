# GARAM: ZERO HOUR

<p align="center">
  <img src="public/assets/aistudio/cinematic_standalone_logo_of_GARAM__ZERO_HOUR__3D_beveled_edges__brushed_bone-whitecrimson_plating__slight_battle-worn_scuffing__and_industrial_backlighting_to_give_it_the_grit_and_polish_of_modern_tactical-gaming_titles._7253c152.jpg" alt="GARAM: ZERO HOUR — brushed bone-white and crimson tactical game identity" width="100%">
</p>

<p align="center">
  <strong>PRECISION UNDER PRESSURE.</strong><br>
  A browser-first, competitive tactical FPS built around responsive movement, readable combat, and server-authoritative multiplayer simulation.
</p>

<p align="center">
  <a href="https://github.com/EldarJamiyev/GARAM/actions/workflows/ci.yml"><img src="https://github.com/EldarJamiyev/GARAM/actions/workflows/ci.yml/badge.svg?branch=main" alt="GitHub Actions CI"></a>
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white" alt="Strict TypeScript">
  <img src="https://img.shields.io/badge/Rendering-Three.js%20%2B%20WebGL2-000000?logo=threedotjs&logoColor=white" alt="Three.js and WebGL2">
  <img src="https://img.shields.io/badge/Networking-WebSocket-7C3AED" alt="WebSocket networking">
  <img src="https://img.shields.io/badge/License-MIT-2F855A" alt="MIT license for original project material">
</p>

<p align="center">
  <a href="public/assets/aistudio/PNG_cutout_style_on_a_checkerboard_background__of_your_GARAM__ZERO_HOUR_branding_62d51fba.jpg">Alternate cut-out branding study</a>
  ·
  <a href="public/assets/aistudio/AAA-quality__cinematic_Main_Menu_UI_Concept_for_GARAM_60524b67.jpg">Main-menu visual concept</a>
</p>

---

## The project

**GARAM: ZERO HOUR** is an independently developed, Counter-Strike-inspired 3D tactical FPS. The repository contains a TypeScript monorepo with a browser client, a shared simulation kernel, and a Node.js multiplayer server. The engineering focus is on fixed-step movement, consistent gameplay rules, authoritative match state, tactical bots, weapon handling, and a responsive 3D presentation.

This is an actively developed game project, not a claim of a completed commercial release, public matchmaking service, or independently benchmarked esports platform. The figures below describe committed source, manifests, and the latest inspected CI evidence.

## At a glance

| System | Current repository facts |
| :--- | :--- |
| Runtime architecture | 3 TypeScript workspaces: `@garam/shared`, `@garam/client`, `@garam/server` |
| Movement simulation | 128 Hz fixed-step client/shared movement |
| Authoritative match loop | 64 ticks per second |
| Registered arenas | 11 in the shared `MapRegistry` (5 classic GARAM + 6 CS2 Source 2 GLB arenas) |
| First-person hands & gloves | Native CS2 `/models/agents/view-hands.glb` + 64 agent sleeves + 10 glove models (`587` finishes) |
| Firearms & knives | All 34 CS2 firearms + Healthshot + all 22 CS2 knives with native clips |
| Operators & music kits | 80 CS2 agents (`roster/*.glb`) + 115 CS2 music kits (`music-kits/catalog.json`) |
| Shared weapon/equipment catalog | 44 definitions |
| Kutuza 3D catalog | 163 web-ready GLBs from 86 Blender archives; 566.02 MB on the separate `assets-glb` branch |
| Audio manifest | 1,106 files; 141.06 MB (+ 115 CS2 music kits in `packages/assets/public`) |
| Weapon skin catalog | 2,005 entries |
| Baseline automated verification | 39 test files; 245 tests passing in the latest inspected main CI run |

The latest inspected baseline workflow completed successfully on commit [`8a7df06`](https://github.com/EldarJamiyev/GARAM/commit/8a7df062123cecb68564ea0badd9be81c27c70db): TypeScript checks, all 245 tests, and production workspace builds passed. [Open that CI run](https://github.com/EldarJamiyev/GARAM/actions/runs/46188656358). This is the pre-README-update baseline; the documentation change itself does not modify runtime code.

## Architecture

GARAM separates browser presentation from shared gameplay rules and server authority.

```mermaid
flowchart LR
  subgraph Browser["Browser · @garam/client"]
    Input["Input and local prediction"]
    Render["Three.js scene and WebGL rendering"]
    UI["HUD · lobby · radar · armory"]
    Input --> Render
    Render --> UI
  end

  subgraph Kernel["@garam/shared"]
    Movement["128 Hz movement and collision"]
    Combat["Weapons · ballistics · utilities"]
    Match["Maps · economy · rounds · bot logic"]
    Codec["Protocol validation and binary codec"]
    Movement --> Combat
    Combat --> Match
    Match --> Codec
  end

  subgraph Runtime["Node.js · @garam/server"]
    Room["64-tick GameRoom"]
    Boundary["Room registry · input validation · connection limits"]
    Room --> Boundary
  end

  Browser <--> |"WebSocket input and state snapshots"| Runtime
  Browser --> Kernel
  Runtime --> Kernel
```

| Workspace | Responsibility | Representative systems |
| :--- | :--- | :--- |
| `@garam/shared` | Browser- and server-independent gameplay kernel | Kinematics, collision, raycast ballistics, capsule hitboxes, grenade simulation, map descriptors, bot decision logic, economy, binary protocol |
| `@garam/client` | Browser game and player-facing presentation | Three.js renderer, first-person viewmodels, operator rigs, Web Audio, smoke and combat effects, radar, HUD, buy menu, lobby, settings and skin customizer |
| `@garam/server` | Authoritative multiplayer runtime | `GameRoom`, room lifecycle, server-side gameplay actions, hit validation, lag compensation, visibility filtering and WebSocket transport |

### Simulation and networking

- **Fixed-step movement:** the client advances its movement controller at 128 Hz, with shared state snapshots used for reconciliation and interpolation.
- **Authoritative server:** `GameRoom` runs a 64 Hz simulation loop. Client messages request actions; the server owns match progression and validates gameplay state.
- **Binary protocol:** `BinaryCodec` supports compact input and snapshot packets, batched input frames, and snapshots sized for up to 20 players. The network client also retains a JSON packet path.
- **Lag compensation:** a 64-snapshot history ring supports timestamp-based hitbox rewind and interpolation, with the permitted rewind window bounded by the shared implementation.
- **Visibility filtering:** the server filters opposing player snapshots using line-of-sight checks, current smoke occlusion, and a short recently-visible window.
- **Connection hardening:** the server applies origin checks, a 2 KiB WebSocket payload cap, per-IP connection limits, token-bucket message throttling, and heartbeat handling.

These are implemented controls, not a guarantee that cheating, exploits, or network abuse are impossible.

## Arenas and match rules

Eleven map IDs are registered in the shared `MapRegistry` (`5` classic GARAM arenas + `6` CS2 Source 2 GLB arenas compiled from `packages/assets/public/models/maps/`). The registry supplies map bounds, collision data, spawn information, objectives, callout zones, and tactical bot configurations.

| Map ID | In-game label | Objective | Pipeline |
| :--- | :--- | :--- | :--- |
| `de_dust2` | **DE_DUST2 (A-SITE)** | Bomb | Baked Lightmap GLB |
| `cs_office` | **CS_OFFICE** | Hostage rescue | Baked Corona GLB |
| `de_nuke` | **DE_NUKE** | Bomb | Procedural CS 1.6 |
| `de_inferno` | **DE_INFERNO** | Bomb | Procedural CS 1.6 |
| `fy_snow` | **FY_SNOW** | Elimination | Procedural Arena |
| `de_mirage` | **DE_MIRAGE (CS2 GLB)** | Bomb | CS2GO Source 2 GLB + PVS |
| `de_vertigo` | **DE_VERTIGO (CS2 GLB)** | Bomb | CS2GO Source 2 GLB + PVS |
| `de_cache` | **DE_CACHE (CS2 GLB)** | Bomb | CS2GO Source 2 GLB + PVS |
| `cs2_dust2` | **CS2 DUST II (NATIVE GLB)** | Bomb | CS2GO Source 2 GLB + Cables |
| `cs2_inferno` | **CS2 INFERNO (NATIVE GLB)** | Bomb | CS2GO Source 2 GLB + PVS |
| `cs2_nuke` | **CS2 NUKE (NATIVE GLB)** | Bomb | CS2GO Source 2 GLB + PVS |

The registry currently flags Dust2 as the GLB arena; the presence of five map descriptors should not be read as a claim that all five use the same 3D asset pipeline.

```mermaid
flowchart TD
  Registry["MapRegistry · 5 registered arenas"]
  Registry --> Bomb["Bomb objective"]
  Bomb --> Dust2["DE_DUST2"]
  Bomb --> Nuke["DE_NUKE"]
  Bomb --> Inferno["DE_INFERNO"]
  Registry --> Hostage["Hostage rescue"]
  Hostage --> Office["CS_OFFICE"]
  Registry --> Elimination["Elimination"]
  Elimination --> Snow["FY_SNOW"]
```

| Mode | Capacity | Round / respawn model | Rules |
| :--- | :---: | :--- | :--- |
| Competitive | 10 players · 5v5 | MR12 · 24 regulation rounds · first to 13 | Friendly fire enabled; standard armor and kit purchases |
| Casual | 20 players · 10v10 | MR8 · first to 8 | Free armor, helmet and defender defuse kit; friendly fire disabled |
| Deathmatch | Up to 20 | 2-second respawn | Free armor and helmet; short respawn-based combat loop |

## Combat, weapons and hit registration

The shared kernel stores weapon definitions, damage values, fire modes, ammunition, movement modifiers, recoil data, and utility behavior. The following source-synchronized subset is kept in the README parity test.

| Weapon | Slot | Body / head damage | Fire rate | Magazine / reserve |
| :--- | :---: | :---: | :---: | :---: |
| **Garam-47** | Primary | 36 / 144 HP | 600 RPM | 30 / 90 |
| **Vanguard M4A1-S** | Primary | 33 / 132 HP | 666 RPM | 25 / 75 |
| **M4A4** | Primary | 33 / 132 HP | 666 RPM | 30 / 90 |
| **MP9** | Primary | 26 / 104 HP | 857 RPM | 30 / 120 |
| **Sovereign AWP** | Primary | 115 / 460 HP | 45 RPM | 5 / 30 |
| **Desert Eagle** | Sidearm | 53 / 212 HP | 267 RPM | 7 / 35 |
| **USP-S** | Sidearm | 35 / 140 HP | 352 RPM | 12 / 24 |
| **Glock-18** | Sidearm | 30 / 120 HP | 400 RPM | 20 / 120 |
| **Garam Crimson Karambit** | Melee | 55 / 55 (180 Backstab) | 120 RPM | 1 / 0 |

The catalog contains additional rifles, SMGs, shotguns, pistols, sniper rifles, grenades, a tactical shield, and other equipment. The complete source of truth is `packages/shared/src/constants/weapons.ts`, rather than a manually maintained full armory table here.

### Recoil and spray patterns

Recoil patterns are defined in the shared weapon constants. Pattern samples are represented as pitch/yaw offsets; the first entry in the tracked spray curves is the neutral `[0.0, 0.0]` sample.

<p align="center">
  <img src="docs/assets/spray-patterns.svg" alt="GARAM weapon recoil and spray pattern maps" width="100%">
</p>

### Five-zone hit model

The raycast model applies five damage zones, backed by the shared hitbox constants and anatomical capsule geometry.

<p align="center">
  <img src="docs/assets/hitbox-zones.svg" alt="Five-zone hitbox and penetration model" width="100%">
</p>

- **Head (`HEAD`):** 4.00x multiplier
- **Chest (`CHEST`):** 1.00x baseline damage
- **Stomach (`STOMACH`):** 1.15x multiplier
- **Arms & Hands (`ARMS`):** 0.75x multiplier
- **Legs & Feet (`LEGS`):** 0.75x multiplier

The capsule implementation defines 19 anatomical capsules and supports posture-aware hit registration. Material penetration profiles and the maximum barrier count are handled in the shared raycast implementation.

### Tactical bots

Bot behavior is implemented in the shared `BotBrain` and map-specific tactical configurations. The decision system includes perception zones, reaction timing, aim movement, firing gates, combat footwork, cover-seeking behavior, anti-flash turning, and team-economy decisions. The intent is to avoid instant perfect reactions and give bots readable tactical behavior; this is not a claim that bots replicate human players.

## Client rendering and player experience

The browser client uses Three.js and a dedicated viewmodel scene/camera alongside the world scene. Current client systems include:

- PBR materials, environment lighting, PMREM reflections, and configurable rendering quality.
- First-person weapon and arm rigs, including the shared `cs2_fps_arms.glb` asset, plus third-person operator rigs and animation support.
- Weapon firing, reload and inspect presentation; dropped weapons; pooled combat effects; smoke and incendiary visuals.
- Web Audio playback and procedural sound generation, with spatial-acoustics logic.
- A tactical HUD, team chat, scoreboard, lobby/browser flow, buy menu, orthographic radar, spectator controls and a settings/customizer interface.
- An armory skin pipeline with wear and seed inputs, a 2,005-entry skin catalog, and a WebGPU/WGSL capability path with a browser-side fallback.

The first-person arms asset has a **CC-BY-NC 4.0** license restriction. Third-party assets are not automatically covered by the repository's MIT license; review [the asset licensing register](docs/ASSET_LICENSES.md) before redistribution or commercial use.

## Visual captures

Selected image captures already committed to the repository:

<p align="center">
  <img src="docs/assets/playtests/audit_01_lobby.png" alt="GARAM lobby and environment view" width="49%">
  <img src="docs/assets/playtests/audit_02_garam47_idle.png" alt="Garam-47 first-person viewmodel" width="49%">
</p>
<p align="center">
  <img src="docs/assets/playtests/audit_09_combat_fire_recoil.png" alt="Weapon firing and recoil capture" width="49%">
  <img src="docs/assets/playtests/audit_17_combat_smoke_cloud.png" alt="Smoke effect in the arena" width="49%">
</p>
<p align="center">
  <img src="docs/assets/playtests/audit_20_ortho_radar_hud.png" alt="Combat HUD and radar capture" width="49%">
  <img src="docs/assets/playtests/audit_19_3p_vanguard_bot.png" alt="Third-person Vanguard operator capture" width="49%">
</p>

## Asset catalog

The committed manifests provide the authoritative counts and locations.

| Asset group | Manifest / location | Details |
| :--- | :--- | :--- |
| 3D models | [Kutuza model manifest](packages/client/public/models/kutuza-manifest.json) | 163 optimized GLB files converted from 86 Blender archives; 566.02 MB hosted on the `assets-glb` branch |
| Audio | [Audio manifest](packages/client/public/audio/audio-manifest.json) | 1,106 local audio files: 561 weapon WAVs, 533 player WAVs, and 12 studio MP3s; 141.06 MB |
| Weapon finishes | [Skin catalog](packages/client/public/skins/catalog.json) | 2,005 catalog entries |
| Runtime integrity | `bun run assets:check` | Checks required client runtime assets and entries indexed by the runtime asset manifest |

The 3D model manifest is committed on `main`; the large converted GLBs are hosted separately on `assets-glb` to avoid putting the full 566 MB model pack in the main working tree. Use `bun run assets:sync` to fetch models for local use. The audio files and audio manifest are stored under `packages/client/public/audio/`.

## Default controls

| Action | Default input |
| :--- | :--- |
| Move | `W`, `A`, `S`, `D` |
| Jump | `Space` |
| Crouch | `ControlLeft` |
| Walk | `ShiftLeft` |
| Fire / secondary action | Mouse 1 / Mouse 2 |
| Reload / quick switch | `R` / `Q` |
| Drop / inspect | `G` / `F` |
| Interact / buy | `E` / `B` |
| Radar overview | `M` |
| Quick-select utility | `Z`, `X`, `C`, `V` |
| Spray / night vision | `T` / `N` |

Key bindings can be changed in the client settings. The crouch default is `ControlLeft`; the input manager also recognizes the right Control key.

## Run locally

### Requirements

- Node.js **22.12 or later** (or Node.js 20.19 or later, as required by Vite 8).
- **Bun** (current stable release) for reproducible workspace installation and script execution.

### Install and launch

```bash
git clone https://github.com/EldarJamiyev/GARAM.git
cd GARAM
bun install --frozen-lockfile
bun run dev
```

The development command builds the shared workspace, starts the Node.js server, and starts the Vite client. Open:

- **Game client:** [http://localhost:3000](http://localhost:3000)
- **WebSocket server:** `ws://localhost:2567`
- **Server health:** `http://localhost:2567/health`
- **Public lobby listing:** `http://localhost:2567/lobbies`

On Windows, install Node.js and Bun first; `PLAY_GARAM.bat` verifies Bun, installs exactly from `bun.lock`, launches the client and server in separate windows, and opens the local client in the browser.

### Verification commands

Run from the repository root:

```bash
bun run typecheck
bun run test
bun run build
bun run assets:check
```

The current GitHub Actions workflow runs TypeScript static analysis, the Vitest suite, and production workspace builds. `bun run assets:check` is an additional local asset-integrity command and is not a step in the current CI workflow.

### Optional model sync

```bash
bun run assets:sync -- --list
bun run assets:sync -- --only ak47,m4a4,awp
bun run assets:sync
```

See the [Kutuza integration guide](docs/KUTUZA_ASSET_INTEGRATION.md) and [Multi-Branch & Release Asset Architecture](docs/ASSETS_ARCHITECTURE.md) for how `main`, `assets-glb`, `assets-kutuza-cs2-pack`, and `cs2go-assets-v1` interconnect.

```bash
bun run assets:fetch-releases   # Unpacks CS2GO release volumes into packages/assets/public/
bun run assets:pack-releases    # Bundles < 1.65 GB split release zip volumes in .tmp_release_packs/
```

## Verification snapshot

The latest inspected CI log reports the following test distribution:

| Workspace | Test files | Test cases |
| :--- | ---: | ---: |
| `@garam/shared` | 22 | 143 |
| `@garam/server` | 4 | 18 |
| `@garam/client` | 13 | 84 |
| **Total** | **39** | **245** |

```mermaid
xychart-beta
  title "Baseline CI test cases by workspace"
  x-axis ["Shared", "Server", "Client"]
  y-axis "Test cases" 0 --> 150
  bar [143, 18, 84]
```

<p align="center">
  <img src="docs/assets/stats-dashboard.svg" alt="GARAM source-backed test and asset telemetry dashboard" width="100%">
</p>

The README also has a focused documentation-sync test at `packages/shared/src/__tests__/docs-sync.test.ts`. It checks selected weapon damage and ammunition figures against `WEAPONS`, the five hitbox multipliers against `HITBOX`, and required map, model and control references.

## Project documentation

- [Asset licensing and attribution](docs/ASSET_LICENSES.md)
- [Kutuza 3D and audio asset integration](docs/KUTUZA_ASSET_INTEGRATION.md)
- [AI and asset-generation service router](docs/AI_SERVICES_ROUTER.md)
- [Contributing guidelines](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [Community code of conduct](CODE_OF_CONDUCT.md)
- [MIT license and third-party license scope](LICENSE)

## License and attribution

The repository's [MIT License](LICENSE) applies to original GARAM project material unless a file or accompanying notice states otherwise. Third-party models, textures, fonts, audio, libraries and other content remain under their respective licenses and attribution requirements. In particular, the first-person arms asset is marked **CC-BY-NC 4.0** in the asset register. Do not infer commercial-use permission for the complete asset collection from the root MIT license.

---

<p align="center">
  <strong>GARAM: ZERO HOUR</strong><br>
  Built by Eldar Jamiyev.
</p>
