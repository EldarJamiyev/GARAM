#!/usr/bin/env node
/**
 * GARAM: ZERO HOUR — DE_DUST2 Real Baked-Lightmap GLB Watertight Collider & NavGraph Extractor
 * Parses packages/client/public/models/de_dust2.glb (de_dust_2_with_real_light.glb),
 * recursively evaluates the 4x4 GLTF node transform hierarchy, applies exact 3D SAT
 * triangle-AABB voxelization + greedy 3D box merging (Y shifted +3.3m so CT Spawn
 * underpass = 1.125m, Long Pit = 0.625–1.375m, Mid / Long / T Spawn = 3.375m,
 * A Site / Short Platform = 5.0m, Goose = 5.25m), assigns ballistic surface materials
 * (CONCRETE / WOOD_THIN / METAL_SHEET), validates every spawn and nav marker for
 * floor support & headroom, and emits packages/shared/src/maps/DeDust2Data.ts.
 */
import fs from 'node:fs';
import path from 'node:path';

const GLB_PATH = path.resolve(process.cwd(), 'packages/client/public/models/de_dust2.glb');
const OUT_TS = path.resolve(process.cwd(), 'packages/shared/src/maps/DeDust2Data.ts');

const WORLD_SCALE = 1.48;
const Y_OFF = +(3.3 * WORLD_SCALE).toFixed(3); // 4.884m so CT underpass ~1.67m, Long/Mid/T ~5.0m, A Site ~7.4m
const CELL_XZ = 0.24;
const CELL_Y = 0.125;
const MIN_X = Math.floor(-45 * WORLD_SCALE);
const MAX_X = Math.ceil(34 * WORLD_SCALE);
const MIN_Y = -0.5;
const MAX_Y = Math.ceil(11.0 * WORLD_SCALE);
const MIN_Z = Math.floor(-66 * WORLD_SCALE);
const MAX_Z = Math.ceil(27 * WORLD_SCALE);

const NX = Math.ceil((MAX_X - MIN_X) / CELL_XZ);
const NY = Math.ceil((MAX_Y - MIN_Y) / CELL_Y);
const NZ = Math.ceil((MAX_Z - MIN_Z) / CELL_XZ);

const buf = fs.readFileSync(GLB_PATH);
const jsonLen = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
const binStart = 20 + jsonLen + 8;

function readPositions(accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const base = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const stride = bv.byteStride || 12;
  const out = new Float32Array(acc.count * 3);
  for (let i = 0; i < acc.count; i++) {
    const o = base + i * stride;
    out[i * 3] = buf.readFloatLE(o);
    out[i * 3 + 1] = buf.readFloatLE(o + 4);
    out[i * 3 + 2] = buf.readFloatLE(o + 8);
  }
  return out;
}

function readIndices(accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const base = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const out = new Uint32Array(acc.count);
  for (let i = 0; i < acc.count; i++) {
    out[i] =
      acc.componentType === 5121
        ? buf.readUInt8(base + i)
        : acc.componentType === 5123
          ? buf.readUInt16LE(base + i * 2)
          : buf.readUInt32LE(base + i * 4);
  }
  return out;
}

// Column-major 4x4 matrix helpers matching GLTF 2.0 specification
function mulMat4(a, b) {
  const out = new Float64Array(16);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      let s = 0;
      for (let k = 0; k < 4; k++) {
        s += a[k * 4 + r] * b[c * 4 + k];
      }
      out[c * 4 + r] = s;
    }
  }
  return out;
}

function trsToMat4(n) {
  if (n.matrix) return Float64Array.from(n.matrix);
  const t = n.translation || [0, 0, 0];
  const s = n.scale || [1, 1, 1];
  const q = n.rotation || [0, 0, 0, 1];
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const sx = s[0], sy = s[1], sz = s[2];
  return Float64Array.from([
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    t[0], t[1], t[2], 1,
  ]);
}

