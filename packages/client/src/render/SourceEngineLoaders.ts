import * as THREE from 'three';
import {
  METERS_PER_SOURCE_UNIT,
  SOURCE_UNITS_PER_METER,
  brushFromAABB,
  type Brush,
  type MapBlockCollider,
  type SurfaceMaterial,
} from '@garam/shared';
import {
  SourceModelLoader,
  type SourceModelLoadResult,
} from '../../../../third_party/source-engine-model-loader/src/SourceModelLoader.js';
import { VMTLoader } from '../../../../third_party/source-engine-model-loader/src/VMTLoader.js';
import {
  VTFLoader,
  type ParsedVtfResult,
} from '../../../../third_party/source-engine-model-loader/src/VTFLoader.js';
import { MDLLoader } from '../../../../third_party/source-engine-model-loader/src/MDLLoader.js';
import {
  ArrayBufferSlice,
  BSPFile,
  BSPFileVariant,
  VPKMount,
  parseVPKDirectory,
  ValveKeyValueParser,
  pairs2obj,
  vmtParseNumber,
  vmtParseVector,
  type BSPEntity,
  type BSPLeaf,
  type BSPSurface,
} from './vendor/noclip-source-engine.mjs';

export {
  SourceModelLoader,
  VMTLoader,
  VTFLoader,
  MDLLoader,
  ArrayBufferSlice,
  BSPFile,
  BSPFileVariant,
  VPKMount,
  parseVPKDirectory,
  ValveKeyValueParser,
  pairs2obj,
  vmtParseNumber,
  vmtParseVector,
};

export type {
  SourceModelLoadResult,
  ParsedVtfResult,
  BSPEntity,
  BSPLeaf,
  BSPSurface,
};

// Matches noclip BSPFile.ts `VERTEX_SIZE = (3 + 4 + 4 + 4)` floats per vertex
const NOCLIP_BSP_VERTEX_STRIDE = 15;
const BSP_LEAF_CONTENTS_SOLID = 0x001;

export interface SourceMdlLoadOptions {
  manager?: THREE.LoadingManager;
  /** Converts Source Hammer units (inches) to GARAM meters when true (default: true). */
  convertUnitsToMeters?: boolean;
  /** IBL environment reflection intensity applied to materials (default: 1.4). */
  envMapIntensity?: number;
  /** Optional environment map for IBL on upgraded PBR materials. */
  envMap?: THREE.Texture | null;
  /** Upgrades Phong materials from VMTLoader to PBR MeshStandardMaterial (default: true). */
  upgradeToPbr?: boolean;
  /** Marks meshes for dual-pass viewmodel rendering (disables frustum culling & sets renderOrder). */
  viewmodelPass?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  anisotropy?: number;
}

export interface SourceMdlResult {
  group: THREE.Group;
  materials: THREE.Material[];
  mdl: SourceModelLoadResult['mdl'];
  vvd: SourceModelLoadResult['vvd'];
  vtx: SourceModelLoadResult['vtx'];
  dispose: (disposeTextures?: boolean) => void;
}

