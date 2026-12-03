import * as THREE from 'three';
import {
  MAP_REGISTRY,
  MapId,
  MapBlockCollider,
  AABBCollider,
} from '@garam/shared';
import { OperatorRig } from '../render/OperatorRig.js';
import { AssetManager } from '../render/AssetManager.js';
import { CS2GO_MAP_SLUG, resolveCs2goUrl } from '../render/CS2GoAssetCatalog.js';
import { MapVisibilityCuller, type MapVisibilityData } from '../render/MapVisibilityCuller.js';
import { extractGlbMeshColliders } from './GlbColliderBuilder.js';
import {
  extractMaterialManifestUrls,
  hydrateCs2goMapMaterials,
  type Cs2goMapConfig,
  type Cs2goMaterialManifest,
  type TextureStreamCapabilities,
} from './Cs2goMapMaterialHydrator.js';
import { settingsStore } from '../core/SettingsStore.js';
import type { BotEntity, MapBuildResult } from './CsOfficeMap.js';
import type { DroppedWeaponManager } from '../combat/DroppedWeaponManager.js';

function tuneCs2goMapMaterials(
  root: THREE.Object3D,
  maxAniso: number,
  options: { castShadow?: boolean; receiveShadow?: boolean; isFoliage?: boolean } = {}
): void {
  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = castShadow;
    obj.receiveShadow = receiveShadow;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshBasicMaterial) {
        if (mat.map) {
          mat.map.anisotropy = maxAniso;
          mat.map.colorSpace = THREE.SRGBColorSpace;
          mat.map.needsUpdate = true;
        }
        if (mat instanceof THREE.MeshStandardMaterial) {
          for (const extra of [mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.aoMap]) {
            if (extra) extra.anisotropy = maxAniso;
          }
          mat.envMapIntensity = Math.min(1.1, mat.envMapIntensity || 0.72);
          if (options.isFoliage) {
            mat.alphaTest = Math.max(mat.alphaTest, 0.42);
            mat.side = THREE.DoubleSide;
            mat.transparent = false;
          }
        }
        mat.needsUpdate = true;
      }
    }
  });
}

function buildFallbackMarkers(
  mapId: MapId,
  sites: { A: { center: { x: number; y: number; z: number } }; B: { center: { x: number; y: number; z: number } } }
): THREE.Group {
  const group = new THREE.Group();
  group.name = `${mapId}_fallback_markers`;
  group.userData.isBombsiteStencil = true;
  const geo = new THREE.RingGeometry(1.4, 1.8, 24);
  geo.rotateX(-Math.PI / 2);
  const matA = new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.75 });
  const matB = new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.75 });
  const mA = new THREE.Mesh(geo, matA);
  mA.position.set(sites.A.center.x, sites.A.center.y + 0.08, sites.A.center.z);
  const mB = new THREE.Mesh(geo, matB);
  mB.position.set(sites.B.center.x, sites.B.center.y + 0.08, sites.B.center.z);
  group.add(mA, mB);
  return group;
}

export interface Cs2goMapReadyPayload {
  root: THREE.Group;
  srcSlug: string;
  culler: MapVisibilityCuller | null;
  config: Cs2goMapConfig | null;
  blocks?: MapBlockCollider[];
  colliders?: AABBCollider[];
}

export interface Cs2goArenaBuildOptions {
  capabilities?: TextureStreamCapabilities;
  onGlbReady?: (payload: Cs2goMapReadyPayload) => void;
  onTexturesHydrated?: (root: THREE.Group, stats: { matchedMaterials: number; streamedTextures: number }) => void;
}