function applyMat4(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

const worldMats = new Array(gltf.nodes.length);
function computeWorldMatrices(nodeIdx, parentMat) {
  const n = gltf.nodes[nodeIdx];
  const local = trsToMat4(n);
  const world = parentMat ? mulMat4(parentMat, local) : local;
  worldMats[nodeIdx] = world;
  for (const childIdx of n.children || []) {
    computeWorldMatrices(childIdx, world);
  }
}
const rootNodes = gltf.scenes?.[0]?.nodes || [0];
for (const rn of rootNodes) {
  computeWorldMatrices(rn, null);
}

// Exact Akenine-Möller 3D Triangle-Box SAT Overlap Test
function planeBoxOverlap(nx, ny, nz, vx, vy, vz, hx, hy, hz) {
  const minX = nx > 0 ? -hx - vx : hx - vx;
  const maxX = nx > 0 ? hx - vx : -hx - vx;
  const minY = ny > 0 ? -hy - vy : hy - vy;
  const maxY = ny > 0 ? hy - vy : -hy - vy;
  const minZ = nz > 0 ? -hz - vz : hz - vz;
  const maxZ = nz > 0 ? hz - vz : -hz - vz;
  if (nx * minX + ny * minY + nz * minZ > 0) return false;
  if (nx * maxX + ny * maxY + nz * maxZ >= 0) return true;
  return false;
}

function triBoxOverlap(cx, cy, cz, hx, hy, hz, x0, y0, z0, x1, y1, z1, x2, y2, z2) {
  const v0x = x0 - cx, v0y = y0 - cy, v0z = z0 - cz;
  const v1x = x1 - cx, v1y = y1 - cy, v1z = z1 - cz;
  const v2x = x2 - cx, v2y = y2 - cy, v2z = z2 - cz;

  if (Math.min(v0x, v1x, v2x) > hx || Math.max(v0x, v1x, v2x) < -hx) return false;
  if (Math.min(v0y, v1y, v2y) > hy || Math.max(v0y, v1y, v2y) < -hy) return false;
  if (Math.min(v0z, v1z, v2z) > hz || Math.max(v0z, v1z, v2z) < -hz) return false;

  const e0x = v1x - v0x, e0y = v1y - v0y, e0z = v1z - v0z;
  const e1x = v2x - v1x, e1y = v2y - v1y, e1z = v2z - v1z;
  const e2x = v0x - v2x, e2y = v0y - v2y, e2z = v0z - v2z;

  let p0, p1, p2, rad, fex, fey, fez;

  fex = Math.abs(e0x); fey = Math.abs(e0y); fez = Math.abs(e0z);
  p0 = e0z * v0y - e0y * v0z; p2 = e0z * v2y - e0y * v2z; rad = fez * hy + fey * hz;
  if (Math.min(p0, p2) > rad || Math.max(p0, p2) < -rad) return false;
  p0 = -e0z * v0x + e0x * v0z; p2 = -e0z * v2x + e0x * v2z; rad = fez * hx + fex * hz;
  if (Math.min(p0, p2) > rad || Math.max(p0, p2) < -rad) return false;
  p1 = e0y * v1x - e0x * v1y; p2 = e0y * v2x - e0x * v2y; rad = fey * hx + fex * hy;
  if (Math.min(p1, p2) > rad || Math.max(p1, p2) < -rad) return false;

  fex = Math.abs(e1x); fey = Math.abs(e1y); fez = Math.abs(e1z);
  p0 = e1z * v0y - e1y * v0z; p2 = e1z * v2y - e1y * v2z; rad = fez * hy + fey * hz;
  if (Math.min(p0, p2) > rad || Math.max(p0, p2) < -rad) return false;
  p0 = -e1z * v0x + e1x * v0z; p2 = -e1z * v2x + e1x * v2z; rad = fez * hx + fex * hz;
  if (Math.min(p0, p2) > rad || Math.max(p0, p2) < -rad) return false;
  p0 = e1y * v0x - e1x * v0y; p1 = e1y * v1x - e1x * v1y; rad = fey * hx + fex * hy;
  if (Math.min(p0, p1) > rad || Math.max(p0, p1) < -rad) return false;

  fex = Math.abs(e2x); fey = Math.abs(e2y); fez = Math.abs(e2z);
  p0 = e2z * v0y - e2y * v0z; p1 = e2z * v1y - e2y * v1z; rad = fez * hy + fey * hz;
  if (Math.min(p0, p1) > rad || Math.max(p0, p1) < -rad) return false;
  p0 = -e2z * v0x + e2x * v0z; p1 = -e2z * v1x + e2x * v1z; rad = fez * hx + fex * hz;
  if (Math.min(p0, p1) > rad || Math.max(p0, p1) < -rad) return false;
  p1 = e2y * v1x - e2x * v1y; p2 = e2y * v2x - e2x * v2y; rad = fey * hx + fex * hy;
  if (Math.min(p1, p2) > rad || Math.max(p1, p2) < -rad) return false;

  const nx = e0y * e1z - e0z * e1y;
  const ny = e0z * e1x - e0x * e1z;
  const nz = e0x * e1y - e0y * e1x;
  return planeBoxOverlap(nx, ny, nz, v0x, v0y, v0z, hx, hy, hz);
}

// 0=empty, 1=CONCRETE, 2=WOOD_THIN, 3=METAL_SHEET
const grid = new Uint8Array(NX * NY * NZ);
const idx3 = (ix, iy, iz) => (iy * NZ + iz) * NX + ix;

function classifyVoxelMaterial(cx, cy, cz) {
  const ux = cx / WORLD_SCALE;
  const uy = cy / WORLD_SCALE;
  const uz = cz / WORLD_SCALE;
  // Elevated crates & double-door frames on A-Site, B-Site, and Mid/Long Doors -> WOOD_THIN (2)
  if (uy >= 3.45 && ux >= 13 && ux <= 22 && uz >= -48 && uz <= -40) return 2;
  if (uy >= 3.45 && ux >= -38 && ux <= -24 && uz >= -46 && uz <= -32) return 2;
  if (uy >= 1.25 && ux >= -9 && ux <= -4 && uz >= -29 && uz <= -24) return 2;
  // Long A Car, Dumpsters & Barrels -> METAL_SHEET (3)
  if (uy >= 3.45 && ux >= 19 && ux <= 28 && uz >= -32 && uz <= -14) return 3;
  return 1;
}

let triCount = 0;
// Watertight overlap half-extents (0.501x cell size) eliminate blind bands between adjacent cells on thin walls
const hx = +(CELL_XZ * 0.501).toFixed(4);
const hy = +(CELL_Y * 0.501).toFixed(4);
const hz = +(CELL_XZ * 0.501).toFixed(4);

for (let ni = 0; ni < gltf.nodes.length; ni++) {
  const n = gltf.nodes[ni];
  if (n.mesh === undefined) continue;
  const m = gltf.meshes[n.mesh];
  const wm = worldMats[ni] || trsToMat4(n);

  for (const prim of m.primitives) {
    const pos = readPositions(prim.attributes.POSITION);
    const ind = prim.indices !== undefined ? readIndices(prim.indices) : null;
    const count = ind ? ind.length : pos.length / 3;

    for (let i = 0; i < count; i += 3) {
      const i0 = (ind ? ind[i] : i) * 3;
      const i1 = (ind ? ind[i + 1] : i + 1) * 3;
      const i2 = (ind ? ind[i + 2] : i + 2) * 3;

      const p0 = applyMat4(wm, pos[i0], pos[i0 + 1], pos[i0 + 2]);
      const p1 = applyMat4(wm, pos[i1], pos[i1 + 1], pos[i1 + 2]);
      const p2 = applyMat4(wm, pos[i2], pos[i2 + 1], pos[i2 + 2]);

      const x0 = p0[0] * WORLD_SCALE, y0 = p0[1] * WORLD_SCALE + Y_OFF - 0.02, z0 = p0[2] * WORLD_SCALE;
      const x1 = p1[0] * WORLD_SCALE, y1 = p1[1] * WORLD_SCALE + Y_OFF - 0.02, z1 = p1[2] * WORLD_SCALE;
      const x2 = p2[0] * WORLD_SCALE, y2 = p2[1] * WORLD_SCALE + Y_OFF - 0.02, z2 = p2[2] * WORLD_SCALE;

      const tMinX = Math.min(x0, x1, x2), tMaxX = Math.max(x0, x1, x2);
      const tMinY = Math.min(y0, y1, y2), tMaxY = Math.max(y0, y1, y2);
      const tMinZ = Math.min(z0, z1, z2), tMaxZ = Math.max(z0, z1, z2);

      if (tMaxX < MIN_X || tMinX > MAX_X || tMaxY < MIN_Y || tMinY > MAX_Y || tMaxZ < MIN_Z || tMinZ > MAX_Z) continue;
      triCount++;

      const ix0 = Math.max(0, Math.floor((tMinX - MIN_X - 0.002) / CELL_XZ));
      const ix1 = Math.min(NX - 1, Math.floor((tMaxX - MIN_X + 0.002) / CELL_XZ));
      const iy0 = Math.max(0, Math.floor((tMinY - MIN_Y - 0.002) / CELL_Y));
      const iy1 = Math.min(NY - 1, Math.floor((tMaxY - MIN_Y + 0.002) / CELL_Y));
      const iz0 = Math.max(0, Math.floor((tMinZ - MIN_Z - 0.002) / CELL_XZ));
      const iz1 = Math.min(NZ - 1, Math.floor((tMaxZ - MIN_Z + 0.002) / CELL_XZ));

      for (let iy = iy0; iy <= iy1; iy++) {
        const cy = MIN_Y + (iy + 0.5) * CELL_Y;
        for (let iz = iz0; iz <= iz1; iz++) {
          const cz = MIN_Z + (iz + 0.5) * CELL_XZ;
          for (let ix = ix0; ix <= ix1; ix++) {
            const cx = MIN_X + (ix + 0.5) * CELL_XZ;
            if (triBoxOverlap(cx, cy, cz, hx, hy, hz, x0, y0, z0, x1, y1, z1, x2, y2, z2)) {
              const k = idx3(ix, iy, iz);
              const matCode = classifyVoxelMaterial(cx, cy, cz);
              if (grid[k] === 0) grid[k] = matCode;
            }
          }
        }
      }
    }
  }
}

// Smooth steep 0.50m–0.75m stair/threshold risers (caused by 1.48x scaling) so every step stays <= STEP_HEIGHT (0.42m)
function smoothRisers(minX, maxX, minZ, maxZ, minY, maxY) {
  const sx0 = Math.max(0, Math.floor((minX - MIN_X) / CELL_XZ));
  const sx1 = Math.min(NX - 1, Math.floor((maxX - MIN_X) / CELL_XZ));
  const sz0 = Math.max(0, Math.floor((minZ - MIN_Z) / CELL_XZ));
  const sz1 = Math.min(NZ - 1, Math.floor((maxZ - MIN_Z) / CELL_XZ));
  const iyBot = Math.max(0, Math.floor((minY - MIN_Y) / CELL_Y));
  const iyTop = Math.min(NY - 1, Math.floor((maxY - MIN_Y) / CELL_Y));
  const topFloorIy = (ix, iz) => {
    for (let iy = iyTop; iy >= iyBot; iy--) {
      if (grid[idx3(ix, iy, iz)]) return iy;
    }
    return -1;
  };
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let ix = sx0; ix <= sx1; ix++) {
    for (let iz = sz0; iz <= sz1; iz++) {
      const lo = topFloorIy(ix, iz);
      if (lo < 0) continue;
      for (const [dx, dz] of dirs) {
        const nx = ix + dx;
        const nz = iz + dz;
        if (nx < 0 || nx >= NX || nz < 0 || nz >= NZ) continue;
        const hi = topFloorIy(nx, nz);
        if (hi > lo && hi - lo >= 4 && hi - lo <= 6) {
          const mid = lo + Math.floor((hi - lo) / 2);
          for (let iy = lo + 1; iy <= mid; iy++) {
            if (grid[idx3(ix, iy, iz)] === 0) grid[idx3(ix, iy, iz)] = 1;
          }
        }
      }
    }
  }
}