export interface ParseSourceBspOptions {
  variant?: BSPFileVariant;
  /** Scale from Source Hammer units to GARAM meters (default: METERS_PER_SOURCE_UNIT). */
  unitScale?: number;
  envMapIntensity?: number;
  envMap?: THREE.Texture | null;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export interface SourceBspPvsSummary {
  numClusters: number;
  isClusterVisible: (fromCluster: number, toCluster: number) => boolean;
}

export interface ParsedSourceBsp {
  bsp: BSPFile;
  version: number;
  mapName: string;
  group: THREE.Group;
  entities: BSPEntity[];
  surfaces: BSPSurface[];
  colliders: MapBlockCollider[];
  unsurfBrushes: Brush[];
  pvs: SourceBspPvsSummary;
  dispose: () => void;
}

export interface SourceVpkEntrySummary {
  path: string;
  crc: number;
  chunkCount: number;
  totalBytes: number;
  hasEmbeddedMetadata: boolean;
}

export interface ParsedSourceVpkDirectory {
  entries: Map<string, SourceVpkEntrySummary>;
  maxPackFile: number;
  fileCount: number;
  listFiles: (prefix?: string) => string[];
}

export function disposeThreeGroupResources(
  root: THREE.Object3D,
  disposeTextures = false
): void {
  const seenTextures = disposeTextures ? new Set<THREE.Texture>() : null;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const materials = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (let i = 0; i < materials.length; i++) {
      const mat = materials[i];
      if (seenTextures) {
        const textured = mat as THREE.MeshStandardMaterial & {
          specularMap?: THREE.Texture | null;
        };
        const texCandidates = [
          textured.map,
          textured.normalMap,
          textured.roughnessMap,
          textured.metalnessMap,
          textured.aoMap,
          textured.emissiveMap,
          textured.specularMap,
        ];
        for (let j = 0; j < texCandidates.length; j++) {
          const tex = texCandidates[j];
          if (tex && !seenTextures.has(tex)) {
            seenTextures.add(tex);
            tex.dispose();
          }
        }
      }
      mat.dispose();
    }
  });
}

function classifySourceSurfaceMaterial(texName: string): SurfaceMaterial {
  const lower = texName.toLowerCase();
  if (/glass|window|mirror/.test(lower)) return 'GLASS';
  if (/wood|plank|crate|door|desk|table|shelf/.test(lower)) return 'WOOD_THIN';
  if (/metal|iron|steel|grate|vent|duct|pipe|tin|container/.test(lower)) {
    return 'METAL_SHEET';
  }
  if (/dirt|sand|mud|grass|ground|soil|gravel/.test(lower)) return 'DIRT';
  if (/tile|marble|ceramic|floor/.test(lower)) return 'TILE';
  if (/snow|ice/.test(lower)) return 'SNOW';
  if (/plaster|drywall|sheetrock/.test(lower)) return 'DRYWALL';
  return 'CONCRETE';
}

function colorForSurfaceMaterial(mat: SurfaceMaterial): number {
  switch (mat) {
    case 'WOOD_THIN':
      return 0x8b6b4a;
    case 'METAL_SHEET':
    case 'VENT_DUCT':
      return 0x6f7a84;
    case 'GLASS':
      return 0x88b4cc;
    case 'DIRT':
      return 0x9c825f;
    case 'TILE':
      return 0xb8b2a6;
    case 'SNOW':
      return 0xdde6ee;
    case 'DRYWALL':
      return 0xc6c0b6;
    case 'CONCRETE':
    default:
      return 0x9e9a92;
  }
}

function upgradeMaterialForIbl(
  mat: THREE.Material,
  options: SourceMdlLoadOptions
): THREE.Material {
  const anisotropy = Math.max(1, Math.min(16, options.anisotropy ?? 8));
  const envMapIntensity = options.envMapIntensity ?? 1.4;

  const configureTex = (tex: THREE.Texture | null | undefined) => {
    if (tex) {
      tex.anisotropy = anisotropy;
      tex.needsUpdate = true;
    }
  };

  if (options.upgradeToPbr !== false && mat instanceof THREE.MeshPhongMaterial) {
    configureTex(mat.map);
    configureTex(mat.specularMap);
    const pbr = new THREE.MeshStandardMaterial({
      name: mat.name,
      color: mat.color.clone(),
      map: mat.map,
      roughness: mat.specularMap ? 0.45 : 0.68,
      metalness: 0.15,
      envMap: options.envMap ?? null,
      envMapIntensity,
    });
    mat.dispose();
    return pbr;
  }

  if (mat instanceof THREE.MeshStandardMaterial) {
    configureTex(mat.map);
    configureTex(mat.normalMap);
    configureTex(mat.roughnessMap);
    configureTex(mat.metalnessMap);
    if (options.envMap !== undefined) {
      mat.envMap = options.envMap;
    }
    mat.envMapIntensity = envMapIntensity;
    mat.needsUpdate = true;
  }

  return mat;
}

