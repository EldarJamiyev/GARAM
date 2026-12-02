import * as THREE from 'three';
import type { AABBCollider, MapBlockCollider, SurfaceMaterial } from '@garam/shared';

export interface GlbColliderOptions {
  cellSize?: number;
  floorsOnly?: boolean;
  existingBlocks?: readonly MapBlockCollider[];
}

interface TaggedWallCollider extends AABBCollider {
  material: SurfaceMaterial;
}

function classifyGlbSurfaceMaterial(obj: THREE.Mesh): SurfaceMaterial {
  const matNames = Array.isArray(obj.material)
    ? obj.material.map((m) => m?.name || '').join(' ')
    : (obj.material?.name || '');
  const label = `${obj.name || ''} ${matNames}`;
  if (/metal|iron|steel|barrel|vent|duct|locker|grate|pipe|gate|roof|container/i.test(label)) {
    return 'METAL_SHEET';
  }
  if (/door|wood|crate|plank|box|frame|shutter|bench|pallet|desk|table|shelf/i.test(label)) {
    return 'WOOD_THIN';
  }
  return 'CONCRETE';
}

function pointInTriXZ(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number
): [boolean, number, number, number] {
  const denom = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
  if (Math.abs(denom) < 1e-8) return [false, 0, 0, 0];
  const u = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / denom;
  const v = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / denom;
  const w = 1 - u - v;
  const inside = u >= -0.05 && v >= -0.05 && w >= -0.05;
  return [inside, u, v, w];
}

function pushWallSubdivided(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
  depth: number,
  material: SurfaceMaterial,
  out: TaggedWallCollider[]
): void {
  const minX = Math.min(ax, bx, cx);
  const maxX = Math.max(ax, bx, cx);
  const minY = Math.min(ay, by, cy);
  const maxY = Math.max(ay, by, cy);
  const minZ = Math.min(az, bz, cz);
  const maxZ = Math.max(az, bz, cz);

  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const maxDepth = Math.max(spanX, spanZ) > 8 ? 3 : 4;
  if (depth < maxDepth && (spanX > 1.2 || spanZ > 1.2)) {
    const abx = (ax + bx) * 0.5, aby = (ay + by) * 0.5, abz = (az + bz) * 0.5;
    const bcx = (bx + cx) * 0.5, bcy = (by + cy) * 0.5, bcz = (bz + cz) * 0.5;
    const cax = (cx + ax) * 0.5, cay = (cy + ay) * 0.5, caz = (cz + az) * 0.5;
    pushWallSubdivided(ax, ay, az, abx, aby, abz, cax, cay, caz, depth + 1, material, out);
    pushWallSubdivided(abx, aby, abz, bx, by, bz, bcx, bcy, bcz, depth + 1, material, out);
    pushWallSubdivided(cax, cay, caz, bcx, bcy, bcz, cx, cy, cz, depth + 1, material, out);
    pushWallSubdivided(abx, aby, abz, bcx, bcy, bcz, cax, cay, caz, depth + 1, material, out);
    return;
  }

  // Pad thin wall faces slightly so horizontal SAT never misses a razor-thin mesh
  const padX = spanX < 0.12 ? (0.12 - spanX) * 0.5 : 0;
  const padZ = spanZ < 0.12 ? (0.12 - spanZ) * 0.5 : 0;
  const padY = maxY - minY < 0.08 ? 0.04 : 0;
  out.push({
    minX: minX - padX,
    maxX: maxX + padX,
    minY: minY - padY,
    maxY: maxY + padY,
    minZ: minZ - padZ,
    maxZ: maxZ + padZ,
    material,
  });
}

/**
 * Extracts watertight floor slabs (quantized and greedy-merged on an XZ grid)
 * and subdivided wall colliders from a loaded GLB Object3D hierarchy.
 */