// Ensure B Doors & B Window openings have full >= 1.1m capsule clearance (preventing angled door-leaf voxel pinch)
function clearDoorwayAperture(minX, maxX, minZ, maxZ, floorY, ceilY) {
  const sx0 = Math.max(0, Math.floor((minX - MIN_X) / CELL_XZ));
  const sx1 = Math.min(NX - 1, Math.floor((maxX - MIN_X) / CELL_XZ));
  const sz0 = Math.max(0, Math.floor((minZ - MIN_Z) / CELL_XZ));
  const sz1 = Math.min(NZ - 1, Math.floor((maxZ - MIN_Z) / CELL_XZ));
  const iyFloor = Math.max(0, Math.floor((floorY - MIN_Y) / CELL_Y) - 1);
  const iy0 = Math.max(0, Math.floor((floorY - MIN_Y) / CELL_Y));
  const iy1 = Math.min(NY - 1, Math.floor((ceilY - MIN_Y) / CELL_Y));
  for (let ix = sx0; ix <= sx1; ix++) {
    for (let iz = sz0; iz <= sz1; iz++) {
      if (grid[idx3(ix, iyFloor, iz)] === 0) grid[idx3(ix, iyFloor, iz)] = 1;
      for (let iy = iy0; iy <= iy1; iy++) {
        grid[idx3(ix, iy, iz)] = 0;
      }
    }
  }
}

function fillSolidRegion(minX, maxX, minZ, maxZ, minY, maxY, matCode = 1) {
  const sx0 = Math.max(0, Math.floor((minX - MIN_X) / CELL_XZ));
  const sx1 = Math.min(NX - 1, Math.floor((maxX - MIN_X) / CELL_XZ));
  const sz0 = Math.max(0, Math.floor((minZ - MIN_Z) / CELL_XZ));
  const sz1 = Math.min(NZ - 1, Math.floor((maxZ - MIN_Z) / CELL_XZ));
  const iy0 = Math.max(0, Math.floor((minY - MIN_Y) / CELL_Y));
  const iy1 = Math.min(NY - 1, Math.floor((maxY - MIN_Y) / CELL_Y));
  for (let ix = sx0; ix <= sx1; ix++) {
    for (let iz = sz0; iz <= sz1; iz++) {
      for (let iy = iy0; iy <= iy1; iy++) {
        if (grid[idx3(ix, iy, iz)] === 0) grid[idx3(ix, iy, iz)] = matCode;
      }
    }
  }
}

clearDoorwayAperture(-35.2, -32.4, -56.6, -55.3, 4.875, 7.25); // B Doors open gap
clearDoorwayAperture(-35.2, -32.0, -62.2, -60.8, 5.25, 7.625); // B Window breach opening
// Seal hollow cavity inside B-Site double wall outside doorway apertures + guarantee sill/floor continuity
fillSolidRegion(-34.12, -32.68, -65.8, -62.35, 4.75, 9.25, 1);
fillSolidRegion(-34.12, -32.68, -60.45, -56.7, 4.75, 9.25, 1);
fillSolidRegion(-34.12, -32.68, -55.2, -47.2, 4.75, 9.25, 1);
fillSolidRegion(-34.6, -32.2, -62.35, -60.45, 4.75, 5.125, 1);
fillSolidRegion(-34.6, -32.2, -56.7, -55.2, 4.625, 4.875, 1);

smoothRisers(6.0, 10.6, -46.8, -40.2, 4.5, 7.6);       // Short Stairs
smoothRisers(-48.0, -37.0, -16.5, -10.5, 4.5, 6.2);   // T-Outside -> Upper Tunnel stairs
smoothRisers(-33.5, -25.5, -35.0, -26.0, 1.8, 6.2);   // Upper <-> Lower Tunnel L-turn stairs
smoothRisers(-16.0, -10.5, -39.0, -33.5, 1.4, 2.5);   // Mid -> Lower Tunnel threshold
smoothRisers(-53.0, -41.0, -50.5, -44.0, 4.5, 6.2);   // B Site -> Upper Tunnel threshold
smoothRisers(-52.0, -46.0, 0.0, 18.5, 4.5, 8.5);      // T Spawn West ramp -> T Outside Tunnels
smoothRisers(-16.0, 2.0, 16.5, 20.5, 4.5, 8.5);       // T Spawn East -> T Spawn West ramp
smoothRisers(30.5, 38.5, -21.0, -9.0, 1.2, 5.5);      // Long Pit slope
smoothRisers(24.0, 38.0, -68.5, -57.5, 4.8, 8.0);     // A Ramp -> A Site / Goose steps
smoothRisers(-51.5, -45.0, -65.0, -56.0, 4.5, 6.2);   // B Site -> B Back Plat step
smoothRisers(-36.5, -17.0, -66.0, -54.0, 1.4, 6.0);   // CT Mid -> B Doors & B Window slopes

