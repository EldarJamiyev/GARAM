import { MapBlockCollider, Vec3 } from '../maps/DeCitadelData.js';
import { hasLineOfSight, SMOKE_CELL_RADIUS } from './RaycastEngine.js';
import { SpatialGrid } from './SpatialGrid.js';

export interface VolumetricSmokeOptions {
  maxCells?: number;
  voxelStep?: number;
  maxHorizontalRadius?: number;
  maxUpHeight?: number;
  maxDownDepth?: number;
}

const NEIGHBOR_OFFSETS: ReadonlyArray<readonly [number, number, number, number]> = [
  // 6 cardinal neighbors (cost 1.0)
  [1, 0, 0, 1.0],
  [-1, 0, 0, 1.0],
  [0, 0, 1, 1.0],
  [0, 0, -1, 1.0],
  [0, 1, 0, 1.08],
  [0, -1, 0, 0.92],
  // 8 horizontal diagonals (cost 1.414)
  [1, 0, 1, 1.414],
  [1, 0, -1, 1.414],
  [-1, 0, 1, 1.414],
  [-1, 0, -1, 1.414],
  [1, 1, 0, 1.48],
  [-1, 1, 0, 1.48],
  [0, 1, 1, 1.48],
  [0, 1, -1, 1.48],
];

function isPointInsideSolid(
  x: number,
  y: number,
  z: number,
  pad: number,
  blocks: readonly MapBlockCollider[],
  spatialGrid?: SpatialGrid
): boolean {
  let blocked = false;
  const checkBlock = (b: MapBlockCollider): void => {
    if (blocked) return;
    if (b.collisionMask !== undefined && (b.collisionMask & 4) === 0) return;
    if (
      x > b.minX - pad &&
      x < b.maxX + pad &&
      y > b.minY - pad &&
      y < b.maxY + pad &&
      z > b.minZ - pad &&
      z < b.maxZ + pad
    ) {
      blocked = true;
    }
  };

  if (spatialGrid && blocks.length > 0) {
    spatialGrid.queryAABB(x - pad, x + pad, z - pad, z + pad, (idx) => {
      const b = blocks[idx];
      if (b) checkBlock(b);
    });
  } else {
    for (let i = 0; i < blocks.length; i++) {
      checkBlock(blocks[i]);
      if (blocked) break;
    }
  }
  return blocked;
}

function findUnblockedSeedOrigin(
  origin: Vec3,
  blocks: readonly MapBlockCollider[],
  spatialGrid?: SpatialGrid
): Vec3 {
  const base = { x: origin.x, y: origin.y + 0.38, z: origin.z };
  if (!isPointInsideSolid(base.x, base.y, base.z, 0.16, blocks, spatialGrid)) {
    return base;
  }
  const probeOffsets: ReadonlyArray<readonly [number, number, number]> = [
    [0, 0.45, 0],
    [0.35, 0.25, 0],
    [-0.35, 0.25, 0],
    [0, 0.25, 0.35],
    [0, 0.25, -0.35],
    [0, 0.85, 0],
  ];
  for (const [ox, oy, oz] of probeOffsets) {
    const px = origin.x + ox;
    const py = origin.y + oy;
    const pz = origin.z + oz;
    if (!isPointInsideSolid(px, py, pz, 0.12, blocks, spatialGrid)) {
      return { x: px, y: py, z: pz };
    }
  }
  return base;
}

/**
 * Counter-Strike 2 Responsive 3D Flood-Fill Voxel Smoke Generator.
 *
 * Expands deterministically from the smoke detonation point using shortest-path
 * 3D flood-fill against world geometry (`blocks` + `spatialGrid`):
 * - Never bleeds through thin walls or closed doors (`hasLineOfSight` + pad clearance).
 * - Conserves volume: when constrained inside a narrow corridor, tunnel, or doorway,
 *   the fixed voxel budget flows further along open passages and up/down stairs.
 * - Applies subtle deterministic micro-jitter and gravity floor-hugging so the cloud
 *   forms an organic billowing silhouette.
 */
