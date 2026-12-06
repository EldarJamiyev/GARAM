# GARAM: ZERO HOUR

<p align="center">
  <img src="docs/assets/hero-banner.svg" alt="GARAM: ZERO HOUR project banner" width="100%">
</p>

<p align="center">
  <strong>PRECISION UNDER PRESSURE — Counter-Strike 2 Mechanical & Visual Parity in the Browser.</strong><br>
  128 Hz Sub-Tick Kinematics · 3D Volumetric Reactive Smokes · Dual-Pass Three.js PBR · Authoritative Multiplayer
</p>

<p align="center">
  <a href="https://github.com/EldarJamiyev/GARAM/actions/workflows/ci.yml"><img src="https://github.com/EldarJamiyev/GARAM/actions/workflows/ci.yml/badge.svg?branch=main" alt="GARAM CI"></a>
  <a href="https://github.com/EldarJamiyev/GARAM/actions/workflows/deploy.yml"><img src="https://github.com/EldarJamiyev/GARAM/actions/workflows/deploy.yml/badge.svg?branch=main" alt="Deployment workflow"></a>
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white" alt="Strict TypeScript">
  <img src="https://img.shields.io/badge/Rendering-Three.js%20%2B%20WebGL2-000000?logo=threedotjs&logoColor=white" alt="Three.js and WebGL2">
  <img src="https://img.shields.io/badge/License-MIT-2F855A" alt="MIT license">
</p>

---

## Overview

**GARAM: ZERO HOUR** is a competitive, Counter-Strike 2-inspired browser tactical FPS built around 128 Hz fixed-step kinematics, sub-tick input precision, deterministic ballistics, volumetric smoke occlusion, tactical AI, and authoritative multiplayer rooms.

The repository integrates the modular `@garam/*` monorepo workspaces (`packages/shared`, `packages/client`, `packages/server`) with the Source 2 runtime asset & simulation collection (`packages/assets`, `packages/protocol`, `packages/simulation`, `apps/game`, `apps/server`).

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser · @garam/client"]
    Input["128 Hz + Sub-Tick Input & Prediction"]
    Render["Dual-Pass Three.js PBR + Volumetric Smoke"]
    UI["Panorama HUD · Buy Grid · Radar · Premier Veto"]
    Input --> Render
    Render --> UI
  end

  subgraph Kernel["@garam/shared"]
    Movement["128 Hz SAT Kinematics & Boosts"]
    Combat["Arsenal · Ballistics · Voxel Utility"]
    Match["MapRegistry · Economy · Tactical AI"]
    Codec["Binary Codec · LagComp · Replay"]
    Movement --> Combat
    Combat --> Match
    Match --> Codec
  end

  subgraph Runtime["Authoritative Server · @garam/server"]
    Room["GameRoom · MR12 / Premier / Wingman / Arms Race"]
    Boundary["PVS Anti-Wallhack · Backtrack Clamp · CSTV"]
    Room --> Boundary
  end

  Browser <-->|"Binary WebSocket inputs & PVS snapshots"| Runtime
  Browser --> Kernel
  Runtime --> Kernel
