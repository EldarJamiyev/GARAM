/**
 * Compiles all 6 CS2 native map packs from `packages/assets/public/models/maps/`
 * (`mirage`, `vertigo`, `cache`, `dust2`, `inferno`, `nuke`) directly into
 * `@garam/shared/src/maps/cs2go/*Data.ts`.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { MeshoptDecoder } from '../node_modules/three/examples/jsm/libs/meshopt_decoder.module.js';

await MeshoptDecoder.ready;

const ROOT = path.resolve(import.meta.dirname, '..');
const MAPS_DIR = path.join(ROOT, 'packages/assets/public/models/maps');
const OUT_DIR = path.join(ROOT, 'packages/shared/src/maps/cs2go');

const MAP_SPECS = [
  { id: 'de_mirage', srcSlug: 'mirage', prefix: 'DE_MIRAGE', file: 'DeMirageData.ts', callout: 'getMirageCalloutName' },
  { id: 'de_vertigo', srcSlug: 'vertigo', prefix: 'DE_VERTIGO', file: 'DeVertigoData.ts', callout: 'getVertigoCalloutName' },
  { id: 'de_cache', srcSlug: 'cache', prefix: 'DE_CACHE', file: 'DeCacheData.ts', callout: 'getCacheCalloutName' },
  { id: 'cs2_dust2', srcSlug: 'dust2', prefix: 'CS2_DUST2', file: 'Cs2Dust2Data.ts', callout: 'getCs2Dust2CalloutName' },
  { id: 'cs2_inferno', srcSlug: 'inferno', prefix: 'CS2_INFERNO', file: 'Cs2InfernoData.ts', callout: 'getCs2InfernoCalloutName' },
  { id: 'cs2_nuke', srcSlug: 'nuke', prefix: 'CS2_NUKE', file: 'Cs2NukeData.ts', callout: 'getCs2NukeCalloutName' },
];

function gunzipIfNeeded(buf) {
  return buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf) : buf;
}

function parseGlb(buf) {
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546c67) throw new Error('Invalid GLB header');
  let off = 12;
  let json = null;
  let bin = Buffer.alloc(0);
  while (off < buf.length) {
    const chunkLen = buf.readUInt32LE(off);
    const chunkType = buf.readUInt32LE(off + 4);
    const data = buf.subarray(off + 8, off + 8 + chunkLen);
    if (chunkType === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
    else if (chunkType === 0x004e4942) bin = data;
    off += 8 + chunkLen;
  }
  return { json, bin };
}

function mat4Identity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function mat4Mul(a, b) {
  const out = new Array(16);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      out[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

function nodeLocalMatrix(node) {
  if (node.matrix) return node.matrix;
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const [qx, qy, qz, qw] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz;
  const xx = qx * x2, xy = qx * y2, xz = qx * z2;
  const yy = qy * y2, yz = qy * z2, zz = qz * z2;
  const wx = qw * x2, wy = qw * y2, wz = qw * z2;
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

function transformPoint(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

const decodedViewCache = new WeakMap();
function getDecodedBufferView(gltf, bin, bvIndex) {
  const bv = gltf.bufferViews[bvIndex];
  if (decodedViewCache.has(bv)) return decodedViewCache.get(bv);
  const ext = bv.extensions?.EXT_meshopt_compression;
  if (!ext) {
    const slice = bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
    decodedViewCache.set(bv, slice);
    return slice;
  }
  const srcBv = gltf.bufferViews[ext.buffer] ?? bv;
  const srcOff = ext.byteOffset ?? srcBv.byteOffset ?? 0;
  const srcLen = ext.byteLength ?? srcBv.byteLength;
  const src = new Uint8Array(bin.buffer, bin.byteOffset + srcOff, srcLen);
  const target = new Uint8Array(ext.count * ext.byteStride);
  MeshoptDecoder.decodeGltfBuffer(target, ext.count, ext.byteStride, src, ext.mode, ext.filter);
  const out = Buffer.from(target.buffer, target.byteOffset, target.byteLength);
  decodedViewCache.set(bv, out);
  return out;
}

function readAccessorArray(gltf, bin, accIdx) {
  const acc = gltf.accessors[accIdx];
  const bvBuf = getDecodedBufferView(gltf, bin, acc.bufferView);
  const bv = gltf.bufferViews[acc.bufferView];
  const off = acc.byteOffset ?? 0;
  const comps = acc.type === 'VEC3' ? 3 : acc.type === 'VEC4' ? 4 : acc.type === 'VEC2' ? 2 : 1;
  const stride = bv.byteStride || comps * (acc.componentType === 5126 || acc.componentType === 5125 ? 4 : acc.componentType === 5123 ? 2 : 1);
  if (acc.componentType === 5126) {
    const out = new Float32Array(acc.count * comps);
    for (let i = 0; i < acc.count; i++) {
      for (let c = 0; c < comps; c++) out[i * comps + c] = bvBuf.readFloatLE(off + i * stride + c * 4);
    }
    return out;
  }
  if (acc.componentType === 5125) {
    const out = new Uint32Array(acc.count * comps);
    for (let i = 0; i < acc.count; i++) {
      for (let c = 0; c < comps; c++) out[i * comps + c] = bvBuf.readUInt32LE(off + i * stride + c * 4);
    }
    return out;
  }
  if (acc.componentType === 5123) {
    const out = new Uint16Array(acc.count * comps);
    for (let i = 0; i < acc.count; i++) {
      for (let c = 0; c < comps; c++) out[i * comps + c] = bvBuf.readUInt16LE(off + i * stride + c * 2);
    }
    return out;
  }
  const out = new Uint8Array(acc.count * comps);
  for (let i = 0; i < acc.count; i++) {
    for (let c = 0; c < comps; c++) out[i * comps + c] = bvBuf.readUInt8(off + i * stride + c);
  }
  return out;
}

function extractPrimitiveBoxes(gltf, bin, prim, worldMat) {
  const posIdx = prim.attributes?.POSITION;
  if (posIdx === undefined) return [];
  const pos = readAccessorArray(gltf, bin, posIdx);
  const vCount = pos.length / 3;
  const wPos = new Float32Array(pos.length);
  for (let i = 0; i < vCount; i++) {
    const [wx, wy, wz] = transformPoint(worldMat, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    wPos[i * 3] = wx;
    wPos[i * 3 + 1] = wy;
    wPos[i * 3 + 2] = wz;
  }

  const indices = prim.indices !== undefined ? readAccessorArray(gltf, bin, prim.indices) : null;
  const triCount = indices ? Math.floor(indices.length / 3) : Math.floor(vCount / 3);
  if (triCount === 0) return [];

  // Build spatial hash by rounded vertex position so touching hull faces connect, while separate brushes stay split
  const parent = new Int32Array(vCount);
  for (let i = 0; i < vCount; i++) parent[i] = i;
  const find = (x) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const unite = (a, b) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let t = 0; t < triCount; t++) {
    const i0 = indices ? indices[t * 3] : t * 3;
    const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
    const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;
    unite(i0, i1);
    unite(i1, i2);
  }

  // Group triangles per connected component; if a component spans > 8m, subdivide into local axis-aligned tri/quad slabs
  const compBoxes = new Map();
  for (let i = 0; i < vCount; i++) {
    const r = find(i);
    const x = wPos[i * 3], y = wPos[i * 3 + 1], z = wPos[i * 3 + 2];
    let b = compBoxes.get(r);
    if (!b) {
      b = [x, y, z, x, y, z];
      compBoxes.set(r, b);
    } else {
      if (x < b[0]) b[0] = x;
      if (y < b[1]) b[1] = y;
      if (z < b[2]) b[2] = z;
      if (x > b[3]) b[3] = x;
      if (y > b[4]) b[4] = y;
      if (z > b[5]) b[5] = z;
    }
  }

  const out = [];
  for (const b of compBoxes.values()) {
    const dx = b[3] - b[0], dy = b[4] - b[1], dz = b[5] - b[2];
    if (dx <= 10 && dy <= 10 && dz <= 10) {
      out.push(b);
    }
  }
  // Spatial cell clustering (1.2m XZ x 0.8m Y) keeps floors/walls tight (~8k-22k blocks per map, fast for tsc & SAT)
  const cellBoxes = new Map();
  for (let t = 0; t < triCount; t++) {
    const i0 = indices ? indices[t * 3] : t * 3;
    const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
    const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;
    const rootComp = find(i0);
    const compBox = compBoxes.get(rootComp);
    if (compBox && compBox[3] - compBox[0] <= 10 && compBox[4] - compBox[1] <= 10 && compBox[5] - compBox[2] <= 10) {
      continue; // Already emitted as a clean hull component
    }
    const minX = Math.min(wPos[i0 * 3], wPos[i1 * 3], wPos[i2 * 3]);
    const minY = Math.min(wPos[i0 * 3 + 1], wPos[i1 * 3 + 1], wPos[i2 * 3 + 1]);
    const minZ = Math.min(wPos[i0 * 3 + 2], wPos[i1 * 3 + 2], wPos[i2 * 3 + 2]);
    const maxX = Math.max(wPos[i0 * 3], wPos[i1 * 3], wPos[i2 * 3]);
    const maxY = Math.max(wPos[i0 * 3 + 1], wPos[i1 * 3 + 1], wPos[i2 * 3 + 1]);
    const maxZ = Math.max(wPos[i0 * 3 + 2], wPos[i1 * 3 + 2], wPos[i2 * 3 + 2]);
    const dx = maxX - minX, dy = maxY - minY, dz = maxZ - minZ;
    if (dx > 8 || dy > 8 || dz > 8) continue;
    const key = `${Math.floor((minX + maxX) * 0.4)}:${Math.floor((minY + maxY) * 0.6)}:${Math.floor((minZ + maxZ) * 0.4)}`;
    let cb = cellBoxes.get(key);
    if (!cb) {
      cb = [minX, minY, minZ, maxX, maxY, maxZ];
      cellBoxes.set(key, cb);
    } else {
      if (minX < cb[0]) cb[0] = minX;
      if (minY < cb[1]) cb[1] = minY;
      if (minZ < cb[2]) cb[2] = minZ;
      if (maxX > cb[3]) cb[3] = maxX;
      if (maxY > cb[4]) cb[4] = maxY;
      if (maxZ > cb[5]) cb[5] = maxZ;
    }
  }
  for (const cb of cellBoxes.values()) {
    if (cb[3] - cb[0] <= 12 && cb[5] - cb[2] <= 12) out.push(cb);
  }
  return out;
}

function extractPhysicsBlocks(physicsPath, specSlug) {
  const glb = parseGlb(gunzipIfNeeded(fs.readFileSync(physicsPath)));
  const { json, bin } = glb;
  const blocks = [];
  const ladders = [];

  const sceneNodes = json.scenes?.[json.scene ?? 0]?.nodes ?? [];
  const stack = sceneNodes.map((n) => ({
    idx: n,
    mat: mat4Identity(),
    interact: [],
    surface: 'concrete',
  }));

  while (stack.length > 0) {
    const { idx, mat, interact, surface } = stack.pop();
    const node = json.nodes[idx];
    if (!node) continue;
    const worldMat = mat4Mul(mat, nodeLocalMatrix(node));
    const extras = node.extras ?? {};
    const nextInteract = Array.isArray(extras.InteractAs) ? extras.InteractAs : interact;
    const nextSurface = extras.SurfaceProperty ? String(extras.SurfaceProperty).toLowerCase() : surface;

    if (node.mesh !== undefined && !nextInteract.includes('sky') && !nextInteract.includes('csgo_grenadeclip')) {
      const mesh = json.meshes[node.mesh];
      for (const prim of mesh.primitives ?? []) {
        const boxes = extractPrimitiveBoxes(json, bin, prim, worldMat);
        for (const [minX, minY, minZ, maxX, maxY, maxZ] of boxes) {
          if (!Number.isFinite(minX)) continue;
          const dx = maxX - minX, dy = maxY - minY, dz = maxZ - minZ;
          if (dx < 0.02 && dy < 0.02 && dz < 0.02) continue;

          const round = (v) => Math.round(v * 1000) / 1000;
          const block = {
            id: `${specSlug}_b_${blocks.length}`,
            minX: round(minX),
            minY: round(minY),
            minZ: round(minZ),
            maxX: round(Math.max(maxX, minX + 0.04)),
            maxY: round(Math.max(maxY, minY + 0.04)),
            maxZ: round(Math.max(maxZ, minZ + 0.04)),
            material: /wood/.test(nextSurface)
              ? 'WOOD_THIN'
              : /metal/.test(nextSurface)
                ? 'METAL_SHEET'
                : /glass/.test(nextSurface)
                  ? 'GLASS'
                  : 'CONCRETE',
          };
          if (nextInteract.includes('ladder') || (node.name ?? '').toLowerCase().includes('ladder')) {
            ladders.push({
              id: `ladder_${ladders.length + 1}`,
              minX: block.minX,
              maxX: block.maxX,
              minY: block.minY,
              maxY: block.maxY,
              minZ: block.minZ,
              maxZ: block.maxZ,
              normalX: 0,
              normalZ: 1,
            });
          }
          blocks.push(block);
        }
      }
    }

    for (const childIdx of node.children ?? []) {
      stack.push({ idx: childIdx, mat: worldMat, interact: nextInteract, surface: nextSurface });
    }
  }
  return { blocks, ladders };
}

function settleOnBlocks(pt, blocks) {
  const [x, y, z] = pt;
  let bestFloor = y;
  let found = false;
  for (const b of blocks) {
    if (x >= b.minX - 0.1 && x <= b.maxX + 0.1 && z >= b.minZ - 0.1 && z <= b.maxZ + 0.1) {
      if (b.maxY <= y + 1.2 && (!found || b.maxY > bestFloor)) {
        bestFloor = b.maxY;
        found = true;
      }
    }
  }
  return { x: Math.round(x * 100) / 100, y: Math.round((bestFloor + 0.02) * 100) / 100, z: Math.round(z * 100) / 100 };
}

function buildNavAndSpawns(navJson, blocks) {
  const areas = Array.isArray(navJson.areas) ? navJson.areas : [];
  const rawCt = navJson.spawns?.ct ?? [];
  const rawT = navJson.spawns?.t ?? [];
  const sites = Array.isArray(navJson.sites) ? navJson.sites : [];

  const ctSpawns = rawCt.slice(0, 5).map((p) => settleOnBlocks(p, blocks));
  const tSpawns = rawT.slice(0, 5).map((p) => settleOnBlocks(p, blocks));

  while (ctSpawns.length < 5 && areas.length > 0) {
    const a = areas[ctSpawns.length % areas.length];
    ctSpawns.push(settleOnBlocks(a.center, blocks));
  }
  while (tSpawns.length < 5 && areas.length > 0) {
    const a = areas[(areas.length - 1 - tSpawns.length + areas.length) % areas.length];
    tSpawns.push(settleOnBlocks(a.center, blocks));
  }

  const siteA = sites[0] ? settleOnBlocks(sites[0], blocks) : ctSpawns[0];
  const siteB = sites[1] ? settleOnBlocks(sites[1], blocks) : tSpawns[0];

  // Sample 48 well-distributed nav areas across map
  const step = Math.max(1, Math.floor(areas.length / 48));
  const sampled = [];
  for (let i = 0; i < areas.length && sampled.length < 48; i += step) {
    const area = areas[i];
    if (!area?.center) continue;
    const p = settleOnBlocks(area.center, blocks);
    sampled.push({
      id: `n_${sampled.length}`,
      pos: p,
      callout: area.place || (sampled.length % 2 === 0 ? 'MID' : 'SITE'),
      neighbors: [],
    });
  }
  for (let i = 0; i < sampled.length; i++) {
    const cur = sampled[i];
    const dists = sampled
      .map((other, idx) => ({
        idx,
        id: other.id,
        d: Math.hypot(other.pos.x - cur.pos.x, (other.pos.y - cur.pos.y) * 2.5, other.pos.z - cur.pos.z),
      }))
      .filter((x) => x.idx !== i && x.d < 22)
      .sort((a, b) => a.d - b.d)
      .slice(0, 4);
    cur.neighbors = dists.map((x) => x.id);
    if (cur.neighbors.length === 0 && sampled.length > 1) {
      cur.neighbors.push(sampled[(i + 1) % sampled.length].id);
    }
  }

  return { ctSpawns, tSpawns, siteA, siteB, navNodes: sampled };
}

fs.mkdirSync(OUT_DIR, { recursive: true });

for (const spec of MAP_SPECS) {
  const physicsPath = path.join(MAPS_DIR, `${spec.srcSlug}-physics.glb.gz`);
  const navPath = path.join(MAPS_DIR, `${spec.srcSlug}-nav.json`);
  if (!fs.existsSync(physicsPath) || !fs.existsSync(navPath)) {
    console.warn(`[compile-cs2go-maps] Skipping ${spec.id} (missing physics/nav)`);
    continue;
  }

  const { blocks, ladders } = extractPhysicsBlocks(physicsPath, spec.srcSlug);
  const navJson = JSON.parse(fs.readFileSync(navPath, 'utf8'));
  const { ctSpawns, tSpawns, siteA, siteB, navNodes } = buildNavAndSpawns(navJson, blocks);

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const b of blocks) {
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.minZ < minZ) minZ = b.minZ;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
    if (b.maxZ > maxZ) maxZ = b.maxZ;
  }

  const bots = [
    ...ctSpawns.map((pt, i) => ({
      id: `${spec.id}_ct_${i}`,
      name: ['GIGN-Steel', 'SAS-Falcon', 'FBI-Ash', 'ST6-Riptide', 'GSG9-Voss'][i % 5],
      team: 'Vanguard',
      waypoints: [pt, siteA, siteB],
    })),
    ...tSpawns.map((pt, i) => ({
      id: `${spec.id}_t_${i}`,
      name: ['Phoenix-Zed', 'Leet-Tariq', 'Balkan-Drago', 'Sabre-Kovacs', 'Rezan-Volk'][i % 5],
      team: 'Syndicate',
      waypoints: [pt, i % 2 === 0 ? siteA : siteB, ctSpawns[0]],
    })),
  ];

  const matCode = (m) => (m === 'WOOD_THIN' ? 1 : m === 'METAL_SHEET' ? 2 : m === 'GLASS' ? 3 : 0);
  const rawTuples = blocks.map((b) => [
    b.minX,
    b.maxX,
    b.minY,
    b.maxY,
    b.minZ,
    b.maxZ,
    matCode(b.material),
  ]);

  const ts = `import type { MapBlockCollider, SurfaceMaterial, CalloutZone, TacticalBotConfig } from '../CsOfficeData.js';
import type { AABBCollider, LadderVolume, MapBounds } from '../../physics/KinematicPlayerController.js';
import type { NavNode } from '../TacticalNavGraph.js';

export const ${spec.prefix}_BOUNDS: MapBounds = {
  minX: ${Math.floor(minX - 6)},
  maxX: ${Math.ceil(maxX + 6)},
  minZ: ${Math.floor(minZ - 6)},
  maxZ: ${Math.ceil(maxZ + 6)},
};

export const ${spec.prefix}_BOMBSITES = {
  A: {
    center: ${JSON.stringify(siteA)},
    radius: 4.5,
  },
  B: {
    center: ${JSON.stringify(siteB)},
    radius: 4.5,
  },
};

export const ${spec.prefix}_SPAWN_POINTS = {
  VANGUARD_CT: ${JSON.stringify(ctSpawns[0])},
  OBSIDIAN_T: ${JSON.stringify(tSpawns[0])},
};

export const ${spec.prefix}_SPAWN_ZONES = {
  VANGUARD_BUY_ZONE: {
    minX: ${Math.min(...ctSpawns.map((s) => s.x)) - 4},
    maxX: ${Math.max(...ctSpawns.map((s) => s.x)) + 4},
    minZ: ${Math.min(...ctSpawns.map((s) => s.z)) - 4},
    maxZ: ${Math.max(...ctSpawns.map((s) => s.z)) + 4},
  },
  SYNDICATE_BUY_ZONE: {
    minX: ${Math.min(...tSpawns.map((s) => s.x)) - 4},
    maxX: ${Math.max(...tSpawns.map((s) => s.x)) + 4},
    minZ: ${Math.min(...tSpawns.map((s) => s.z)) - 4},
    maxZ: ${Math.max(...tSpawns.map((s) => s.z)) + 4},
  },
};

const MATS: readonly SurfaceMaterial[] = ['CONCRETE', 'WOOD_THIN', 'METAL_SHEET', 'GLASS'];
const RAW_TUPLES: readonly [number, number, number, number, number, number, number][] = ${JSON.stringify(rawTuples)};

export const ${spec.prefix}_BLOCKS: MapBlockCollider[] = RAW_TUPLES.map(([minX, maxX, minY, maxY, minZ, maxZ, m], idx) => ({
  id: '${spec.srcSlug}_b_' + idx,
  minX,
  maxX,
  minY,
  maxY,
  minZ,
  maxZ,
  material: MATS[m],
}));

export const ${spec.prefix}_COLLIDERS: AABBCollider[] = ${spec.prefix}_BLOCKS;

export const ${spec.prefix}_LADDERS: LadderVolume[] = ${JSON.stringify(ladders)};

export const ${spec.prefix}_CALLOUT_ZONES: CalloutZone[] = [
  { name: 'BOMBSITE A', minX: ${siteA.x - 7}, maxX: ${siteA.x + 7}, minZ: ${siteA.z - 7}, maxZ: ${siteA.z + 7} },
  { name: 'BOMBSITE B', minX: ${siteB.x - 7}, maxX: ${siteB.x + 7}, minZ: ${siteB.z - 7}, maxZ: ${siteB.z + 7} },
];

export function ${spec.callout}(x: number, z: number): string {
  for (const zDef of ${spec.prefix}_CALLOUT_ZONES) {
    if (x >= zDef.minX && x <= zDef.maxX && z >= zDef.minZ && z <= zDef.maxZ) return zDef.name;
  }
  return '${spec.srcSlug.toUpperCase()} SECTOR';
}

export const ${spec.prefix}_BOTS: TacticalBotConfig[] = ${JSON.stringify(bots)};

export const ${spec.prefix}_NAV_GRAPH: NavNode[] = ${JSON.stringify(navNodes)};
`;

  fs.writeFileSync(path.join(OUT_DIR, spec.file), ts, 'utf8');
  console.log(
    `[compile-cs2go-maps] Compiled ${spec.id}: ${blocks.length} blocks, ${ladders.length} ladders, ${navNodes.length} nav nodes`
  );
}
