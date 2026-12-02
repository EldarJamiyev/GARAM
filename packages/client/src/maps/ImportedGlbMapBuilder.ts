import * as THREE from 'three';
import {
  MAP_REGISTRY,
  type AABBCollider,
  type MapBlockCollider,
  type MapId,
} from '@garam/shared';
import { AssetManager } from '../render/AssetManager.js';
import type { BotEntity, MapBuildResult } from './CsOfficeMap.js';

const IMPORTED_GLB_PATHS: Partial<Record<MapId, string>> = {
  cs_assault: '/maps/cs_assault_with_real_light.glb',
  cs_italy: '/maps/cs_italy_with_real_light.glb',
  cs_office: '/maps/cs_office_with_real_light.glb',
};

/**
 * Builds an imported GLB map (`cs_assault`, `cs_italy`, `cs_office`) from
 * `packages/client/public/maps/cs_*_with_real_light.glb`, extracting world-space
 * AABB colliders from its meshes so players and bots collide with the actual geometry.
 */
export function buildImportedGlbMap(
  mapId: MapId,
  scene: THREE.Scene,
  onReady?: () => void
): MapBuildResult {
  const desc = MAP_REGISTRY[mapId];
  const glbPath = IMPORTED_GLB_PATHS[mapId] ?? '/maps/cs_office_with_real_light.glb';

  const blocks: MapBlockCollider[] = [...desc.blocks];
  const colliders: AABBCollider[] = [...desc.colliders];
  const bots: BotEntity[] = [];

  const root = new THREE.Group();
  root.name = `${mapId}_imported_root`;
  root.userData.isMapRoot = true;
  const abortController = new AbortController();
  root.userData.abortController = abortController;
  scene.add(root);

  const assets = AssetManager.getInstance();
  void assets
    .loadRawGLTF(glbPath, 2, abortController.signal)
    .then((gltf) => {
      if (abortController.signal.aborted) return;
      const model = gltf.scene;
      model.updateMatrixWorld(true);

      // Extract AABB colliders from GLB meshes so players/bots don't fall through or walk through walls
      const extractedBlocks: MapBlockCollider[] = [];
      const extractedColliders: AABBCollider[] = [];
      const box = new THREE.Box3();

      model.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        box.setFromObject(obj);
        if (box.isEmpty()) return;
        const sizeX = box.max.x - box.min.x;
        const sizeY = box.max.y - box.min.y;
        const sizeZ = box.max.z - box.min.z;
        // Skip tiny decorative props (< 0.2m) and huge skyboxes (> 200m)
        if (sizeX > 200 || sizeZ > 200) return;
        if (sizeX < 0.2 && sizeY < 0.2 && sizeZ < 0.2) return;

        const aabb: AABBCollider = {
          minX: box.min.x,
          maxX: box.max.x,
          minY: box.min.y,
          maxY: box.max.y,
          minZ: box.min.z,
          maxZ: box.max.z,
        };
        extractedColliders.push(aabb);
        extractedBlocks.push({
          ...aabb,
          material: 'CONCRETE',
        } as MapBlockCollider);
      });

      if (extractedColliders.length > 0) {
        blocks.length = 0;
        blocks.push(...extractedBlocks);
        colliders.length = 0;
        colliders.push(...extractedColliders);
      }

      root.add(model);
      onReady?.();
    })
    .catch((err) => {
      if (!abortController.signal.aborted) {
        console.warn(`[ImportedGlbMapBuilder] Failed to load ${glbPath}:`, err);
        onReady?.();
      }
    });

  return { blocks, colliders, bots };
}
