import * as THREE from 'three';
import { fetchGzipped } from '../render/AssetManager.js';
import { resolveCs2goUrl } from '../render/CS2GoAssetCatalog.js';

export interface Cs2goMapConfig {
  model?: string;
  sun?: { pitch: number; yaw: number; color: number; intensity: number };
  ambient?: { skyColor: number; groundColor: number; intensity: number };
  backgroundIntensity?: number;
  environmentIntensity?: number;
  skyWorld?: string;
  cablesWorld?: string;
  effectsWorld?: string;
  clutterWorld?: string;
  foliageMaterials?: string;
  environmentMaterials?: string;
  complexMaterials?: string;
  commonComplexMaterials?: string;
  legacyMaterials?: string;
  glassMaterials?: string;
  parallaxMaterials?: string;
  complexSpecialMaterials?: string;
  lightmappedMaterials?: string;
  waterMaterials?: string;
}

export interface Cs2goMipSpec {
  width: number;
  height: number;
  bytes: number;
}

export interface Cs2goManifestTextureDef {
  srgb?: boolean;
  reflectivity?: [number, number, number];
  format?: string;
  file?: string;
  mips?: Cs2goMipSpec[];
  fallbackFile?: string;
  fallbackMips?: Cs2goMipSpec[];
  width?: number;
  height?: number;
}

export interface Cs2goManifestMaterialDef {
  shader?: string;
  exportedName?: string;
  exportedVariants?: Array<{
    materialIndex?: number;
    packedMaterialIndex?: number;
    baseColorFactor?: [number, number, number, number];
  }>;
  textures?: Record<string, string>;
  VectorParams?: Record<string, number[]>;
  FloatParams?: Record<string, number>;
  IntParams?: Record<string, number>;
}

export interface Cs2goMaterialManifest {
  model?: string;
  materials?: Record<string, Cs2goManifestMaterialDef>;
  textures?: Record<string, Cs2goManifestTextureDef>;
}

export interface TextureStreamCapabilities {
  supportsBptc: boolean;
  supportsS3tc: boolean;
  isSoftwareGl: boolean;
}

export interface SelectedTextureSource {
  kind: 'compressed' | 'rgba8';
  file: string;
  mips: readonly Cs2goMipSpec[];
  format: 'BC7' | 'BC1' | 'RGBA8888';
  srgb: boolean;
  maxDim: number;
}

export interface SlicedRgba8Mip {
  data: Uint8Array;
  width: number;
  height: number;
}

export interface SlicedCompressedMip {
  data: Uint8Array;
  width: number;
  height: number;
}

const MANIFEST_CONFIG_KEYS: ReadonlyArray<keyof Cs2goMapConfig> = [
  'environmentMaterials',
  'complexMaterials',
  'commonComplexMaterials',
  'legacyMaterials',
  'glassMaterials',
  'parallaxMaterials',
  'complexSpecialMaterials',
  'lightmappedMaterials',
  'waterMaterials',
];

const COLOR_SLOT_PRIORITY: readonly string[] = [
  'g_tColor',
  'g_tColor1',
  'g_tColorA',
  'g_tGlassDust',
  'g_tGlassTintColor',
  'g_tColor2',
  'g_tColorB',
];

/**
 * Extracts deduplicated external material manifest paths from a CS2GO map or skybox config JSON.
 */
export function extractMaterialManifestUrls(cfg: Cs2goMapConfig | null | undefined): string[] {
  if (!cfg) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const key of MANIFEST_CONFIG_KEYS) {
    const val = cfg[key];
    if (typeof val === 'string' && val.length > 0 && !seen.has(val)) {
      seen.add(val);
      out.push(val);
    }
  }
  return out;
}

/**
 * Picks the primary albedo texture hash from a CS2GO manifest material definition.
 */
export function pickPrimaryColorTextureHash(matDef: Cs2goManifestMaterialDef | null | undefined): string | null {
  const textures = matDef?.textures;
  if (!textures) return null;
  for (const slot of COLOR_SLOT_PRIORITY) {
    const hash = textures[slot];
    if (typeof hash === 'string' && hash.length > 0) return hash;
  }
  for (const [slot, hash] of Object.entries(textures)) {
    if (typeof hash === 'string' && hash.length > 0 && slot.toLowerCase().includes('color')) {
      return hash;
    }
  }
  return null;
}