```

| Workspace / Area | Location | Responsibility |
| :--- | :--- | :--- |
| **Shared Kernel** | `packages/shared` | Pure deterministic TypeScript: 128 Hz SAT kinematics, sub-tick combat, 5-zone / 19-capsule hitboxes, volumetric smoke grid, `MapRegistry`, economy, tactical AI, binary codec |
| **Browser Client** | `packages/client` | Three.js WebGL2/WebGPU renderer, dual-pass `cs2_fps_arms.glb` & native viewmodels, spatial acoustics, HUD, 5-column buy menu, Premier veto, practice suite, customizer |
| **Match Server** | `packages/server` | Authoritative `GameRoom`, lag-compensated hitbox rewind, PVS fog-of-war culling, room registry, chunked export endpoint |
| **Runtime Assets** | `packages/assets` | Source 2 GLBs, 34 firearms, 22 knives, 10 glove families, 140+ agents, 2,005 skins, 115 music kits, SHA-256 manifest & `cs2go-assets-v1` release streamer |
| **Native CS2GO App** | `apps/game`, `apps/server`, `packages/simulation`, `packages/protocol` | Standalone Bun/Vite Source 2 lightmapped client and 128 Hz room server |

---

## Arenas & Match Modes

Sixteen map descriptors are registered in the shared `MapRegistry` (classic GARAM arenas, hostage maps, CS2 Source 2 GLB arenas with baked PVS visibility, and Blender + Poly Haven CC0 PBR Active Duty arenas):

| Map ID | In-Game Label | Objective | Pipeline |
| :--- | :--- | :--- | :--- |
| `de_dust2` | **DE_DUST2 (A-SITE)** | Bomb Defusal | Baked Lightmap GLB |
| `de_mirage` | **DE_MIRAGE (CS2 GLB)** | Bomb Defusal | CS2GO Source 2 GLB + PVS |
| `de_anubis` | **DE_ANUBIS (ACTIVE DUTY)** | Bomb Defusal | Blender + Poly Haven CC0 PBR GLB |
| `de_ancient` | **DE_ANCIENT (ACTIVE DUTY)** | Bomb Defusal | Blender + Poly Haven CC0 PBR GLB |
| `de_cache` | **DE_CACHE (CS2 GLB)** | Bomb Defusal | CS2GO Source 2 GLB + PVS |
| `de_inferno` | **DE_INFERNO** | Bomb Defusal | Procedural / CS2 Hybrid |
| `de_nuke` | **DE_NUKE** | Bomb Defusal | Multi-Level + Lower Radar |
| `de_vertigo` | **DE_VERTIGO (CS2 GLB)** | Bomb Defusal | High-Altitude + Lower Radar |
| `cs_office` | **CS_OFFICE** | Hostage Rescue | Hostage Extraction Arena |
| `cs_italy` | **CS_ITALY** | Hostage Rescue | Imported GLB Colliders |
| `cs_assault` | **CS_ASSAULT** | Hostage Rescue | Imported GLB Colliders |
| `fy_snow` | **FY_SNOW** | Elimination / Warmup | Fast Aim Arena |

Supported match modes include **Premier 5v5** (interactive 7-map Pick/Ban Map Veto with 7-axis win-rate radar, MR12 + MR3 `\$10,000` Overtime, 4x 30s Tactical Timeouts, CS Rating tiers), **Competitive 5v5** (MR12), **Wingman 2v2** (MR8), **Casual 10v10**, **Deathmatch**, **Arms Race** (16-tier Golden Knife progression + Zeus demotion), **Hostage Rescue**, **MatchZy Tournament Mode** (`.ready`, knife round `.stay`/`.switch`, `.pause`/`.unpause`, `.backup`, `.coach` + authenticated HTTP `/api/rcon` & `/api/gsi`), and **Practice Mode** (PiP Grenade Camera, 3D pro nade lineup annotations with landing accuracy grading, `sv_rethrow_last_grenade`, `bot_mimic_record`/`play`, Client/Server Impact Inspector).

Additional CS2 1:1 parity & direct open-source reuse systems (`R1`–`R8`) include **YaPB C++20 -> WASM Bot AI** (`packages/shared/wasm/yapb_bot.wasm` compiled cleanly via Zig + WASI bridge with live `SmokeOccluder[]` vision suppression), **Source Movement Physics** (`@unsurf/cs-movement` via `UnsurfMovementAdapter`), **CS2 Codecs & Economy** (`csgo-sharecode`, `sak0a/cs2-inspect-lib`, `@ianlucas/cs2-lib`, `ByMykel/CSGO-API`), **Verbatim CS2GO Ballistics/Recoil** (`scripts/build-cs2go-pure.mjs`), **Native Source `.bsp`/`.vpk`/`.mdl` Loaders** (`magcius/noclip.website` + `gkjohnson/source-engine-model-loader` + `ValveResourceFormat` CLI importer, preserving all 14 existing CS2 `.glb` models), **Resonance Audio Ambisonic HRTF** (`resonance-audio` + `Cs2SoundEventCatalog`), **MatchZy Get5 Parity & Real `.dem` Replays** (`shobhit-pathak/MatchZy`, `@laihoe/demoparser2`, `cs2parser/browser`, `sapphyrus/CSGO-Grenades`, HLTV Rating 1.0/2.0), and **Lexogrine React Broadcast HUD** (`third_party/cs2-react-hud/` lazy-mounted in `BroadcastHudOverlay`).

Custom in-repo gameplay subsystems also include sub-tick input/shot evaluation, native Source 2 `~` Developer Console (`ConVarRegistry`, `noclip`, `bot_place`, `autoexec.cfg`), `LocalGameCoordinator` (StatTrak™, Storage Units, weighted Case Unboxing, 10-item Trade-Up Contracts), full CS2 killfeed modifiers (No-Scope, Airborne, Through-Smoke, Attacker-Flashed, Wallbang, Headshot, `+ FlashAssist`), all-16 calibrated local radar PNGs (with multi-level lower decks for Nuke/Vertigo/Anubis), left-side Panorama `F1`/`F2` Vote UI, Spectator X-Ray `X` & Grenade Follow Cam `Alt`, Distinct Site A vs. Site B C4 beep pitch, 2-man boost & run-boost mechanics, 1P legs & self-shadows (`FirstPersonBodyRig`), 3D flood-fill volumetric smokes, interactive 15-slot (`5x3`) faction loadout decks, 5-slot free-placement stickers + engraved Name Tags + CNC Titanium Charm pendulum, CSTV `.cs2dem` & `.dem` interactive replay/heatmap scrubber, and automated third-party license enforcement (`npm run licenses:check`).

---

## Combat, Arsenal & Hit Registration

The shared kernel (`packages/shared/src/constants/weapons.ts`) defines all firearms, 22 knives, Zeus x27 rechargeable taser, C4, Healthshot, and full tactical utility. Core telemetry verified by `docs-sync.test.ts`:

| Weapon | Slot | Body / Head Damage | Fire Rate | Magazine / Reserve |
| :--- | :---: | :---: | :---: | :---: |
| **Garam-47 (AK-47)** | Primary | 36 / 144 HP | 600 RPM | 30 / 90 |
| **Vanguard M4A1-S** | Primary | 33 / 132 HP | 666 RPM | 25 / 75 |
| **M4A4** | Primary | 33 / 132 HP | 666 RPM | 30 / 90 |
| **MP9** | Primary | 26 / 104 HP | 857 RPM | 30 / 120 |
| **Sovereign AWP** | Primary | 115 / 460 HP | 45 RPM | 5 / 30 |
| **Desert Eagle** | Sidearm | 53 / 212 HP | 267 RPM | 7 / 35 |
| **USP-S** | Sidearm | 35 / 140 HP | 352 RPM | 12 / 24 |
| **Glock-18** | Sidearm | 30 / 120 HP | 400 RPM | 20 / 120 |
| **Garam Crimson Karambit** | Melee | 55 / 55 (180 Backstab) | 120 RPM | 1 / 0 |

### Recoil & Spray Patterns

<p align="center">
  <img src="docs/assets/spray-patterns.svg" alt="GARAM weapon recoil and spray pattern maps" width="100%">
</p>

### Five-Zone Hitbox & Penetration Model

<p align="center">
  <img src="docs/assets/hitbox-zones.svg" alt="Five-zone hitbox and penetration model" width="100%">
</p>

- **Head (`HEAD`):** 4.00x multiplier
- **Chest (`CHEST`):** 1.00x baseline damage
- **Stomach (`STOMACH`):** 1.15x multiplier
- **Arms & Hands (`ARMS`):** 0.75x multiplier
- **Legs & Feet (`LEGS`):** 0.75x multiplier

---

## Default Controls

| Action | Default Input |
| :--- | :--- |
| Move | `W`, `A`, `S`, `D` |
| Jump | `Space` |
| Crouch | `ControlLeft` |
| Silent Walk | `ShiftLeft` |
| Fire / Secondary Action | `Mouse 1` / `Mouse 2` (or `Mouse 1 + Mouse 2` Middle-Throw) |
| Reload / Quick Switch | `R` / `Q` |
| Switch Viewmodel Hand | `H` |
| Drop Weapon or Grenade / Inspect | `G` / `F` |
| Interact / Defuse / Buy Menu | `E` / `B` |
| Contextual Tactical Ping | `Mouse 3` / `AltLeft` |
| Radar Overview | `M` |
| Quick-Select Utility | `Z`, `X`, `C`, `V` |
| Spray Decal / Practice Rethrow | `T` / `P` (`Shift+P` Rethrow) |
| Source 2 Developer Console / Match Vote | `` ` `` (`Backquote`) / `F1` YES · `F2` NO |
| Spectator Mode / X-Ray / Grenade Cam / Broadcast HUD | `Space` / `X` / `AltLeft` / `O` |

