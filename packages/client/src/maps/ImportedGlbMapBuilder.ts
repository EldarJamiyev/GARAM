import * as THREE from 'three';
import {
  MAP_REGISTRY,
  type AABBCollider,
  type MapBlockCollider,
  type MapId,
} from '@garam/shared';
import { AssetManager } from '../render/AssetManager.js';
import { OperatorRig } from '../render/OperatorRig.js';
import { extractGlbMeshColliders } from './GlbColliderBuilder.js';
import type { BotEntity, MapBuildResult } from './CsOfficeMap.js';

const IMPORTED_GLB_PATHS: Partial<Record<MapId, string>> = {
  cs_assault: '/maps/cs_assault_with_real_light.glb',
  cs_italy: '/maps/cs_italy_with_real_light.glb',
  cs_office_glb: '/maps/cs_office_with_real_light.glb',
};

export interface ImportedGlbReadyData {
  blocks: MapBlockCollider[];
  colliders: AABBCollider[];
}

/**
 * Builds an imported GLB map (`cs_assault`, `cs_italy`, `cs_office`) from
 * `packages/client/public/maps/cs_*_with_real_light.glb`, extracting watertight
 * floor slabs and subdivided wall AABBs from the mesh triangles and spawning bots.
 */
export function buildImportedGlbMap(
  mapId: MapId,
  scene: THREE.Scene,
  onReady?: (data?: ImportedGlbReadyData) => void
): MapBuildResult {
  const desc = MAP_REGISTRY[mapId];
  const glbPath = IMPORTED_GLB_PATHS[mapId] ?? '/maps/cs_office_with_real_light.glb';

  const initialBlocks: MapBlockCollider[] = [...desc.blocks];
  const initialColliders: AABBCollider[] = [...desc.colliders];

  const root = new THREE.Group();
  root.name = `${mapId}_imported_root`;
  root.userData.isMapRoot = true;
  const abortController = new AbortController();
  root.userData.abortController = abortController;
  scene.add(root);

  const assets = AssetManager.getInstance();
  const maxAniso = assets.getMaxAnisotropy();
  assets.reportProgress(18, `LOADING ${desc.displayName}`);

  void assets
    .loadRawGLTF(glbPath, 2, abortController.signal)
    .then((gltf) => {
      if (abortController.signal.aborted || !root.parent) return;
      const model = gltf.scene;
      model.name = `${mapId}_imported_glb`;
      model.updateMatrixWorld(true);

      model.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshBasicMaterial || mat instanceof THREE.MeshStandardMaterial) {
            if (mat.map) {
              mat.map.anisotropy = maxAniso;
              mat.map.colorSpace = THREE.SRGBColorSpace;
              mat.map.needsUpdate = true;
            }
            mat.needsUpdate = true;
          }
        }
      });

      root.add(model);

      const extracted = extractGlbMeshColliders(model, {
        cellSize: 1.0,
        floorsOnly: false,
      });

      assets.reportProgress(100, `${desc.displayName} READY`);
      if (extracted.colliders.length > 0) {
        onReady?.({ blocks: extracted.blocks, colliders: extracted.colliders });
      } else {
        onReady?.();
      }
    })
    .catch((err) => {
      if (!abortController.signal.aborted) {
        console.warn(`[ImportedGlbMapBuilder] Failed to load ${glbPath}:`, err);
        assets.reportProgress(100, `${desc.displayName} READY`);
        onReady?.();
      }
    });

  const bots: BotEntity[] = desc.tacticalBots.map((cfg) => {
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

  return { blocks: initialBlocks, colliders: initialColliders, bots };
}