/**
 * Selects the optimal streamable texture binary (GPU-compressed BC7/BC1 on capable hardware,
 * universal RGBA8 mip stream on software GL or GPUs without BPTC/S3TC).
 */
export function selectTextureStreamSource(
  texDef: Cs2goManifestTextureDef | null | undefined,
  caps: TextureStreamCapabilities
): SelectedTextureSource | null {
  if (!texDef) return null;
  const srgb = texDef.srgb !== false;
  const fmt = (texDef.format ?? '').toUpperCase();

  if (!caps.isSoftwareGl && texDef.file && texDef.mips && texDef.mips.length > 0) {
    if (fmt === 'BC7' && caps.supportsBptc) {
      return {
        kind: 'compressed',
        file: texDef.file,
        mips: texDef.mips,
        format: 'BC7',
        srgb,
        maxDim: 2048,
      };
    }
    if (fmt === 'BC1' && caps.supportsS3tc) {
      return {
        kind: 'compressed',
        file: texDef.file,
        mips: texDef.mips,
        format: 'BC1',
        srgb,
        maxDim: 2048,
      };
    }
  }

  const rgbaMaxDim = caps.isSoftwareGl ? 512 : 1024;
  if (texDef.fallbackFile && texDef.fallbackMips && texDef.fallbackMips.length > 0) {
    return {
      kind: 'rgba8',
      file: texDef.fallbackFile,
      mips: texDef.fallbackMips,
      format: 'RGBA8888',
      srgb,
      maxDim: rgbaMaxDim,
    };
  }

  if (fmt === 'RGBA8888' && texDef.file && texDef.mips && texDef.mips.length > 0) {
    return {
      kind: 'rgba8',
      file: texDef.file,
      mips: texDef.mips,
      format: 'RGBA8888',
      srgb,
      maxDim: rgbaMaxDim,
    };
  }

  return null;
}

/**
 * Slices a single RGBA8 mip level (<= maxDim) from a packed CS2GO RGBA8 mip chain.
 * Copies the selected level so the full decompressed mip buffer can be garbage-collected immediately.
 */
export function sliceRgba8Mip(
  raw: Uint8Array,
  mips: readonly Cs2goMipSpec[],
  maxDim: number
): SlicedRgba8Mip | null {
  if (!mips.length || raw.byteLength === 0) return null;

  let offset = 0;
  let chosenOffset = -1;
  let chosenMip: Cs2goMipSpec | null = null;
  let lastValidOffset = -1;
  let lastValidMip: Cs2goMipSpec | null = null;

  for (let i = 0; i < mips.length; i++) {
    const mip = mips[i];
    const needed = mip.width * mip.height * 4;
    if (mip.width <= 0 || mip.height <= 0 || mip.bytes < needed || offset + mip.bytes > raw.byteLength) {
      break;
    }
    lastValidOffset = offset;
    lastValidMip = mip;
    if (chosenMip === null && mip.width <= maxDim && mip.height <= maxDim) {
      chosenOffset = offset;
      chosenMip = mip;
      break;
    }
    offset += mip.bytes;
  }

  const finalMip = chosenMip ?? lastValidMip;
  const finalOffset = chosenMip ? chosenOffset : lastValidOffset;
  if (!finalMip || finalOffset < 0) return null;

  const pixelBytes = finalMip.width * finalMip.height * 4;
  const data = raw.slice(finalOffset, finalOffset + pixelBytes);
  return { data, width: finalMip.width, height: finalMip.height };
}

/**
 * Slices all valid compressed mip levels (BC7 / BC1) from a packed CS2GO `.bin.gz` buffer.
 */
export function sliceCompressedMips(
  raw: Uint8Array,
  mips: readonly Cs2goMipSpec[]
): SlicedCompressedMip[] {
  const out: SlicedCompressedMip[] = [];
  let offset = 0;
  for (let i = 0; i < mips.length; i++) {
    const mip = mips[i];
    if (mip.width <= 0 || mip.height <= 0 || mip.bytes <= 0 || offset + mip.bytes > raw.byteLength) {
      break;
    }
    out.push({
      data: raw.subarray(offset, offset + mip.bytes),
      width: mip.width,
      height: mip.height,
    });
    offset += mip.bytes;
  }
  return out;
}

/**
 * Resolves a safe RGB tint multiplier from CS2GO material VectorParams or GLTF baseColorFactor.
 */
