# GARAM: ZERO HOUR — GitHub & Google AI Studio Asset Architecture

To keep the repository fast to clone and fully readable inside **Google AI Studio**, large binary archives live outside `main` while every TypeScript file, shader, and catalog manifest stays on `main`:

| GitHub Location | Contents | Size / Constraints | Purpose |
| :--- | :--- | :--- | :--- |
| **`main` branch** | `@garam/{shared,client,server}`, `apps/game`, `packages/{simulation,protocol}`, `packages/assets` catalogs & JSONs, `packages/assets/release-packs.json`, `kutuza-manifest.json`, `audio-manifest.json` | Slim (`< 100 MB` binary assets) | Full source of truth for **Google AI Studio**, CI (`typecheck`, `test`, `build`), and local development |
| **`assets-glb` branch** | Pre-baked 3D operator & weapon fallback `.glb` files | Per-branch model store | CDN/raw GitHub fallback (`https://raw.githubusercontent.com/EldarJamiyev/GARAM/assets-glb/...`) via `npm run assets:sync` |
| **Release `assets-kutuza-cs2-pack`** | 9 split `.blend` Kutuza source archives | Blender source pack | Editable 3D source packs for Blender MCP workflow |
| **Release `cs2go-assets-v1`** | Split `< 1.65 GB` `.zip` packs containing `packages/assets/public/` (`view-hands.glb`, 64 `gloves/agents/*.glb`, 10 glove models, 35 weapons, 22 knives, 80 agents, 115 music kits, 6 CS2 GLB maps, 2,005 skins) | `< 1.65 GB` per volume | Local runtime sync via `npm run assets:fetch-releases` (`VITE_CS2GO_ASSETS_BASE` supported for R2/CDN) |

## Local Serving Without File Duplication

`packages/client/vite.config.ts` attaches a dev & preview middleware plugin (`garam-serve-cs2go-assets`) that transparently serves `/cs2go-assets/...` (and missing `/models/`, `/audio/`, `/skins/`, `/ui/`, `/maps/` requests) straight from `packages/assets/public/`, avoiding duplicating ~14 GB of runtime assets inside `packages/client/public/`.