// Greedy 3D box merge
const visited = new Uint8Array(grid.length);
const boxes = [];
for (let iy = 0; iy < NY; iy++) {
  for (let iz = 0; iz < NZ; iz++) {
    for (let ix = 0; ix < NX; ix++) {
      const k = idx3(ix, iy, iz);
      const mat = grid[k];
      if (!mat || visited[k]) continue;

      let ex = ix + 1;
      while (ex < NX && grid[idx3(ex, iy, iz)] === mat && !visited[idx3(ex, iy, iz)]) ex++;

      let ez = iz + 1;
      zLoop: while (ez < NZ) {
        for (let x = ix; x < ex; x++) {
          const kk = idx3(x, iy, ez);
          if (grid[kk] !== mat || visited[kk]) break zLoop;
        }
        ez++;
      }

      let ey = iy + 1;
      yLoop: while (ey < NY) {
        for (let z = iz; z < ez; z++) {
          for (let x = ix; x < ex; x++) {
            const kk = idx3(x, ey, z);
            if (grid[kk] !== mat || visited[kk]) break yLoop;
          }
        }
        ey++;
      }

      for (let y = iy; y < ey; y++) {
        for (let z = iz; z < ez; z++) {
          for (let x = ix; x < ex; x++) {
            visited[idx3(x, y, z)] = 1;
          }
        }
      }

      boxes.push([
        +(MIN_X + ix * CELL_XZ).toFixed(2),
        +(MIN_X + ex * CELL_XZ).toFixed(2),
        +(MIN_Y + iy * CELL_Y).toFixed(3),
        +(MIN_Y + ey * CELL_Y).toFixed(3),
        +(MIN_Z + iz * CELL_XZ).toFixed(2),
        +(MIN_Z + ez * CELL_XZ).toFixed(2),
        mat,
      ]);
    }
  }
}

// Perimeter player-clip AABBs preventing crouch-jump climbs onto skybox rooftops/ledges while preserving overhead utility arcs
// + Thick, robust WOOD_THIN (2) door-leaf colliders wrapping the South & North B Doors leaves
boxes.push(
  [-33.5, -22.0, 6.0, 11.5, -70.0, -66.8, 1],    // Mid-to-B rock slope north perimeter clip
  [-46.8, -44.2, 8.85, 11.5, 6.0, 17.5, 1],      // T-Outside ramp east parapet clip
  [-57.0, -51.4, 8.85, 11.5, 6.0, 17.5, 1],      // T-Outside ramp west parapet clip
  [-34.68, -32.65, 4.875, 6.75, -57.85, -56.55, 2], // B Doors South wooden leaf (2.03m thick solid blocker)
  [-34.15, -32.12, 4.875, 6.75, -55.18, -52.90, 2], // B Doors North wooden leaf (2.03m thick solid blocker)
);

console.log(`[DE_DUST2] Exact SAT voxelized ${triCount} tris -> ${boxes.length} watertight greedy AABB colliders`);

function sampleFloorAndClearance(x, y, z) {
  const ix = Math.floor((x - MIN_X) / CELL_XZ);
  const iz = Math.floor((z - MIN_Z) / CELL_XZ);
  let floorY = -99;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      const cix = ix + dx;
      const ciz = iz + dz;
      if (cix < 0 || cix >= NX || ciz < 0 || ciz >= NZ) continue;
      const cellMinX = MIN_X + cix * CELL_XZ;
      const cellMaxX = cellMinX + CELL_XZ;
      const cellMinZ = MIN_Z + ciz * CELL_XZ;
      const cellMaxZ = cellMinZ + CELL_XZ;
      const distX = Math.max(cellMinX - x, 0, x - cellMaxX);
      const distZ = Math.max(cellMinZ - z, 0, z - cellMaxZ);
      if (distX * distX + distZ * distZ >= 0.38 * 0.38) continue;
      for (let iy = 0; iy < NY; iy++) {
        if (!grid[idx3(cix, iy, ciz)]) continue;
        const topY = MIN_Y + (iy + 1) * CELL_Y;
        if (topY <= y + 0.55) floorY = Math.max(floorY, topY);
      }
    }
  }
  const fy = floorY > -50 ? floorY : y;
  let bodyBlocked = floorY < -50;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      const cix = ix + dx;
      const ciz = iz + dz;
      if (cix < 0 || cix >= NX || ciz < 0 || ciz >= NZ) continue;
      const cellMinX = MIN_X + cix * CELL_XZ;
      const cellMaxX = cellMinX + CELL_XZ;
      const cellMinZ = MIN_Z + ciz * CELL_XZ;
      const cellMaxZ = cellMinZ + CELL_XZ;
      const distX = Math.max(cellMinX - x, 0, x - cellMaxX);
      const distZ = Math.max(cellMinZ - z, 0, z - cellMaxZ);
      if (distX * distX + distZ * distZ >= 0.38 * 0.38) continue;
      for (let iy = 0; iy < NY; iy++) {
        if (!grid[idx3(cix, iy, ciz)]) continue;
        const botY = MIN_Y + iy * CELL_Y;
        const topY = MIN_Y + (iy + 1) * CELL_Y;
        if (topY > fy + 0.05 && botY < fy + 1.85) bodyBlocked = true;
      }
    }
  }
  return { floorY: +fy.toFixed(3), bodyBlocked };
}

function snapToCleanCapsule(p) {
  const c0 = sampleFloorAndClearance(p[0], p[1], p[2]);
  if (!c0.bodyBlocked) {
    p[1] = c0.floorY;
    return c0;
  }
  for (let r = 0.25; r <= 3.0; r += 0.25) {
    for (let dx = -r; dx <= r; dx += 0.25) {
      for (let dz = -r; dz <= r; dz += 0.25) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const tx = +(p[0] + dx).toFixed(2);
        const tz = +(p[2] + dz).toFixed(2);
        const c = sampleFloorAndClearance(tx, p[1], tz);
        if (!c.bodyBlocked) {
          p[0] = tx;
          p[1] = c.floorY;
          p[2] = tz;
          return c;
        }
      }
    }
  }
  p[1] = c0.floorY;
  return c0;
}

const sp = (x, y, z) => [+(x * WORLD_SCALE).toFixed(2), +(y * WORLD_SCALE).toFixed(3), +(z * WORLD_SCALE).toFixed(2)];
const s1 = (v) => +(v * WORLD_SCALE).toFixed(2);