export function resolveMaterialTint(
  matDef: Cs2goManifestMaterialDef | null | undefined,
  variantBaseColor?: readonly number[]
): [number, number, number] {
  const vp = matDef?.VectorParams;
  const raw =
    vp?.g_vColorTint ??
    vp?.g_vTextureColorTint1 ??
    variantBaseColor;
  if (!raw || raw.length < 3) return [1, 1, 1];
  const r0 = Number.isFinite(raw[0]) ? Math.max(0, Math.min(1.0, raw[0])) : 1;
  const g0 = Number.isFinite(raw[1]) ? Math.max(0, Math.min(1.0, raw[1])) : 1;
  const b0 = Number.isFinite(raw[2]) ? Math.max(0, Math.min(1.0, raw[2])) : 1;
  // Ignore near-black invalid tints so surfaces never disappear
  if (r0 + g0 + b0 < 0.18) return [1, 1, 1];
  return [Math.max(0.15, r0), Math.max(0.15, g0), Math.max(0.15, b0)];
}

export function resolveUvTransform(
  matDef: Cs2goManifestMaterialDef | null | undefined
): { scaleX: number; scaleY: number; offsetX: number; offsetY: number } {
  const vp = matDef?.VectorParams;
  const scale = vp?.g_vTexCoordScale ?? vp?.g_vTexCoordScale1;
  const offset = vp?.g_vTexCoordOffset ?? vp?.g_vTexCoordOffset1;
  const sx = scale && Number.isFinite(scale[0]) && Math.abs(scale[0]) > 1e-4 ? scale[0] : 1;
  const sy = scale && Number.isFinite(scale[1]) && Math.abs(scale[1]) > 1e-4 ? scale[1] : 1;
  const ox = offset && Number.isFinite(offset[0]) ? offset[0] : 0;
  const oy = offset && Number.isFinite(offset[1]) ? offset[1] : 0;
  return { scaleX: sx, scaleY: sy, offsetX: ox, offsetY: oy };
}

function resolveRelativeAssetPath(manifestPath: string, relativeFile: string): string {
  if (relativeFile.startsWith('/')) return relativeFile;
  const dir = manifestPath.slice(0, manifestPath.lastIndexOf('/') + 1);
  return `${dir}${relativeFile}`;
}

export interface HydrateMapMaterialsOptions extends TextureStreamCapabilities {
  maxAniso: number;
  signal?: AbortSignal;
  isFoliage?: boolean;
  onHydrationBatch?: () => void;
}

interface ResolvedMaterialBinding {
  manifestPath: string;
  matDef: Cs2goManifestMaterialDef;
  texDef: Cs2goManifestTextureDef | null;
  texHash: string | null;
}

interface PendingTextureTarget {
  mat: THREE.MeshStandardMaterial;
  tint: [number, number, number];
  uv: { scaleX: number; scaleY: number; offsetX: number; offsetY: number };
  isGlass: boolean;
  isWater: boolean;
  isFoliage: boolean;
}

/**
 * Hydrates stripped CS2GO GLB materials from external `*-environment/source.json`,
 * `*-common-complex/source.json`, `*-glass/source.json`, `*-foliage/source.json`, etc.
 *
 * Pass 1 (immediate): Applies per-material reflectivity albedo, roughness/metalness, and glass/water
 * translucency so no untextured white/grey surfaces ever flash on screen.
 * Pass 2 (streaming): Fetches deduplicated texture binaries with bounded concurrency (6), builds
 * GPU CompressedTexture (BC7/BC1) or WebGL2 mipmap-complete RGBA8 DataTexture, and attaches to all
 * matching materials. All created textures are tracked on `root.userData.hydratedTextures` for disposal.
 */