async function fetchJsonOptional<T>(assetPath: string, signal: AbortSignal): Promise<T | null> {
  try {
    const res = await fetch(resolveCs2goUrl(assetPath), { signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Unified async CS2 GLB arena builder for `de_mirage`, `de_inferno`, `de_nuke`, `de_vertigo`,
 * `de_cache`, `cs2_dust2`, `cs2_inferno`, and `cs2_nuke`.
 *
 * Streams each map's `*-config.json`, primary `.glb.gz`, external Source 2 material manifests
 * (`environment`, `common-complex`, `legacy`, `glass`, `parallax`, `water`, `lightmapped`),
 * 3D skybox world, foliage sub-scene, overhead cables, and per-NAV visibility culler with
 * bounded concurrency and clean abort/disposal on map switching.
 */
export function buildCs2goArenaMap(
  mapId: MapId,
  scene: THREE.Scene,
  _droppedWeapons?: DroppedWeaponManager,
  options?: Cs2goArenaBuildOptions
): MapBuildResult {
  const desc = MAP_REGISTRY[mapId];
  const srcSlug = CS2GO_MAP_SLUG[mapId] ?? 'mirage';

  const abortController = new AbortController();
  const { signal } = abortController;

  const root = new THREE.Group();
  root.name = `${mapId}_map_root`;
  root.userData.isMapRoot = true;
  root.userData.abortController = abortController;
  root.userData.hydrationDone = false;
  root.userData.hydratedTextures = [] as THREE.Texture[];
  scene.add(root);

  const fallbackMarkers = buildFallbackMarkers(mapId, desc.bombsites);
  root.add(fallbackMarkers);

  const assets = AssetManager.getInstance();
  const maxAniso = assets.getMaxAnisotropy();
  const caps: TextureStreamCapabilities = options?.capabilities ?? {
    supportsBptc: false,
    supportsS3tc: false,
    isSoftwareGl: false,
  };

  assets.reportProgress(12, `LOADING ${desc.displayName} ARENA`);

  const runAsyncLoad = async (): Promise<void> => {
    const config =
      srcSlug === 'dust2'
        ? null
        : await fetchJsonOptional<Cs2goMapConfig>(`/models/maps/${srcSlug}-config.json`, signal);
    if (signal.aborted || !root.parent) return;

    const primaryModelPath = config?.model ?? `/models/maps/${srcSlug}.glb.gz`;
    const primaryUrl = resolveCs2goUrl(primaryModelPath);
    assets.reportProgress(28, `STREAMING ${desc.displayName} GEOMETRY`);

    let gltf;
    try {
      gltf = await assets.loadRawGLTF(primaryUrl, 3, signal);
    } catch (primaryErr) {
      const fallbackPath = `/models/maps/${srcSlug}.glb.gz`;
      if (primaryModelPath !== fallbackPath) {
        gltf = await assets.loadRawGLTF(resolveCs2goUrl(fallbackPath), 3, signal);
      } else {
        throw primaryErr;
      }
    }
    if (signal.aborted || !root.parent) return;

    const glbRoot = gltf.scene;
    tuneCs2goMapMaterials(glbRoot, maxAniso, { castShadow: true, receiveShadow: true });
    glbRoot.name = `${mapId}_cs2go_glb`;
    root.add(glbRoot);

    // Supplement any missing floor tiles on Mirage (e.g. A-site / B-site courtyards)
    let updatedBlocks: MapBlockCollider[] | undefined;
    let updatedColliders: AABBCollider[] | undefined;
    if (mapId === 'de_mirage') {
      const extraFloors = extractGlbMeshColliders(glbRoot, {
        cellSize: 1.0,
        floorsOnly: true,
        existingBlocks: desc.blocks as MapBlockCollider[],
      });
      if (extraFloors.blocks.length > 0) {
        updatedBlocks = [...(desc.blocks as MapBlockCollider[]), ...extraFloors.blocks];
        updatedColliders = [...(desc.colliders as AABBCollider[]), ...extraFloors.colliders];
      }
    }

    let culler: MapVisibilityCuller | null = null;
    const visJson = await fetchJsonOptional<MapVisibilityData>(`/models/maps/${srcSlug}-visibility.json`, signal);
    if (visJson && !signal.aborted && root.parent) {
      culler = MapVisibilityCuller.create(visJson, glbRoot) ?? null;
    }

    const mainManifests = extractMaterialManifestUrls(config);
    assets.reportProgress(
      mainManifests.length > 0 ? 58 : 92,
      mainManifests.length > 0 ? `STREAMING ${desc.displayName} TEXTURES` : `${desc.displayName} READY`
    );

    options?.onGlbReady?.({
      root,
      srcSlug,
      culler,
      config,
      blocks: updatedBlocks,
      colliders: updatedColliders,
    });

    const transferHydratedTextures = (subRoot: THREE.Object3D) => {
      const subTex = subRoot.userData.hydratedTextures as THREE.Texture[] | undefined;
      if (subTex?.length) {
        (root.userData.hydratedTextures as THREE.Texture[]).push(...subTex);
        subRoot.userData.hydratedTextures = [];
      }
    };

    const loadSubWorldFoliage = async (foliagePath: string | undefined, suffix: string) => {
      if (!foliagePath || signal.aborted || !root.parent) return;
      const folJson = await fetchJsonOptional<Cs2goMaterialManifest>(foliagePath, signal);
      if (!folJson?.model || signal.aborted || !root.parent) return;
      try {
        const folGltf = await assets.loadRawGLTF(resolveCs2goUrl(folJson.model), 2, signal);
        if (signal.aborted || !root.parent || !folGltf?.scene) return;
        const folRoot = folGltf.scene;
        folRoot.name = `${mapId}_cs2go_${suffix}`;
        tuneCs2goMapMaterials(folRoot, maxAniso, { castShadow: false, receiveShadow: true, isFoliage: true });
        root.add(folRoot);

        await hydrateCs2goMapMaterials(folRoot, [foliagePath], {
          ...caps,
          maxAniso,
          signal,
          isFoliage: true,
        });
        transferHydratedTextures(folRoot);
      } catch {
        // Non-fatal
      }
    };

    // Parallel non-blocking hydration: external PBR materials + 3D skybox + foliage + clutter + cables
    const hydrateMainPromise = mainManifests.length > 0
      ? hydrateCs2goMapMaterials(glbRoot, mainManifests, {
          ...caps,
          maxAniso,
          signal,
          onHydrationBatch: () => {
            if (!signal.aborted && root.parent) {
              options?.onTexturesHydrated?.(root, { matchedMaterials: 0, streamedTextures: 0 });
            }
          },
        }).then((stats) => {
          transferHydratedTextures(glbRoot);
          return stats;
        })
      : Promise.resolve({ matchedMaterials: 0, streamedTextures: 0 });

    const skyboxPromise = (async () => {
      if (!config?.skyWorld || signal.aborted || !root.parent) return;
      const skyConfig = await fetchJsonOptional<Cs2goMapConfig>(config.skyWorld, signal);
      if (!skyConfig?.model || signal.aborted || !root.parent) return;
      try {
        const skyGltf = await assets.loadRawGLTF(resolveCs2goUrl(skyConfig.model), 2, signal);
        if (signal.aborted || !root.parent || !skyGltf?.scene) return;
        const skyRoot = skyGltf.scene;
        skyRoot.name = `${mapId}_cs2go_skybox`;
        tuneCs2goMapMaterials(skyRoot, maxAniso, { castShadow: false, receiveShadow: false });
        root.add(skyRoot);

        const skyManifests = extractMaterialManifestUrls(skyConfig);
        if (skyManifests.length > 0) {
          await hydrateCs2goMapMaterials(skyRoot, skyManifests, { ...caps, maxAniso, signal });
          transferHydratedTextures(skyRoot);
        }
        await loadSubWorldFoliage(skyConfig.foliageMaterials, 'skybox_foliage');
      } catch {
        // Non-fatal: atmospheric sky dome remains visible
      }
    })();

    const foliagePromise = loadSubWorldFoliage(config?.foliageMaterials, 'foliage');

    const clutterPromise = (async () => {
      if (!config?.clutterWorld || signal.aborted || !root.parent) return;
      const clutterConfig = await fetchJsonOptional<Cs2goMapConfig>(config.clutterWorld, signal);
      if (!clutterConfig?.model || signal.aborted || !root.parent) return;
      try {
        const clutterGltf = await assets.loadRawGLTF(resolveCs2goUrl(clutterConfig.model), 2, signal);
        if (signal.aborted || !root.parent || !clutterGltf?.scene) return;
        const clutterRoot = clutterGltf.scene;
        clutterRoot.name = `${mapId}_cs2go_clutter`;
        tuneCs2goMapMaterials(clutterRoot, maxAniso, { castShadow: false, receiveShadow: true });
        root.add(clutterRoot);

        const clutterManifests = extractMaterialManifestUrls(clutterConfig);
        if (clutterManifests.length > 0) {
          await hydrateCs2goMapMaterials(clutterRoot, clutterManifests, { ...caps, maxAniso, signal });
          transferHydratedTextures(clutterRoot);
        }
        await loadSubWorldFoliage(clutterConfig.foliageMaterials, 'clutter_foliage');
      } catch {
        // Non-fatal
      }
    })();

    const cablesPath = config?.cablesWorld ?? (srcSlug === 'dust2' ? '/models/maps/dust2-cables.glb.gz' : undefined);
    const cablesPromise = (async () => {
      if (!cablesPath || signal.aborted || !root.parent) return;
      try {
        const cableGltf = await assets.loadRawGLTF(resolveCs2goUrl(cablesPath), 2, signal);
        if (!signal.aborted && root.parent && cableGltf?.scene) {
          cableGltf.scene.name = `${mapId}_cs2go_cables`;
          tuneCs2goMapMaterials(cableGltf.scene, maxAniso, { castShadow: false, receiveShadow: false });
          root.add(cableGltf.scene);
        }
      } catch {
        // Non-fatal
      }
    })();

    const [stats] = await Promise.all([
      hydrateMainPromise,
      skyboxPromise,
      foliagePromise,
      clutterPromise,
      cablesPromise,
    ]);
    if (signal.aborted || !root.parent) return;
    root.userData.hydrationDone = true;
    assets.reportProgress(100, `${desc.displayName} READY`);
    options?.onTexturesHydrated?.(root, stats);
  };

  void runAsyncLoad().catch((err) => {
    if (signal.aborted || !root.parent) return;
    console.warn(`[CS2GoMapBuilder] ${srcSlug} fallback mode:`, err);
    const fallbackMat = new THREE.MeshStandardMaterial({ color: 0x7a7e84, roughness: 0.85, metalness: 0.08 });
    const blocks = desc.blocks as MapBlockCollider[];
    const step = Math.max(1, Math.floor(blocks.length / 800));
    for (let i = 0; i < blocks.length; i += step) {
      const b = blocks[i];
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ),
        fallbackMat
      );
      m.position.set((b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, (b.minZ + b.maxZ) * 0.5);
      root.add(m);
    }
    root.userData.hydrationDone = true;
    assets.reportProgress(100, `${desc.displayName} READY`);
    options?.onGlbReady?.({ root, srcSlug, culler: null, config: null });
  });

  const playerFaction = settingsStore.settings.faction;
  let sameFactionCount = 0;
  const activeBotConfigs = desc.tacticalBots.filter((cfg) => {
    if (cfg.team !== playerFaction) return true;
    sameFactionCount++;
    return sameFactionCount <= 4;
  });

  const bots: BotEntity[] = activeBotConfigs.map((cfg) => {
    const rig = new OperatorRig(cfg.team, cfg.name);
    rig.root.position.set(cfg.waypoints[0].x, cfg.waypoints[0].y, cfg.waypoints[0].z);
    scene.add(rig.root);
    return {
      id: cfg.id,
      name: cfg.name,
      team: cfg.team,
      mesh: rig.root,
      rig,
      health: 100,
      maxHealth: 100,
      armor: 100,
      hasHelmet: true,
      isDead: false,
      kills: 0,
      deaths: 0,
      patrolWaypoints: cfg.waypoints.map((w) => ({ ...w })),
      waypointIndex: 0,
      patrolTarget: { ...cfg.waypoints[0] },
      lastShotTime: 0,
      vx: 0,
      vz: 0,
      weaponId: cfg.team === 'Vanguard' ? 'm4a4' : 'garam-47',
    };
  });

  return {
    blocks: desc.blocks as MapBlockCollider[],
    colliders: desc.colliders as AABBCollider[],
    bots,
  };
}