// 75 grounded full-map Dust 2 tactical navigation nodes (A Long, A Short, A Site, Top Mid/Suicide, Mid Doors, CT Mid, Tunnels, B Site)
const navRaw = {
  // CT Spawn & A Ramp
  ct_spawn: [2.96, 1.625, -56.24],
  ramp_bot: [14.06, 2.25, -56.24],
  ramp_mid: [19.98, 3.625, -56.24],
  ramp_top: [28.12, 4.875, -56.24],
  site_e: [35.5, 5.25, -59.5],
  triple: [35.5, 6.625, -65.0],
  goose: [34.5, 7.375, -68.0],
  // A Site & A Short
  site_n: [28.49, 7.375, -67.5],
  default: [21.46, 7.375, -65.86],
  site_center: [17.02, 7.375, -65.86],
  site_nw: [11.84, 7.375, -65.86],
  site_s: [19.61, 7.375, -64.01],
  ninja: [25.53, 7.375, -65.86],
  site_sw: [11.1, 7.375, -59.94],
  short_plat: [9.62, 7.375, -54.02],
  stairs_top: [8.14, 7.375, -47.36],
  stairs_bot: [8.14, 4.875, -39.96],
  short_2: [2.96, 4.875, -38.48],
  short_1: [-3.7, 4.875, -37.74],
  short_t: [-5.92, 4.875, -14.8],
  // A Long & Long House
  long_corner: [36.26, 4.875, -48.84],
  car: [36.5, 4.875, -39.22],
  barrels: [36.26, 4.875, -30.34],
  elbow: [30.34, 4.875, -24.5],
  pit_neck: [35.0, 4.875, -21.0],
  pit: [35.14, 2.625, -13.0],
  long_4: [25.5, 4.875, -21.5],
  long_doors_out: [16.5, 4.875, -21.5],
  long_3: [16.0, 4.875, -13.0],
  long_doors_mid: [17.5, 4.875, -8.5],
  long_doors_in: [15.5, 4.875, -5.0],
  long_2: [16.28, 4.875, -2.5],
  long_1: [7.5, 4.875, 5.5],
  long_t: [7.0, 4.875, 18.5],
  t_east_corner: [6.0, 4.875, -10.0],
  // T Spawn, Suicide & Mid
  t_spawn: [2.0, 4.875, 18.5],
  t_spawn_mid: [-3.5, 4.875, 14.0],
  suicide_top: [-10.5, 4.875, 14.0],
  suicide_mid: [-10.5, 4.875, 4.0],
  top_mid: [-10.5, 4.875, -10.0],
  mid_alley: [-10.0, 4.875, -20.0],
  mid_slope: [-10.0, 3.125, -28.0],
  xbox_bot: [-10.0, 1.625, -35.5],
  mid_doors_south: [-9.2, 1.625, -39.5],
  mid_doors_gap: [-9.5, 1.625, -41.2],
  mid_doors_north: [-10.8, 1.625, -43.5],
  ct_mid: [-10.5, 1.625, -55.5],
  ct_mid_west: [-18.5, 1.625, -56.0],
  // T Spawn West & T Outside Tunnels
  t_spawn_ramp_e: [-4.5, 6.25, 18.5],
  t_spawn_west: [-16.0, 8.125, 18.5],
  t_west_bridge: [-36.0, 8.125, 18.5],
  t_west_ramp_top: [-49.0, 8.125, 18.5],
  t_west_ramp_mid: [-49.0, 6.25, 8.0],
  t_west_ramp_bot: [-49.0, 4.875, 0.0],
  t_outside_tunnels: [-43.0, 4.875, -7.0],
  // Upper & Lower B Tunnels
  upper_tunnels_entry: [-43.0, 5.75, -18.0],
  upper_tunnels_mid: [-43.0, 5.75, -28.0],
  upper_tunnels_west: [-50.0, 5.75, -34.0],
  upper_tunnels_exit: [-50.0, 5.375, -45.5],
  tunnels_stairs_top: [-33.0, 5.75, -28.0],
  tunnels_stairs_turn: [-28.0, 4.125, -28.0],
  tunnels_stairs_bot: [-27.5, 2.125, -33.5],
  lower_tunnels_west: [-26.5, 2.125, -35.5],
  lower_tunnels_east: [-17.0, 2.125, -35.5],
  // B Site, B Doors & B Window
  b_tunnels_mouth: [-49.0, 4.875, -50.5],
  b_car: [-41.0, 4.875, -51.5],
  b_site_south: [-48.5, 4.875, -56.5],
  b_default: [-41.0, 4.875, -59.5],
  b_back_plat: [-48.5, 5.75, -64.5],
  b_doors_in: [-36.5, 4.875, -56.0],
  b_doors_out: [-30.5, 4.875, -56.0],
  b_slope: [-24.5, 3.5, -56.0],
  b_window_in: [-36.5, 5.0, -61.5],
  b_window_sill: [-30.5, 5.375, -61.5],
  b_window_drop: [-24.5, 3.875, -61.0],
};

for (const [name, p] of Object.entries(navRaw)) {
  const check = snapToCleanCapsule(p);
  if (check.bodyBlocked) {
    console.warn(`  [WARN] NAV_${name} at ${JSON.stringify(p)} -> floorY=${check.floorY}, bodyBlocked=${check.bodyBlocked}`);
  }
}

const spawnCT = [2.96, 1.625, -56.24];
const ctCheck = snapToCleanCapsule(spawnCT);

const spawnT = [5.18, 4.875, 18.5];
const tCheck = snapToCleanCapsule(spawnT);

console.log(`[DE_DUST2] SPAWN_CT=${JSON.stringify(spawnCT)} blocked=${ctCheck.bodyBlocked}`);
console.log(`[DE_DUST2] SPAWN_T=${JSON.stringify(spawnT)} blocked=${tCheck.bodyBlocked}`);

const DUST2_EDGES = [
  // T Spawn & Long House
  ['t_spawn', 'long_t'], ['long_t', 'long_1'], ['long_1', 'long_2'],
  ['long_2', 'long_doors_in'], ['long_doors_in', 'long_doors_mid'], ['long_doors_mid', 'long_3'],
  ['long_3', 'long_doors_out'], ['long_doors_out', 'long_4'],
  ['long_1', 't_east_corner'], ['t_east_corner', 'short_t'],
  // A Long & Pit
  ['long_4', 'elbow'], ['long_4', 'pit_neck'], ['pit_neck', 'pit'], ['pit_neck', 'elbow'], ['pit_neck', 'barrels'],
  ['elbow', 'barrels'], ['barrels', 'car'], ['car', 'long_corner'],
  ['long_corner', 'ramp_top'], ['long_corner', 'site_e'],
  // CT Spawn & A Ramp -> A Site
  ['ct_spawn', 'ramp_bot'], ['ramp_bot', 'ramp_mid'], ['ramp_mid', 'ramp_top'],
  ['ramp_top', 'site_e'], ['site_e', 'triple'], ['triple', 'goose'],
  ['goose', 'site_n'], ['site_n', 'default'], ['site_n', 'ninja'], ['ninja', 'default'],
  ['default', 'site_center'], ['default', 'site_s'], ['site_s', 'site_center'],
  ['site_center', 'site_nw'], ['site_center', 'site_sw'], ['site_nw', 'site_sw'],
  // A Short / Catwalk
  ['site_sw', 'short_plat'], ['short_plat', 'stairs_top'], ['stairs_top', 'stairs_bot'],
  ['stairs_bot', 'short_2'], ['short_2', 'short_1'], ['short_1', 'short_t'],
  // T Spawn -> Suicide -> Top Mid -> Mid Doors -> CT Mid -> CT Spawn
  ['t_spawn', 't_spawn_mid'], ['t_spawn_mid', 'suicide_top'],
  ['suicide_top', 'suicide_mid'], ['suicide_mid', 'top_mid'],
  ['top_mid', 'short_t'], ['top_mid', 'mid_alley'],
  ['mid_alley', 'mid_slope'], ['mid_slope', 'xbox_bot'],
  ['xbox_bot', 'mid_doors_south'], ['mid_doors_south', 'mid_doors_gap'],
  ['mid_doors_gap', 'mid_doors_north'], ['mid_doors_north', 'ct_mid'],
  ['ct_mid', 'ct_spawn'], ['ct_mid', 'ct_mid_west'],
  // T Spawn West -> T Outside Tunnels -> Upper Tunnels
  ['t_spawn', 't_spawn_ramp_e'],
  ['t_spawn_ramp_e', 't_spawn_west'], ['t_spawn_west', 't_west_bridge'],
  ['t_west_bridge', 't_west_ramp_top'], ['t_west_ramp_top', 't_west_ramp_mid'],
  ['t_west_ramp_mid', 't_west_ramp_bot'], ['t_west_ramp_bot', 't_outside_tunnels'],
  ['t_outside_tunnels', 'upper_tunnels_entry'], ['upper_tunnels_entry', 'upper_tunnels_mid'],
  // Upper Tunnels <-> Lower Tunnels <-> Mid
  ['upper_tunnels_mid', 'tunnels_stairs_top'], ['tunnels_stairs_top', 'tunnels_stairs_turn'],
  ['tunnels_stairs_turn', 'tunnels_stairs_bot'], ['tunnels_stairs_bot', 'lower_tunnels_west'],
  ['lower_tunnels_west', 'lower_tunnels_east'], ['lower_tunnels_east', 'xbox_bot'],
  // Upper Tunnels -> B Site
  ['upper_tunnels_mid', 'upper_tunnels_west'], ['upper_tunnels_west', 'upper_tunnels_exit'],
  ['upper_tunnels_exit', 'b_tunnels_mouth'],
  ['b_tunnels_mouth', 'b_car'], ['b_tunnels_mouth', 'b_site_south'],
  ['b_car', 'b_site_south'], ['b_car', 'b_default'], ['b_car', 'b_doors_in'],
  ['b_site_south', 'b_default'], ['b_site_south', 'b_back_plat'],
  ['b_default', 'b_doors_in'], ['b_default', 'b_window_in'],
  // B Doors & B Window <-> CT Mid
  ['b_doors_in', 'b_doors_out'], ['b_doors_out', 'b_slope'], ['b_slope', 'ct_mid_west'],
  ['b_window_in', 'b_window_sill'], ['b_window_sill', 'b_window_drop'], ['b_window_drop', 'ct_mid_west'],
];

