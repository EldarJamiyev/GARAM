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
import type { BotEntity, MapBuildResult } from './CsOfficeMap.js';
import type { DroppedWeaponManager } from '../combat/DroppedWeaponManager.js';

function tuneCs2goMapMaterials(root: THREE.Object3D, maxAniso: number): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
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
          mat.envMapIntensity = Math.min(1.2, mat.envMapIntensity || 0.8);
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

/**
 * Unified async CS2 GLB arena builder for `de_mirage`, `de_vertigo`, `de_cache`,
 * `cs2_dust2`, `cs2_inferno`, and `cs2_nuke` serving directly from `packages/assets/public/models/maps/`.
 */
export function buildCs2goArenaMap(
  mapId: MapId,
  scene: THREE.Scene,
  _droppedWeapons?: DroppedWeaponManager,
  onGlbReady?: (root: THREE.Group, srcSlug: string, culler: MapVisibilityCuller | null) => void
): MapBuildResult {
  const desc = MAP_REGISTRY[mapId];
  const srcSlug = CS2GO_MAP_SLUG[mapId] ?? 'mirage';

  const root = new THREE.Group();
  root.name = `${mapId}_map_root`;
  root.userData.isMapRoot = true;
  scene.add(root);

  const fallbackMarkers = buildFallbackMarkers(mapId, desc.bombsites);
  root.add(fallbackMarkers);

  const assets = AssetManager.getInstance();
  const maxAniso = assets.getMaxAnisotropy();
  const glbUrl = resolveCs2goUrl(`/models/maps/${srcSlug}.glb.gz`);
  assets.reportProgress(15, `LOADING ${desc.displayName} ARENA`);

  void assets
    .loadRawGLTF(glbUrl, 2)
    .then(async (gltf) => {
      if (!root.parent) return;
      const glbRoot = gltf.scene;
      tuneCs2goMapMaterials(glbRoot, maxAniso);
      glbRoot.name = `${mapId}_cs2go_glb`;
      root.add(glbRoot);

      if (srcSlug === 'dust2') {
        try {
          const cableGltf = await assets.loadRawGLTF(resolveCs2goUrl('/models/maps/dust2-cables.glb.gz'), 1);
          if (root.parent && cableGltf?.scene) root.add(cableGltf.scene);
        } catch {}
      }

      let culler: MapVisibilityCuller | null = null;
      try {
        const visRes = await fetch(resolveCs2goUrl(`/models/maps/${srcSlug}-visibility.json`));
        if (visRes.ok) {
          const visJson = (await visRes.json()) as MapVisibilityData;
          culler = MapVisibilityCuller.create(visJson, glbRoot) ?? null;
        }
      } catch {}

      assets.reportProgress(100, `${desc.displayName} READY`);
      onGlbReady?.(root, srcSlug, culler);
    })
    .catch((err) => {
      console.warn(`[CS2GoMapBuilder] ${glbUrl} fallback mode:`, err);
      const fallbackMat = new THREE.MeshStandardMaterial({ color: 0x7a7e84, roughness: 0.85, metalness: 0.08 });
      const blocks = desc.blocks as MapBlockCollider[];
      const step = Math.max(1, Math.floor(blocks.length / 800));
      for (let i = 0; i < blocks.length; i += step) {
        const b = blocks[i];
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ),
          fallbackMat
        );
        m.position.set((b.minX + maxXHalf(b)) * 0.5, (b.minY + b.maxY) * 0.5, (b.minZ + b.maxZ) * 0.5);
        root.add(m);
      }
      assets.reportProgress(100, `${desc.displayName} READY`);
      onGlbReady?.(root, srcSlug, null);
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

  return {
    blocks: desc.blocks as MapBlockCollider[],
    colliders: desc.colliders as AABBCollider[],
    bots,
  };
}

function maxXHalf(b: MapBlockCollider): number {
  return b.maxX;
}