export function buildVolumetricSmokeVoxels(
  origin: Vec3,
  blocks: MapBlockCollider[],
  spatialGrid?: SpatialGrid,
  options: VolumetricSmokeOptions = {}
): Vec3[] {
  const maxCells = options.maxCells ?? 52;
  const step = options.voxelStep ?? 0.92;
  const maxHorizR = options.maxHorizontalRadius ?? 4.25;
  const maxUp = options.maxUpHeight ?? 2.75;
  const maxDown = options.maxDownDepth ?? 1.65;

  const seed = findUnblockedSeedOrigin(origin, blocks, spatialGrid);
  const visited = new Set<string>();
  const queue: Array<{ ix: number; iy: number; iz: number; pos: Vec3; cost: number }> = [
    { ix: 0, iy: 0, iz: 0, pos: seed, cost: 0 },
  ];
  visited.add('0,0,0');

  const accepted: Vec3[] = [];

  while (queue.length > 0 && accepted.length < maxCells) {
    // Pop lowest-cost frontier voxel (deterministic breath-first spherical/corridor flow)
    let bestIdx = 0;
    for (let i = 1; i < queue.length; i++) {
      if (queue[i].cost < queue[bestIdx].cost) {
        bestIdx = i;
      }
    }
    const cur = queue[bestIdx];
    queue.splice(bestIdx, 1);

    // Deterministic organic micro-offset within safe clearance
    const h = Math.sin(cur.ix * 12.9898 + cur.iy * 78.233 + cur.iz * 37.719) * 43758.5453;
    const frac = h - Math.floor(h);
    const jx = (frac - 0.5) * 0.14;
    const jz = (((frac * 7.13) % 1) - 0.5) * 0.14;
    const candidateJit: Vec3 = {
      x: cur.pos.x + jx,
      y: cur.pos.y,
      z: cur.pos.z + jz,
    };
    accepted.push(
      !isPointInsideSolid(candidateJit.x, candidateJit.y, candidateJit.z, 0.16, blocks, spatialGrid)
        ? candidateJit
        : cur.pos
    );

    for (let n = 0; n < NEIGHBOR_OFFSETS.length; n++) {
      const [dx, dy, dz, stepCost] = NEIGHBOR_OFFSETS[n];
      const nix = cur.ix + dx;
      const niy = cur.iy + dy;
      const niz = cur.iz + dz;
      const key = `${nix},${niy},${niz}`;
      if (visited.has(key)) continue;

      const wx = seed.x + nix * step;
      const wy = seed.y + niy * (step * 0.86);
      const wz = seed.z + niz * step;

      const relY = wy - origin.y;
      if (relY > maxUp || relY < -maxDown) continue;

      const horizDist = Math.hypot(wx - seed.x, wz - seed.z);
      if (horizDist > maxHorizR) continue;

      // Prevent downward expansion below ground y=0 unless map has negative-Y pit/underpass
      if (origin.y >= -0.05 && wy < 0.28) {
        visited.add(key);
        continue;
      }

      if (isPointInsideSolid(wx, wy, wz, 0.22, blocks, spatialGrid)) {
        visited.add(key);
        continue;
      }

      const nextPos: Vec3 = { x: wx, y: wy, z: wz };
      if (!hasLineOfSight(cur.pos, nextPos, blocks, [], spatialGrid)) {
        continue;
      }

      visited.add(key);
      queue.push({
        ix: nix,
        iy: niy,
        iz: niz,
        pos: nextPos,
        cost: cur.cost + stepCost,
      });
    }
  }

  return accepted;
}

export type SmokeCarveWeaponKind = 'sniper' | 'shotgun' | 'rifle' | 'smg' | 'pistol';

/**
 * Carves caliber-scaled CS2 bullet sightline tunnels through intersected smoke voxels.
 */
export function carveSmokeBulletTunnel(
  origin: Vec3,
  direction: Vec3,
  cells: readonly Vec3[],
  holesUntilSec: Float32Array,
  nowSec: number,
  weaponKind: SmokeCarveWeaponKind = 'rifle',
  maxDist = 65
): number {
  let radiusScale = 0.96;
  let holdSec = 0.36;
  switch (weaponKind) {
    case 'sniper':
      radiusScale = 1.28;
      holdSec = 0.68;
      break;
    case 'shotgun':
      radiusScale = 1.05;
      holdSec = 0.48;
      break;
    case 'rifle':
    case 'smg':
      radiusScale = 0.98;
      holdSec = 0.36;
      break;
    case 'pistol':
      radiusScale = 0.84;
      holdSec = 0.24;
      break;
  }

  const boreRadius = SMOKE_CELL_RADIUS * radiusScale;
  const boreRadiusSq = boreRadius * boreRadius;
  let carved = 0;

  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const ocx = c.x - origin.x;
    const ocy = c.y - origin.y;
    const ocz = c.z - origin.z;
    const proj = ocx * direction.x + ocy * direction.y + ocz * direction.z;
    if (proj < 0 || proj > maxDist) continue;
    const perpSq = ocx * ocx + ocy * ocy + ocz * ocz - proj * proj;
    if (perpSq <= boreRadiusSq) {
      const targetUntil = nowSec + holdSec;
      if (targetUntil > holesUntilSec[i]) {
        holesUntilSec[i] = targetUntil;
      }
      carved++;
    }
  }
  return carved;
}

export interface SmokeHEDispersionResult {
  fullCloudCleared: boolean;
  clearedCellCount: number;
  clearDurationSec: number;
}

/**
 * Evaluates CS2 HE Grenade shockwave dispersion against a volumetric smoke cloud,
 * respecting solid wall shielding between the blast epicenter and individual voxels.
 */
export function disperseSmokeWithHE(
  blastPos: Vec3,
  smokeCenter: Vec3,
  cells: readonly Vec3[],
  holesUntilSec: Float32Array,
  nowSec: number,
  blocks: MapBlockCollider[],
  spatialGrid?: SpatialGrid
): SmokeHEDispersionResult {
  const dx = blastPos.x - smokeCenter.x;
  const dy = blastPos.y - smokeCenter.y;
  const dz = blastPos.z - smokeCenter.z;
  const centerDist = Math.hypot(dx, dy, dz);
  if (centerDist > 6.8) {
    return { fullCloudCleared: false, clearedCellCount: 0, clearDurationSec: 0 };
  }

  let clearedCount = 0;
  const clearDurationSec = 2.5;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const cellDist = Math.hypot(blastPos.x - c.x, blastPos.y - c.y, blastPos.z - c.z);
    if (cellDist > 6.2) continue;
    if (hasLineOfSight(blastPos, c, blocks, [], spatialGrid)) {
      holesUntilSec[i] = Math.max(holesUntilSec[i], nowSec + clearDurationSec);
      clearedCount++;
    }
  }

  const fullCloudCleared =
    centerDist <= 4.6 &&
    clearedCount >= Math.max(1, Math.floor(cells.length * 0.55));

  return {
    fullCloudCleared,
    clearedCellCount: clearedCount,
    clearDurationSec: clearedCount > 0 ? clearDurationSec : 0,
  };
}