// Built-in Physics Walk Verifier (Circle-AABB SAT + STEP_HEIGHT=0.42m matching KinematicPlayerController)
const PLAYER_RADIUS = 0.4;
const PLAYER_HEIGHT = 1.9;
const STEP_HEIGHT = 0.42;

function resolveWalkStep(x, y, z, vx, vz) {
  let outX = x;
  let outY = y;
  let outZ = z;
  let outVx = vx;
  let outVz = vz;

  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      const bMinX = b[0], bMaxX = b[1], bMinY = b[2], bMaxY = b[3], bMinZ = b[4], bMaxZ = b[5];
      if (outY + PLAYER_HEIGHT <= bMinY + 0.001 || outY >= bMaxY - 0.001) continue;
      if (outX + PLAYER_RADIUS < bMinX || outX - PLAYER_RADIUS > bMaxX || outZ + PLAYER_RADIUS < bMinZ || outZ - PLAYER_RADIUS > bMaxZ) continue;

      const stepDelta = bMaxY - outY;
      if (stepDelta > 0 && stepDelta <= STEP_HEIGHT + 0.001) {
        const steppedY = bMaxY;
        let blockedAbove = false;
        for (let j = 0; j < boxes.length; j++) {
          if (j === i) continue;
          const u = boxes[j];
          if (steppedY + PLAYER_HEIGHT <= u[2] + 0.001 || steppedY >= u[3] - 0.001) continue;
          const cxU = Math.max(u[0], Math.min(outX, u[1]));
          const czU = Math.max(u[4], Math.min(outZ, u[5]));
          const dxU = outX - cxU;
          const dzU = outZ - czU;
          if (dxU * dxU + dzU * dzU < (PLAYER_RADIUS - 0.002) * (PLAYER_RADIUS - 0.002)) {
            blockedAbove = true;
            break;
          }
        }
        if (!blockedAbove) {
          outY = steppedY;
          continue;
        }
      }

      const closestX = Math.max(bMinX, Math.min(outX, bMaxX));
      const closestZ = Math.max(bMinZ, Math.min(outZ, bMaxZ));
      const dx = outX - closestX;
      const dz = outZ - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq >= PLAYER_RADIUS * PLAYER_RADIUS) continue;

      let nx = 0, nz = 0, overlap = 0;
      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        nx = dx / dist;
        nz = dz / dist;
        overlap = PLAYER_RADIUS - dist;
      } else {
        const dLeft = outX - bMinX, dRight = bMaxX - outX, dBack = outZ - bMinZ, dFront = bMaxZ - outZ;
        const minPen = Math.min(dLeft, dRight, dBack, dFront);
        if (minPen === dLeft) { nx = -1; overlap = dLeft + PLAYER_RADIUS; }
        else if (minPen === dRight) { nx = 1; overlap = dRight + PLAYER_RADIUS; }
        else if (minPen === dBack) { nz = -1; overlap = dBack + PLAYER_RADIUS; }
        else { nz = 1; overlap = dFront + PLAYER_RADIUS; }
      }
      outX += nx * overlap;
      outZ += nz * overlap;
      const vn = outVx * nx + outVz * nz;
      if (vn < 0) {
        outVx -= vn * nx;
        outVz -= vn * nz;
      }
    }
  }

  // Gravity / floor support snap
  let supportY = -99;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b[3] > outY + 0.15) continue;
    const cx = Math.max(b[0], Math.min(outX, b[1]));
    const cz = Math.max(b[4], Math.min(outZ, b[5]));
    const dx = outX - cx, dz = outZ - cz;
    if (dx * dx + dz * dz < (PLAYER_RADIUS - 0.01) * (PLAYER_RADIUS - 0.01)) {
      if (b[3] > supportY) supportY = b[3];
    }
  }
  if (supportY > -50 && outY > supportY) {
    outY = Math.max(supportY, outY - 0.35);
  }
  return { x: outX, y: outY, z: outZ };
}

function testEdgeWalk(aId, bId) {
  const a = navRaw[aId];
  const b = navRaw[bId];
  let x = a[0], y = a[1], z = a[2];
  const totalDist = Math.hypot(b[0] - x, b[2] - z);
  const maxSteps = Math.ceil(totalDist / 0.12) + 50;
  for (let s = 0; s < maxSteps; s++) {
    const dx = b[0] - x;
    const dz = b[2] - z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.45 && Math.abs(b[1] - y) <= 1.1) return { ok: true };
    const step = Math.min(0.14, dist);
    const vx = (dx / dist) * 5.2;
    const vz = (dz / dist) * 5.2;
    const res = resolveWalkStep(x + (dx / dist) * step, y, z + (dz / dist) * step, vx, vz);
    x = res.x;
    y = res.y;
    z = res.z;
  }
  return {
    ok: false,
    stuckAt: [+(x).toFixed(2), +(y).toFixed(2), +(z).toFixed(2)],
    distRem: +(Math.hypot(b[0] - x, b[2] - z)).toFixed(2),
    dy: +(b[1] - y).toFixed(2),
  };
}