/**
 * Loads a Source Engine `.mdl` (+ `.vvd` + `.dx90.vtx` + `.vmt`/`.vtf`) model
 * via `SourceModelLoader` into a `THREE.Group` ready for GARAM world or dual-pass
 * viewmodel rendering.
 */
export function loadSourceMdl(
  url: string,
  options: SourceMdlLoadOptions = {}
): Promise<SourceMdlResult> {
  return new Promise<SourceMdlResult>((resolve, reject) => {
    const loader = new SourceModelLoader(options.manager);
    loader.load(
      url,
      (res) => {
        const root = res.group;
        root.name = `source_mdl_${url}`;

        if (options.convertUnitsToMeters !== false) {
          root.scale.multiplyScalar(METERS_PER_SOURCE_UNIT);
          // Source models are Z-up; rotate into GARAM Y-up
          root.rotation.x = -Math.PI / 2;
        }

        const upgradedMaterials = res.materials.map((m) =>
          upgradeMaterialForIbl(m, options)
        );

        root.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = options.castShadow ?? !options.viewmodelPass;
          mesh.receiveShadow = options.receiveShadow ?? !options.viewmodelPass;
          if (options.viewmodelPass) {
            mesh.frustumCulled = false;
            mesh.renderOrder = 10;
          }
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => {
              const idx = res.materials.indexOf(m);
              return idx >= 0 ? upgradedMaterials[idx] : upgradeMaterialForIbl(m, options);
            });
          } else if (mesh.material) {
            const idx = res.materials.indexOf(mesh.material);
            mesh.material =
              idx >= 0
                ? upgradedMaterials[idx]
                : upgradeMaterialForIbl(mesh.material, options);
          }
          if (mesh.geometry && !mesh.geometry.boundingSphere) {
            mesh.geometry.computeBoundingSphere();
          }
        });

        resolve({
          group: root,
          materials: upgradedMaterials,
          mdl: res.mdl,
          vvd: res.vvd,
          vtx: res.vtx,
          dispose: (disposeTextures = false) =>
            disposeThreeGroupResources(root, disposeTextures),
        });
      },
      undefined,
      (err) => {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    );
  });
}

/**
 * Parses a Source `.vmt` material text string into a Three.js `Material`.
 */
export function parseSourceVmtText(
  vmtText: string,
  baseUrl = '/materials/source/default.vmt',
  manager?: THREE.LoadingManager
): THREE.Material {
  const loader = new VMTLoader(manager);
  return loader.parse(vmtText, baseUrl);
}

/**
 * Parses a Valve Texture Format (`.vtf`) binary buffer into mipmap payloads.
 */
export function parseSourceVtfBuffer(
  buffer: ArrayBuffer,
  manager?: THREE.LoadingManager
): ParsedVtfResult {
  const loader = new VTFLoader(manager);
  return loader.parse(buffer);
}

