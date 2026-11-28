# Kutuza CS2 3D & Audio Asset Integration Guide (Google AI Studio & WebGL2)

All **163 web-ready 3D models** (converted from the 86 Kutuza CS2 `.blend` archives) and **1,094 tactical `.wav` audio clips** are indexed on `main` for zero-friction integration in Google AI Studio and Vite/Three.js.

---

## 1. Why Assets Are Structured This Way

- **Audio (`weapons/` + `player/`):** All **1,094 `.wav` files** (561 weapon sounds + 533 player sounds) are committed directly on `main` under `packages/client/public/audio/` and served at `/audio/...`. See [`packages/client/public/audio/audio-manifest.json`](../packages/client/public/audio/audio-manifest.json) for the complete indexed list.
- **3D Models (`Kutuza CS2 Pack`):** The original 9 `.zip` files on GitHub Release [`assets-kutuza-cs2-pack`](https://github.com/EldarJamiyev/GARAM/releases/tag/assets-kutuza-cs2-pack) contain 17.31 GB of raw Blender `.blend` files, which Three.js cannot load directly and GitHub Releases does not serve with browser CORS headers.
- **Converted Web-Ready `.glb`s (`assets-glb` branch):** All 86 `.blend` files (including multi-variant operator packs) have been converted into **163 individual glTF 2.0 `.glb` files** (`566 MB` total, max `6.7 MB` per file) with proper PBR BaseColor JPEG, packed ORM (`R=AO, G=Roughness, B=Metallic`) PNG, and OpenGL `+Y` normal maps, hosted on the orphan branch `assets-glb`.
- **CORS-Enabled Direct Loading:** Both CDN and raw URLs return HTTP `200` with `Access-Control-Allow-Origin: *`, so `AssetManager.getInstance().loadModel(url, ...)` loads any model straight into Three.js in Google AI Studio without cloning 566 MB onto `main`:
  - Primary CDN: `https://cdn.jsdelivr.net/gh/EldarJamiyev/GARAM@assets-glb/<glbPath>`
  - Fallback Raw: `https://raw.githubusercontent.com/EldarJamiyev/GARAM/assets-glb/<glbPath>`

---

## 2. Manifests on `main`

| Manifest | Purpose | Path |
| :--- | :--- | :--- |
| **3D Models Catalog (163 GLBs)** | Every rifle, pistol, SMG, shotgun/heavy, 22 knives, 6 grenades, bullets/casings, C4 & defuser, chicken, healthshot, StatTrak module, and 85 CT/T operator variants with `url`, `rawUrl`, `socketBones`, and `bounds`. | `packages/client/public/models/kutuza-manifest.json` |
| **Audio Catalog (1,106 files)** | All 561 `weapons/*.wav`, 533 `player/*.wav`, and 12 studio `.mp3` clips grouped by folder (`/audio/...`). | `packages/client/public/audio/audio-manifest.json` |

---

## 3. Integrating in Three.js / `AssetManager.ts` / `WeaponViewmodel.ts`

```ts
// 1. Fetch the lightweight catalog on main
const res = await fetch('/models/kutuza-manifest.json');
const catalog = await res.json();

// 2. Look up any model by ID (or via catalog.garamWeaponMapping['garam-47'])
const akEntry = catalog.models.find((m) => m.id === 'ak47');

// 3. Load directly via AssetManager (uses CORS-enabled jsDelivr URL)
const model = await AssetManager.getInstance().loadModel(akEntry.url, {
  targetLength: 0.88,
  anchorBoneName: 'weapon_hand_r',
  envMapIntensity: 1.85,
});
```

### Key Socket & Bone Conventions Preserved in Kutuza GLBs
- **Weapons:** `weapon_hand_r` (primary grip pivot), `muzzle` (muzzle flash origin), `v_weapon_*_clip` / `mag`, `v_weapon_*_bolt` / `slide`, `v_weapon_*_trigger`.
- **CT / T Operators (85 variants across SAS, ST6, SWAT, FBI, Diver, Gendarmerie, Heavy, Phoenix, Leet, Balkan, Professional, Jungle Raider, Jumpsuit):** `pelvis`, `spine_0`..`spine_3`, `head_0`, `hand_l` / `hand_r`, `weapon_hand_l` / `weapon_hand_r`, `weapon_r_iktarget` / `weapon_l_iktarget` — compatible with `OperatorArmIK.ts`.

### Optional Local Sync (If Running Node Locally)
```bash
npm run assets:sync -- --list
npm run assets:sync -- --only ak47,m4a4,awp,ct_sas_ctm_sas
npm run assets:sync   # Downloads all 163 GLBs into packages/client/public/models/kutuza/
```