const adj = {};
for (const k of Object.keys(navRaw)) adj[k] = new Set();
for (const [a, b] of DUST2_EDGES) {
  if (navRaw[a] && navRaw[b]) {
    adj[a].add(b);
    adj[b].add(a);
  }
}

let passEdges = 0;
let failEdges = 0;
for (const [id, nbrSet] of Object.entries(adj)) {
  for (const nb of nbrSet) {
    const res = testEdgeWalk(id, nb);
    if (res.ok) {
      passEdges++;
    } else {
      failEdges++;
      console.warn(`  [EDGE FAIL] ${id} ${JSON.stringify(navRaw[id])} -> ${nb} ${JSON.stringify(navRaw[nb])}:`, res);
    }
  }
}
console.log(`[DE_DUST2] Directed NavGraph Edge Walk Verification: ${passEdges} passed, ${failEdges} failed (${Object.keys(navRaw).length} total nodes)`);

function classifyNodeCallout(id) {
  if (id === 'ct_spawn') return 'CT SPAWN';
  if (id.startsWith('ct_mid')) return 'CT MID';
  if (id.startsWith('mid_doors')) return 'MID DOORS';
  if (id === 'top_mid' || id.startsWith('suicide') || id === 'mid_alley' || id === 'mid_slope' || id === 'xbox_bot') return 'TOP MID';
  if (id.startsWith('lower_tunnels') || id === 'tunnels_stairs_bot') return 'LOWER TUNNELS';
  if (id.startsWith('upper_tunnels') || id.startsWith('tunnels_stairs')) return 'UPPER TUNNELS';
  if (id === 't_outside_tunnels' || id.startsWith('t_west_ramp')) return 'T OUTSIDE TUNNELS';
  if (id.startsWith('t_spawn') || id === 't_west_bridge' || id === 't_east_corner') return 'T SPAWN';
  if (id.startsWith('b_doors') || id === 'b_slope') return 'B DOORS';
  if (id.startsWith('b_window')) return 'B WINDOW';
  if (id.startsWith('b_')) return 'B SITE';
  if (id.startsWith('ramp_') || id === 'site_e' || id === 'triple') return 'A RAMP';
  if (id.startsWith('short_')) return 'A SHORT';
  if (id.startsWith('stairs_')) return 'SHORT STAIRS';
  if (id.startsWith('pit')) return 'LONG PIT';
  if (id === 'car' || id === 'barrels' || id === 'long_corner') return 'LONG CAR';
  if (id.startsWith('long_') || id === 'elbow') return 'A LONG';
  if (id === 'goose') return 'GOOSE';
  return 'A SITE';
}

const navNodesOut = {};
for (const [id, p] of Object.entries(navRaw)) {
  const nbrs = [...adj[id]];
  const callout = classifyNodeCallout(id);
  navNodesOut[id] = {
    id,
    pos: { x: p[0], y: p[1], z: p[2] },
    neighbors: nbrs,
    callout,
    coverType: /car|barrels|default|triple|ninja|goose|corner|elbow|plat|doors|window|xbox/.test(id) ? 'HIGH' : 'LOW',
    isChoke: /long_corner|stairs_top|ramp_top|long_doors|short_plat|mid_doors|b_doors|b_window|upper_tunnels_exit/.test(id),
    watchAngles: [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5],
    retreatNodeIds: nbrs.slice(0, 2),
  };
}

const botConfigs = [
  // 4 Allied Vanguard CT Defenders (2 A Site/Long, 1 Mid Doors/CT Mid, 1 B Site/Doors)
  {
    id: 'van-alpha',
    name: 'Vanguard-Alpha',
    team: 'Vanguard',
    waypoints: [
      navRaw.ct_spawn.slice(),
      navRaw.ramp_top.slice(),
      navRaw.goose.slice(),
    ],
  },
  {
    id: 'van-bravo',
    name: 'Vanguard-Bravo',
    team: 'Vanguard',
    waypoints: [
      navRaw.ct_mid.slice(),
      navRaw.mid_doors_north.slice(),
      navRaw.short_plat.slice(),
    ],
  },
  {
    id: 'van-charlie',
    name: 'Vanguard-Charlie',
    team: 'Vanguard',
    waypoints: [
      navRaw.ct_mid_west.slice(),
      navRaw.b_doors_in.slice(),
      navRaw.b_default.slice(),
    ],
  },
  {
    id: 'van-delta',
    name: 'Vanguard-Delta',
    team: 'Vanguard',
    waypoints: [
      navRaw.ramp_bot.slice(),
      navRaw.long_corner.slice(),
      navRaw.car.slice(),
    ],
  },
  // 5 Syndicate T Attackers (A Long, A Short, Mid-to-B, Upper B Tunnels)
  {
    id: 'syn-1',
    name: 'Syndicate-Viper',
    team: 'Syndicate',
    waypoints: [
      navRaw.long_t.slice(),
      navRaw.long_4.slice(),
      navRaw.default.slice(),
    ],
  },
  {
    id: 'syn-2',
    name: 'Syndicate-Specter',
    team: 'Syndicate',
    waypoints: [
      navRaw.t_spawn.slice(),
      navRaw.elbow.slice(),
      navRaw.site_n.slice(),
    ],
  },
  {
    id: 'syn-3',
    name: 'Syndicate-Kobra',
    team: 'Syndicate',
    waypoints: [
      navRaw.suicide_top.slice(),
      navRaw.xbox_bot.slice(),
      navRaw.short_plat.slice(),
    ],
  },
  {
    id: 'syn-4',
    name: 'Syndicate-Reaper',
    team: 'Syndicate',
    waypoints: [
      navRaw.t_outside_tunnels.slice(),
      navRaw.upper_tunnels_mid.slice(),
      navRaw.b_default.slice(),
    ],
  },
  {
    id: 'syn-5',
    name: 'Syndicate-Nomad',
    team: 'Syndicate',
    waypoints: [
      navRaw.top_mid.slice(),
      navRaw.lower_tunnels_west.slice(),
      navRaw.b_back_plat.slice(),
    ],
  },
];

for (const b of botConfigs) {
  for (const wp of b.waypoints) {
    const c = snapToCleanCapsule(wp);
    if (c.bodyBlocked) {
      console.warn(`  [WARN] BOT ${b.id} wp ${JSON.stringify(wp)} blocked=${c.bodyBlocked}`);
    }
  }
}

const botsTs = botConfigs.map((b) => ({
  id: b.id,
  name: b.name,
  team: b.team,
  waypoints: b.waypoints.map((w) => ({ x: w[0], y: w[1], z: w[2] })),
}));

const siteA = navRaw.default.slice();
const siteB = navRaw.b_default.slice();