export async function hydrateCs2goMapMaterials(
  root: THREE.Object3D,
  manifestPaths: readonly string[],
  opts: HydrateMapMaterialsOptions
): Promise<{ matchedMaterials: number; streamedTextures: number }> {
  if (!manifestPaths.length || opts.signal?.aborted) {
    return { matchedMaterials: 0, streamedTextures: 0 };
  }

  const manifests = await Promise.all(
    manifestPaths.map(async (manifestPath) => {
      try {
        const res = await fetch(resolveCs2goUrl(manifestPath), { signal: opts.signal });
        if (!res.ok) return null;
        const json = (await res.json()) as Cs2goMaterialManifest;
        return { manifestPath, json };
      } catch {
        return null;
      }
    })
  );

  if (opts.signal?.aborted || !root.parent) {
    return { matchedMaterials: 0, streamedTextures: 0 };
  }

  const byName = new Map<string, ResolvedMaterialBinding>();
  for (const item of manifests) {
    const materialsRecord = item?.json?.materials;
    if (!item || !materialsRecord) continue;
    const { manifestPath, json } = item;
    const texTable = json.textures ?? {};
    for (const [matKey, matDef] of Object.entries(materialsRecord)) {
      const texHash = pickPrimaryColorTextureHash(matDef);
      const texDef = texHash ? (texTable[texHash] ?? null) : null;
      const binding: ResolvedMaterialBinding = { manifestPath, matDef, texDef, texHash };
      if (!byName.has(matKey)) {
        byName.set(matKey, binding);
      }
      if (matDef.exportedName && !byName.has(matDef.exportedName)) {
        byName.set(matDef.exportedName, binding);
      }
    }
  }

  if (byName.size === 0) {
    return { matchedMaterials: 0, streamedTextures: 0 };
  }

  const textureJobs = new Map<
    string,
    {
      assetPath: string;
      source: SelectedTextureSource;
      targets: PendingTextureTarget[];
    }
  >();

  let matchedMaterials = 0;
  const visitedMats = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const rawMat of mats) {
      if (!(rawMat instanceof THREE.MeshStandardMaterial)) continue;
      if (visitedMats.has(rawMat)) continue;
      visitedMats.add(rawMat);

      // Skip materials that already carry an embedded GLB albedo map unless foliage needs alphaTest
      if (rawMat.map && !opts.isFoliage) continue;

      const matName = rawMat.name || '';
      const binding =
        byName.get(matName) ??
        byName.get(matName.replace(/_\d+$/, ''));
      if (!binding) continue;

      matchedMaterials++;
      const shader = (binding.matDef.shader ?? '').toLowerCase();
      const isGlass = shader.includes('glass') || matName.toLowerCase().includes('glass');
      const isWater = shader.includes('water');
      const isFoliage = Boolean(opts.isFoliage) || shader.includes('foliage');
      const tint = resolveMaterialTint(binding.matDef);
      const uv = resolveUvTransform(binding.matDef);

      // Immediate Pass: apply authentic PBR baseline + reflectivity color before binary texture streams
      if (isGlass) {
        rawMat.transparent = true;
        rawMat.opacity = 0.34;
        rawMat.roughness = 0.08;
        rawMat.metalness = 0.15;
        rawMat.depthWrite = false;
        rawMat.color.setRGB(0.72, 0.84, 0.92);
      } else if (isWater) {
        rawMat.transparent = true;
        rawMat.opacity = 0.74;
        rawMat.roughness = 0.12;
        rawMat.metalness = 0.1;
        rawMat.color.setRGB(0.24, 0.44, 0.54);
      } else {
        const refl = binding.texDef?.reflectivity;
        if (!rawMat.map && refl && refl.length >= 3) {
          // Convert linear-ish reflectivity into pleasing immediate provisional albedo
          const r = Math.min(1, Math.max(0.06, Math.pow(Math.max(0, refl[0]), 0.65) * tint[0]));
          const g = Math.min(1, Math.max(0.06, Math.pow(Math.max(0, refl[1]), 0.65) * tint[1]));
          const b = Math.min(1, Math.max(0.06, Math.pow(Math.max(0, refl[2]), 0.65) * tint[2]));
          rawMat.color.setRGB(r, g, b);
        }
        const metalness =
          binding.matDef.FloatParams?.g_flMetalness ??
          binding.matDef.VectorParams?.TextureMetalness1?.[0] ??
          0.04;
        rawMat.metalness = Math.max(0, Math.min(0.8, metalness));
        rawMat.roughness = shader.includes('environment') ? 0.82 : 0.68;
        if (isFoliage) {
          rawMat.alphaTest = 0.42;
          rawMat.side = THREE.DoubleSide;
          rawMat.transparent = false;
        }
      }
      rawMat.needsUpdate = true;

      if (rawMat.map) continue;

      const source = selectTextureStreamSource(binding.texDef, opts);
      if (!source) continue;

      const assetPath = resolveRelativeAssetPath(binding.manifestPath, source.file);
      let job = textureJobs.get(assetPath);
      if (!job) {
        job = { assetPath, source, targets: [] };
        textureJobs.set(assetPath, job);
      }
      job.targets.push({ mat: rawMat, tint, uv, isGlass, isWater, isFoliage });
    }
  });

  if (textureJobs.size === 0 || opts.signal?.aborted) {
    opts.onHydrationBatch?.();
    return { matchedMaterials, streamedTextures: 0 };
  }

  // Prioritize textures used by the most materials first (walls, floors, roofs hydrate immediately!)
  const sortedJobs = Array.from(textureJobs.values()).sort(
    (a, b) => b.targets.length - a.targets.length
  );

  const trackedTextures: THREE.Texture[] = Array.isArray(root.userData.hydratedTextures)
    ? (root.userData.hydratedTextures as THREE.Texture[])
    : [];
  root.userData.hydratedTextures = trackedTextures;

  let streamedTextures = 0;
  let nextIdx = 0;
  const CONCURRENCY = 6;

  const buildThreeTexture = (
    rawBytes: Uint8Array,
    source: SelectedTextureSource
  ): THREE.Texture | null => {
    if (source.kind === 'compressed') {
      const mips = sliceCompressedMips(rawBytes, source.mips);
      if (!mips.length) return null;
      const fmt =
        source.format === 'BC7'
          ? THREE.RGBA_BPTC_Format
          : THREE.RGB_S3TC_DXT1_Format;
      const tex = new THREE.CompressedTexture(
        mips as unknown as THREE.CompressedTextureMipmap[],
        mips[0].width,
        mips[0].height,
        fmt
      );
      tex.colorSpace = source.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.flipY = false;
      tex.minFilter = mips.length > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = opts.maxAniso;
      tex.needsUpdate = true;
      return tex;
    }

    const mip = sliceRgba8Mip(rawBytes, source.mips, source.maxDim);
    if (!mip) return null;
    const tex = new THREE.DataTexture(mip.data, mip.width, mip.height, THREE.RGBAFormat);
    tex.colorSpace = source.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.flipY = false;
    // CRITICAL WebGL2 invariant: generate full mip pyramid down to 1x1 so textures are never incomplete/black
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = opts.maxAniso;
    tex.needsUpdate = true;
    return tex;
  };

  const worker = async (): Promise<void> => {
    while (!opts.signal?.aborted) {
      const idx = nextIdx++;
      if (idx >= sortedJobs.length) return;
      const job = sortedJobs[idx];
      try {
        const ab = await fetchGzipped(resolveCs2goUrl(job.assetPath), { signal: opts.signal });
        if (opts.signal?.aborted || !root.parent) return;
        const baseTex = buildThreeTexture(new Uint8Array(ab), job.source);
        if (!baseTex) continue;
        trackedTextures.push(baseTex);
        streamedTextures++;

        for (const target of job.targets) {
          const needsCustomUv =
            Math.abs(target.uv.scaleX - 1) > 1e-3 ||
            Math.abs(target.uv.scaleY - 1) > 1e-3 ||
            Math.abs(target.uv.offsetX) > 1e-3 ||
            Math.abs(target.uv.offsetY) > 1e-3;
          let matTex = baseTex;
          if (needsCustomUv) {
            matTex = baseTex.clone();
            matTex.repeat.set(target.uv.scaleX, target.uv.scaleY);
            matTex.offset.set(target.uv.offsetX, target.uv.offsetY);
            matTex.needsUpdate = true;
            trackedTextures.push(matTex);
          }

          target.mat.map = matTex;
          if (target.isGlass) {
            target.mat.opacity = 0.42;
            target.mat.color.setRGB(1, 1, 1);
          } else if (target.isWater) {
            target.mat.opacity = 0.78;
            target.mat.color.setRGB(0.82, 0.92, 0.98);
          } else {
            target.mat.color.setRGB(target.tint[0], target.tint[1], target.tint[2]);
          }
          if (target.isFoliage) {
            target.mat.alphaTest = 0.42;
            target.mat.side = THREE.DoubleSide;
          }
          target.mat.needsUpdate = true;
        }
      } catch {
        // Non-fatal: provisional reflectivity albedo remains active on material
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, sortedJobs.length) }, () => worker()));
  if (!opts.signal?.aborted && root.parent) {
    opts.onHydrationBatch?.();
  }
  return { matchedMaterials, streamedTextures };
}