function buildBspThreeGroup(
  bsp: BSPFile,
  unitScale: number,
  options: ParseSourceBspOptions
): THREE.Group {
  const group = new THREE.Group();
  group.name = `source_bsp_${bsp.mapname}`;

  const vertexFloats = new Float32Array(bsp.vertexData);
  const indexArray = new Uint32Array(bsp.indexData);
  const materialCache = new Map<string, THREE.MeshStandardMaterial>();

  for (let sIdx = 0; sIdx < bsp.surfaces.length; sIdx++) {
    const surface = bsp.surfaces[sIdx];
    if (surface.indexCount <= 0) continue;

    // Remap slice of global BSP vertex/index buffers into a compact BufferGeometry
    const sliceIndices = indexArray.subarray(
      surface.startIndex,
      surface.startIndex + surface.indexCount
    );

    const remap = new Map<number, number>();
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const localIndices: number[] = [];

    for (let i = 0; i < sliceIndices.length; i++) {
      const globalVert = sliceIndices[i];
      let localVert = remap.get(globalVert);
      if (localVert === undefined) {
        const base = globalVert * NOCLIP_BSP_VERTEX_STRIDE;
        if (base + NOCLIP_BSP_VERTEX_STRIDE > vertexFloats.length) continue;

        const sx = vertexFloats[base + 0];
        const sy = vertexFloats[base + 1];
        const sz = vertexFloats[base + 2];
        const nx = vertexFloats[base + 3];
        const ny = vertexFloats[base + 4];
        const nz = vertexFloats[base + 5];
        const u = vertexFloats[base + 11];
        const v = vertexFloats[base + 12];

        // Source Z-up inches -> GARAM Y-up meters
        positions.push(sx * unitScale, sz * unitScale, -sy * unitScale);
        normals.push(nx, nz, -ny);
        uvs.push(u, v);

        localVert = positions.length / 3 - 1;
        remap.set(globalVert, localVert);
      }
      localIndices.push(localVert);
    }

    if (localIndices.length < 3) continue;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(localIndices);
    geometry.computeBoundingSphere();

    const surfaceMatKey = surface.texName || 'default';
    let mat = materialCache.get(surfaceMatKey);
    if (!mat) {
      const surfaceClass = classifySourceSurfaceMaterial(surfaceMatKey);
      mat = new THREE.MeshStandardMaterial({
        name: surfaceMatKey,
        color: colorForSurfaceMaterial(surfaceClass),
        roughness: surfaceClass === 'METAL_SHEET' ? 0.42 : 0.82,
        metalness: surfaceClass === 'METAL_SHEET' ? 0.55 : 0.05,
        envMap: options.envMap ?? null,
        envMapIntensity: options.envMapIntensity ?? 1.2,
      });
      materialCache.set(surfaceMatKey, mat);
    }

    const mesh = new THREE.Mesh(geometry, mat);
    mesh.name = `bsp_surface_${sIdx}_${surfaceMatKey}`;
    mesh.castShadow = options.castShadow ?? true;
    mesh.receiveShadow = options.receiveShadow ?? true;
    mesh.userData.texName = surface.texName;
    mesh.userData.surfaceMaterial = classifySourceSurfaceMaterial(surfaceMatKey);
    group.add(mesh);
  }

  return group;
}

function sourceAabbToMapBlockCollider(
  id: string,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  unitScale: number,
  material: SurfaceMaterial
): MapBlockCollider | null {
  const gxMin = minX * unitScale;
  const gxMax = maxX * unitScale;
  const gyMin = minZ * unitScale;
  const gyMax = maxZ * unitScale;
  const gzMin = -maxY * unitScale;
  const gzMax = -minY * unitScale;

  if (
    !Number.isFinite(gxMin) ||
    !Number.isFinite(gxMax) ||
    !Number.isFinite(gyMin) ||
    !Number.isFinite(gyMax) ||
    !Number.isFinite(gzMin) ||
    !Number.isFinite(gzMax)
  ) {
    return null;
  }

  if (gxMax - gxMin < 0.02 || gyMax - gyMin < 0.02 || gzMax - gzMin < 0.02) {
    return null;
  }

  return {
    id,
    minX: gxMin,
    maxX: gxMax,
    minY: gyMin,
    maxY: gyMax,
    minZ: gzMin,
    maxZ: gzMax,
    material,
  };
}

function extractBspColliders(bsp: BSPFile, unitScale: number): MapBlockCollider[] {
  const colliders: MapBlockCollider[] = [];

  for (let i = 0; i < bsp.surfaces.length; i++) {
    const surface = bsp.surfaces[i];
    const b = surface.bbox;
    const mat = classifySourceSurfaceMaterial(surface.texName);
    const col = sourceAabbToMapBlockCollider(
      `bsp_surface_${i}`,
      b.min[0],
      b.min[1],
      b.min[2],
      b.max[0],
      b.max[1],
      b.max[2],
      unitScale,
      mat
    );
    if (col) {
      colliders.push(col);
    }
  }

  for (let i = 0; i < bsp.leaflist.length; i++) {
    const leaf = bsp.leaflist[i];
    if ((leaf.contents & BSP_LEAF_CONTENTS_SOLID) === 0) continue;
    const b = leaf.bbox;
    const col = sourceAabbToMapBlockCollider(
      `bsp_leaf_${i}`,
      b.min[0],
      b.min[1],
      b.min[2],
      b.max[0],
      b.max[1],
      b.max[2],
      unitScale,
      'CONCRETE'
    );
    if (col) {
      colliders.push(col);
    }
  }

  return colliders;
}