const ts = `// AUTO-GENERATED by scripts/build-de-dust2.mjs from packages/client/public/models/de_dust2.glb
// Exact SAT 3D triangle-AABB colliders scaled ${WORLD_SCALE}x to authentic 1:1 CS human proportions (Y shifted +${Y_OFF}m).
import type { AABBCollider, MapBounds } from '../physics/KinematicPlayerController.js';
import type { MapBlockCollider, SurfaceMaterial, CalloutZone, TacticalBotConfig, Vec3 } from './CsOfficeData.js';
import type { NavNode } from './TacticalNavGraph.js';

export const DE_DUST2_WORLD_SCALE = ${WORLD_SCALE};
export const DE_DUST2_Y_OFFSET = ${Y_OFF};

export const DE_DUST2_BOUNDS: MapBounds = {
  minX: ${MIN_X},
  maxX: ${MAX_X},
  minZ: ${MIN_Z},
  maxZ: ${MAX_Z},
};

const MAT_LOOKUP: readonly SurfaceMaterial[] = ['CONCRETE', 'CONCRETE', 'WOOD_THIN', 'METAL_SHEET'];

/** Compact greedy-merged watertight collider tuples: [minX, maxX, minY, maxY, minZ, maxZ, matCode] */
const RAW_COLLIDER_TUPLES: readonly [number, number, number, number, number, number, number][] = ${JSON.stringify(boxes)};

export const DE_DUST2_BLOCKS: MapBlockCollider[] = RAW_COLLIDER_TUPLES.map((t, i) => ({
  id: \`d2_\${i}\`,
  minX: t[0],
  maxX: t[1],
  minY: t[2],
  maxY: t[3],
  minZ: t[4],
  maxZ: t[5],
  material: MAT_LOOKUP[t[6]] ?? 'CONCRETE',
}));

export const DE_DUST2_COLLIDERS: AABBCollider[] = DE_DUST2_BLOCKS;

export const DE_DUST2_SPAWN_POINTS = {
  VANGUARD_CT: { x: ${spawnCT[0]}, y: ${spawnCT[1]}, z: ${spawnCT[2]} } as Vec3,
  OBSIDIAN_T: { x: ${spawnT[0]}, y: ${spawnT[1]}, z: ${spawnT[2]} } as Vec3,
};

export const DE_DUST2_BOMBSITES = {
  A: {
    name: 'A' as const,
    center: { x: ${siteA[0]}, y: ${siteA[1]}, z: ${siteA[2]} },
    radius: ${s1(6.5)},
  },
  B: {
    name: 'B' as const,
    center: { x: ${siteB[0]}, y: ${siteB[1]}, z: ${siteB[2]} },
    radius: ${s1(6.5)},
  },
};

export const DE_DUST2_SPAWN_ZONES = {
  VANGUARD_BUY_ZONE: { minX: ${s1(-15)}, maxX: ${s1(12)}, minZ: ${s1(-44)}, maxZ: ${s1(-34)} },
  SYNDICATE_BUY_ZONE: { minX: ${s1(-36)}, maxX: ${s1(16)}, minZ: ${s1(4)}, maxZ: ${s1(24)} },
};

export const DE_DUST2_CALLOUT_ZONES: CalloutZone[] = [
  { name: 'CT SPAWN', minX: -6, maxX: 15, minZ: -64, maxZ: -50, minY: -0.5, maxY: 3.85 },
  { name: 'CT MID', minX: -22, maxX: -6, minZ: -65, maxZ: -44, minY: -0.5, maxY: 4.5 },
  { name: 'MID DOORS', minX: -16, maxX: -5, minZ: -45, maxZ: -38, minY: 0.5, maxY: 5.5 },
  { name: 'TOP MID', minX: -16, maxX: -4, minZ: -38, maxZ: 12, minY: 1.0, maxY: 7.5 },
  { name: 'LOWER TUNNELS', minX: -32, maxX: -14, minZ: -40, maxZ: -29, minY: 0.5, maxY: 4.6 },
  { name: 'UPPER TUNNELS', minX: -54, maxX: -28, minZ: -48, maxZ: -15, minY: 4.6, maxY: 9.0 },
  { name: 'T OUTSIDE TUNNELS', minX: -54, maxX: -36, minZ: -15, maxZ: 10, minY: 4.0, maxY: 9.0 },
  { name: 'B DOORS', minX: -37, maxX: -22, minZ: -59, maxZ: -52, minY: 2.0, maxY: 7.5 },
  { name: 'B WINDOW', minX: -37, maxX: -22, minZ: -66, maxZ: -59, minY: 2.0, maxY: 8.5 },
  { name: 'B SITE', minX: -55, maxX: -35, minZ: -71, maxZ: -48, minY: 4.0, maxY: 9.5 },
  { name: 'A RAMP', minX: ${s1(9)}, maxX: ${s1(28)}, minZ: ${s1(-45)}, maxZ: ${s1(-35)}, minY: ${s1(1.2)}, maxY: ${s1(4.9)} },
  { name: 'GOOSE', minX: ${s1(21)}, maxX: ${s1(28)}, minZ: ${s1(-50)}, maxZ: ${s1(-45)}, minY: ${s1(4.8)}, maxY: ${s1(8.5)} },
  { name: 'A SITE', minX: ${s1(7)}, maxX: ${s1(23)}, minZ: ${s1(-49)}, maxZ: ${s1(-40)}, minY: ${s1(4.5)}, maxY: ${s1(8.5)} },
  { name: 'SHORT STAIRS', minX: ${s1(3)}, maxX: ${s1(8)}, minZ: ${s1(-33)}, maxZ: ${s1(-26)} },
  { name: 'A SHORT', minX: ${s1(-6)}, maxX: ${s1(9)}, minZ: ${s1(-41)}, maxZ: ${s1(-8)}, minY: ${s1(3.0)}, maxY: ${s1(8.0)} },
  { name: 'LONG PIT', minX: ${s1(21)}, maxX: ${s1(28)}, minZ: ${s1(-15)}, maxZ: ${s1(-4)}, minY: -0.5, maxY: ${s1(3.5)} },
  { name: 'LONG CAR', minX: ${s1(22)}, maxX: ${s1(28)}, minZ: ${s1(-35)}, maxZ: ${s1(-19)} },
  { name: 'A LONG', minX: ${s1(2)}, maxX: ${s1(28)}, minZ: ${s1(-20)}, maxZ: ${s1(10)} },
  { name: 'T SPAWN', minX: -54, maxX: 16, minZ: 10, maxZ: 26 },
  { name: 'DE_DUST2', minX: ${MIN_X}, maxX: ${MAX_X}, minZ: ${MIN_Z}, maxZ: ${MAX_Z} },
];

export function getDust2CalloutName(x: number, y: number, z: number): string {
  for (const zone of DE_DUST2_CALLOUT_ZONES) {
    if (x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ) {
      if (zone.minY !== undefined && y < zone.minY) continue;
      if (zone.maxY !== undefined && y > zone.maxY) continue;
      return zone.name;
    }
  }
  return 'DE_DUST2';
}

export const DE_DUST2_NAV_GRAPH: Record<string, NavNode> = ${JSON.stringify(navNodesOut, null, 2)};

export const DE_DUST2_BOTS: TacticalBotConfig[] = ${JSON.stringify(botsTs, null, 2)};
`;

fs.writeFileSync(OUT_TS, ts, 'utf8');
console.log(`[DE_DUST2] Wrote ${OUT_TS} (${(ts.length / 1024).toFixed(1)} KB)`);

