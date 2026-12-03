import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MAP_REGISTRY } from '@garam/shared';
import { settingsStore } from '../core/SettingsStore.js';
import { OperatorRig } from '../render/OperatorRig.js';
import type { BotEntity, MapBuildResult } from './CsOfficeMap.js';

function createBombsiteMarkerTexture(label: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(234, 152, 56, 0.85)';
  ctx.lineWidth = 10;
  ctx.setLineDash([22, 14]);
  ctx.strokeRect(18, 18, 220, 220);
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(234, 152, 56, 0.90)';
  ctx.font = '900 124px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 132);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds CS2 Active Duty arenas (`de_anubis` & `de_ancient`) from Blender-authored
 * Poly Haven CC0 PBR `.glb` geometry (`/models/maps/de_anubis.glb`, `/models/maps/de_ancient.glb`),
 * backed by synchronous architectural masonry colliders so physics & ballistics are ready on frame 0.
 */
export function buildProceduralActiveDutyMap(
  mapId: 'de_anubis' | 'de_ancient',
  worldScene: THREE.Scene,
  onReady?: () => void
): MapBuildResult {
  const desc = MAP_REGISTRY[mapId];
  const mapRoot = new THREE.Group();
  mapRoot.name = `${mapId}_root`;
  mapRoot.userData.isMapRoot = true;
  worldScene.add(mapRoot);

  const fallbackGroup = new THREE.Group();
  fallbackGroup.name = `${mapId}_sync_masonry`;
  mapRoot.add(fallbackGroup);

  const isAnubis = mapId === 'de_anubis';
  const stoneMat = new THREE.MeshStandardMaterial({
    color: isAnubis ? 0xc8a97e : 0x6f7568,
    roughness: 0.86,
    metalness: 0.04,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x6e5034,
    roughness: 0.78,
    metalness: 0.05,
  });

  for (const b of desc.blocks) {
    const sx = b.maxX - b.minX;
    const sy = b.maxY - b.minY;
    const sz = b.maxZ - b.minZ;
    if (sx <= 0.02 || sy <= 0.02 || sz <= 0.02) continue;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(sx, sy, sz),
      b.material === 'WOOD_THIN' ? woodMat : stoneMat
    );
    mesh.name = b.id;
    mesh.position.set((b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, (b.minZ + b.maxZ) * 0.5);
    mesh.castShadow = sy > 0.6;
    mesh.receiveShadow = true;
    fallbackGroup.add(mesh);
  }

  // Bombsite A & B tactical floor stencils
  for (const [label, site] of [
    ['A', desc.bombsites.A],
    ['B', desc.bombsites.B],
  ] as const) {
    const tex = createBombsiteMarkerTexture(label);
    if (!tex) continue;
    const decal = new THREE.Mesh(
      new THREE.PlaneGeometry(site.radius * 1.4, site.radius * 1.4),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    decal.rotation.x = -Math.PI / 2;
    decal.position.set(site.center.x, site.center.y + 0.03, site.center.z);
    decal.userData.isBombsiteStencil = true;
    decal.userData.ignoreBulletRaycast = true;
    mapRoot.add(decal);
  }

  // Load high-craft Blender + Poly Haven CC0 PBR arena GLB and swap out synchronous proxy meshes
  if (typeof window !== 'undefined') {
    const glbUrl = `/models/maps/${mapId}.glb`;
    const loader = new GLTFLoader();
    loader.load(
      glbUrl,
      (gltf) => {
        if (!mapRoot.parent) return;
        const maxAniso = 8;
        gltf.scene.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          obj.castShadow = true;
          obj.receiveShadow = true;
          if (obj.name.startsWith('colonnade_') || obj.name.includes('water')) {
            obj.userData.ignoreBulletRaycast = true;
          }
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m instanceof THREE.MeshStandardMaterial) {
              m.envMapIntensity = 0.85;
              for (const tex of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap]) {
                if (tex) tex.anisotropy = maxAniso;
              }
            }
          }
        });
        fallbackGroup.visible = false;
        mapRoot.add(gltf.scene);
        onReady?.();
      },
      undefined,
      () => {
        onReady?.();
      }
    );
  }

  // Spawn 9 bots alongside local player (4 friendly + 5 enemy = 5v5 Competitive parity)
  const playerFaction = settingsStore.settings.faction;
  let friendlyCount = 0;
  const bots: BotEntity[] = [];

  for (const cfg of desc.tacticalBots) {
    if (cfg.team === playerFaction) {
      if (friendlyCount >= 4) continue;
      friendlyCount++;
    }
    const startWp = cfg.waypoints[0] ?? desc.spawnPoints.VANGUARD_CT;
    const rig = new OperatorRig(cfg.team, cfg.name);
    rig.root.position.set(startWp.x, startWp.y, startWp.z);
    worldScene.add(rig.root);

    bots.push({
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
      isCrouched: false,
      kills: 0,
      deaths: 0,
      vx: 0,
      vz: 0,
      patrolWaypoints: cfg.waypoints.map((w) => ({ x: w.x, y: w.y, z: w.z })),
      waypointIndex: 0,
      patrolTarget: { x: startWp.x, y: startWp.y, z: startWp.z },
      lastShotTime: 0,
      weaponId: cfg.team === 'Vanguard' ? 'm4a4' : 'garam-47',
    });
  }

  return {
    blocks: desc.blocks,
    colliders: desc.colliders,
    bots,
  };
}