---

## Run & Verify Locally

```bash
npm install
npm run dev          # Starts @garam/server (ws://localhost:2567) + @garam/client (http://localhost:3000)
npm run typecheck      # Strict TypeScript static analysis across all workspaces
npm run licenses:check # Verifies 4-tier SPDX third-party governance & CS2 GLBs
npm run test           # Deterministic Vitest suite (npx vitest run --maxWorkers=2)
npm run build          # Production builds across shared, server, and client
```

On Windows, double-click `PLAY_GARAM.bat` for one-click server + browser launch.

<p align="center">
  <img src="docs/assets/stats-dashboard.svg" alt="GARAM source-backed test and asset telemetry dashboard" width="100%">
</p>

## Documentation & Attribution

- [Asset Attribution & Licensing](docs/ASSET_LICENSES.md)
- [Multi-Branch & Release Asset Architecture](docs/ASSETS_ARCHITECTURE.md)
- [AI Services Router](docs/AI_SERVICES_ROUTER.md)
- [Multiplayer Server Guide](apps/server/README.md)
- [Asset Pipeline Notes](packages/assets/README.md)
- [MIT License](LICENSE) — applies to original GARAM project material; third-party models, textures, audio, fonts, and upstream CS2GO code (`3kh0/cs2go`) retain their respective licenses and attribution notices.