/**
 * Parses a Valve Source Engine `.bsp` (v19-v22) binary buffer using `noclip-source-engine`'s
 * `BSPFile`, returning Three.js meshes, `MapBlockCollider[]` solids, `@unsurf/cs-movement`
 * `Brush[]` converters, entities, and PVS cluster visibility helpers.
 */
export function parseSourceBsp(
  buffer: ArrayBuffer,
  mapName = 'source_map',
  options: ParseSourceBspOptions = {}
): ParsedSourceBsp {
  const slice = new ArrayBufferSlice(buffer);
  const bsp = new BSPFile(slice, mapName, options.variant ?? BSPFileVariant.Default);
  const unitScale = options.unitScale ?? METERS_PER_SOURCE_UNIT;

  const group = buildBspThreeGroup(bsp, unitScale, options);
  const colliders = extractBspColliders(bsp, unitScale);
  const unsurfBrushes: Brush[] = colliders.map((c) =>
    brushFromAABB(
      {
        x: c.minX * SOURCE_UNITS_PER_METER,
        y: c.minY * SOURCE_UNITS_PER_METER,
        z: c.minZ * SOURCE_UNITS_PER_METER,
      },
      {
        x: c.maxX * SOURCE_UNITS_PER_METER,
        y: c.maxY * SOURCE_UNITS_PER_METER,
        z: c.maxZ * SOURCE_UNITS_PER_METER,
      }
    )
  );

  const pvs: SourceBspPvsSummary = {
    numClusters: bsp.visibility?.numclusters ?? 0,
    isClusterVisible: (fromCluster: number, toCluster: number) => {
      if (!bsp.visibility) return true;
      if (
        fromCluster < 0 ||
        toCluster < 0 ||
        fromCluster >= bsp.visibility.numclusters ||
        toCluster >= bsp.visibility.numclusters
      ) {
        return true;
      }
      return bsp.visibility.pvs[fromCluster].getBit(toCluster);
    },
  };

  return {
    bsp,
    version: bsp.version,
    mapName: bsp.mapname,
    group,
    entities: bsp.entities,
    surfaces: bsp.surfaces,
    colliders,
    unsurfBrushes,
    pvs,
    dispose: () => {
      disposeThreeGroupResources(group, false);
      bsp.destroy();
    },
  };
}

/**
 * Parses a Valve `.vpk` directory header & file tree (`*_dir.vpk`) via
 * `noclip-source-engine`'s `parseVPKDirectory`.
 */
export function parseSourceVpkDirectory(dirBuffer: ArrayBuffer): ParsedSourceVpkDirectory {
  const dir = parseVPKDirectory(new ArrayBufferSlice(dirBuffer));
  const entries = new Map<string, SourceVpkEntrySummary>();

  for (const [entryPath, entry] of dir.entries) {
    let totalBytes = 0;
    for (let i = 0; i < entry.chunks.length; i++) {
      totalBytes += entry.chunks[i].chunkSize;
    }
    if (entry.metadataChunk) {
      totalBytes += entry.metadataChunk.byteLength;
    }
    entries.set(entryPath, {
      path: entry.path,
      crc: entry.crc,
      chunkCount: entry.chunks.length,
      totalBytes,
      hasEmbeddedMetadata: entry.metadataChunk !== null,
    });
  }

  return {
    entries,
    maxPackFile: dir.maxPackFile,
    fileCount: entries.size,
    listFiles: (prefix?: string) => {
      const all = Array.from(entries.keys());
      if (!prefix) return all;
      const lowerPrefix = prefix.toLowerCase();
      return all.filter((p) => p.toLowerCase().startsWith(lowerPrefix));
    },
  };
}