export function extractGlbMeshColliders(
  root: THREE.Object3D,
  options: GlbColliderOptions = {}
): { blocks: MapBlockCollider[]; colliders: AABBCollider[] } {
  const cellSize = options.cellSize ?? 1.0;
  const floorsOnly = options.floorsOnly ?? false;
  root.updateMatrixWorld(true);

  const floorCells = new Map<string, { gx: number; gz: number; y: number }>();
  const wallColliders: TaggedWallCollider[] = [];

  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const normal = new THREE.Vector3();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const geom = obj.geometry as THREE.BufferGeometry | undefined;
    if (!geom) return;
    const posAttr = geom.getAttribute('position');
    if (!posAttr) return;

    const index = geom.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3);
    const mw = obj.matrixWorld;
    const matType = classifyGlbSurfaceMaterial(obj);

    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

      va.fromBufferAttribute(posAttr, i0).applyMatrix4(mw);
      vb.fromBufferAttribute(posAttr, i1).applyMatrix4(mw);
      vc.fromBufferAttribute(posAttr, i2).applyMatrix4(mw);

      e1.subVectors(vb, va);
      e2.subVectors(vc, va);
      normal.crossVectors(e1, e2);
      const len = normal.length();
      if (len < 1e-5) continue;

      const absNy = Math.abs(normal.y / len);
      const minX = Math.min(va.x, vb.x, vc.x);
      const maxX = Math.max(va.x, vb.x, vc.x);
      const minY = Math.min(va.y, vb.y, vc.y);
      const maxY = Math.max(va.y, vb.y, vc.y);
      const minZ = Math.min(va.z, vb.z, vc.z);
      const maxZ = Math.max(va.z, vb.z, vc.z);

      // Skip huge outer skybox hulls (> 160m single triangle)
      if (maxX - minX > 160 || maxZ - minZ > 160) continue;

      if (absNy >= 0.55) {
        // Walkable floor or ramp surface: sample onto XZ grid cells
        const gx0 = Math.floor(minX / cellSize);
        const gx1 = Math.floor(maxX / cellSize);
        const gz0 = Math.floor(minZ / cellSize);
        const gz1 = Math.floor(maxZ / cellSize);
        if ((gx1 - gx0 + 1) * (gz1 - gz0 + 1) > 4000) continue;

        for (let gx = gx0; gx <= gx1; gx++) {
          const cx = (gx + 0.5) * cellSize;
          for (let gz = gz0; gz <= gz1; gz++) {
            const cz = (gz + 0.5) * cellSize;
            const [inside, u, v, w] = pointInTriXZ(cx, cz, va.x, va.z, vb.x, vb.z, vc.x, vc.z);
            if (!inside && gx0 !== gx1 && gz0 !== gz1) continue;
            const sampleY = inside
              ? Math.max(minY, Math.min(maxY, u * va.y + v * vb.y + w * vc.y))
              : (minY + maxY) * 0.5;
            const yBucket = Math.round(sampleY * 4) / 4;
            const key = `${gx}:${gz}:${yBucket}`;
            const prev = floorCells.get(key);
            if (!prev || sampleY > prev.y) {
              floorCells.set(key, { gx, gz, y: sampleY });
            }
          }
        }
      } else if (!floorsOnly) {
        if (maxY - minY < 0.08 && maxX - minX < 0.08 && maxZ - minZ < 0.08) continue;
        pushWallSubdivided(va.x, va.y, va.z, vb.x, vb.y, vb.z, vc.x, vc.y, vc.z, 0, matType, wallColliders);
      }
    }
  });

  // Sort & greedy-merge floor cells along X per (gz, quantized y)
  const cellsByRow = new Map<string, number[]>();
  const rowY = new Map<string, number>();
  for (const cell of floorCells.values()) {
    const qy = Math.round(cell.y * 10) / 10;
    const rowKey = `${cell.gz}:${qy}`;
    let arr = cellsByRow.get(rowKey);
    if (!arr) {
      arr = [];
      cellsByRow.set(rowKey, arr);
      rowY.set(rowKey, cell.y);
    }
    arr.push(cell.gx);
  }

  const mergedColliders: AABBCollider[] = [];
  for (const [rowKey, gxs] of cellsByRow.entries()) {
    gxs.sort((a, b) => a - b);
    const gz = Number(rowKey.split(':')[0]);
    const y = rowY.get(rowKey)!;
    const minZ = gz * cellSize;
    const maxZ = (gz + 1) * cellSize;

    let startGx = gxs[0];
    let prevGx = gxs[0];
    for (let i = 1; i <= gxs.length; i++) {
      const curGx = gxs[i];
      if (i === gxs.length || curGx > prevGx + 1) {
        mergedColliders.push({
          minX: startGx * cellSize,
          maxX: (prevGx + 1) * cellSize,
          minY: y - 0.35,
          maxY: y,
          minZ,
          maxZ,
        });
        if (i < gxs.length) {
          startGx = curGx;
          prevGx = curGx;
        }
      } else {
        prevGx = curGx;
      }
    }
  }

  // Optionally deduplicate Mirage floor slabs against existing blocks so we only fill missing floor areas
  let finalFloorColliders = mergedColliders;
  if (floorsOnly && options.existingBlocks && options.existingBlocks.length > 0) {
    finalFloorColliders = mergedColliders.filter((fc) => {
      const cx = (fc.minX + fc.maxX) * 0.5;
      const cz = (fc.minZ + fc.maxZ) * 0.5;
      for (const eb of options.existingBlocks!) {
        if (
          cx >= eb.minX &&
          cx <= eb.maxX &&
          cz >= eb.minZ &&
          cz <= eb.maxZ &&
          Math.abs(eb.maxY - fc.maxY) < 0.65
        ) {
          return false;
        }
      }
      return true;
    });
  }

  const floorBlocks: MapBlockCollider[] = finalFloorColliders.map((c, idx) => ({
    ...c,
    id: `glb_flr_${idx}`,
    material: 'CONCRETE',
  }));
  const wallBlocks: MapBlockCollider[] = wallColliders.map((c, idx) => ({
    minX: c.minX,
    maxX: c.maxX,
    minY: c.minY,
    maxY: c.maxY,
    minZ: c.minZ,
    maxZ: c.maxZ,
    id: `glb_wal_${idx}`,
    material: c.material,
  }));
  const blocks: MapBlockCollider[] = [...floorBlocks, ...wallBlocks];
  const allColliders: AABBCollider[] = [...finalFloorColliders, ...wallColliders];

  return { blocks, colliders: allColliders };
}
