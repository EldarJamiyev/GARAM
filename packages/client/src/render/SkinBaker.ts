import * as THREE from 'three';
import { fetchCs2goAsset, resolveCs2goUrl } from './CS2GoAssetCatalog.js';

export interface SkinCatalogEntry {
  id: string;
  weapon: number;
  paint: number;
  name: string;
  rarity: string;
  body: 'hd' | 'legacy';
  image?: string;
}

export interface StickerSlotPlacement {
  slot: 0 | 1 | 2 | 3 | 4;
  stickerId: string;
  u: number;
  v: number;
  rotationDeg: number;
  scale?: number;
  scrape: number;
}

export interface SkinSelection {
  id: string;
  wear: number;
  seed: number;
  stickers?: ReadonlyArray<StickerSlotPlacement>;
  nameTag?: string;
}

export interface BakedSkinResult {
  key: string;
  id: string;
  name: string;
  rarity: string;
  condition: WearConditionLabel;
  wear: number;
  seed: number;
  backend: 'webgpu' | 'webgl2-procedural';
  accentHex: string;
  roughnessScalar: number;
  metalnessScalar: number;
  albedoMap: THREE.Texture | null;
  dispose: () => void;
}

export type WearConditionLabel =
  | 'Factory New'
  | 'Minimal Wear'
  | 'Field-Tested'
  | 'Well-Worn'
  | 'Battle-Scarred';

export const SKIN_RARITY_COLORS: Readonly<Record<string, string>> = {
  'Consumer Grade': '#b0c3d9',
  'Industrial Grade': '#5e98d9',
  'Mil-Spec Grade': '#4b69ff',
  Restricted: '#8847ff',
  Classified: '#d32ce6',
  Covert: '#eb4b4b',
  Contraband: '#e4ae39',
  Extraordinary: '#e4ae39',
};

const RARITY_PALETTES: Readonly<Record<string, [string, string, string]>> = {
  'Consumer Grade': ['#64748b', '#94a3b8', '#475569'],
  'Industrial Grade': ['#334155', '#5e98d9', '#1e293b'],
  'Mil-Spec Grade': ['#1d4ed8', '#3b82f6', '#0f172a'],
  Restricted: ['#6d28d9', '#a855f7', '#1e1b4b'],
  Classified: ['#be185d', '#e879f9', '#3b0764'],
  Covert: ['#b91c1c', '#f59e0b', '#1c1917'],
  Contraband: ['#b45309', '#fbbf24', '#18181b'],
};

const BUILTIN_SKIN_PRESETS: SkinCatalogEntry[] = [
  { id: '30_1462', weapon: 15, paint: 1462, name: 'Sultan', rarity: 'Mil-Spec Grade', body: 'hd' },
  { id: '36_1455', weapon: 13, paint: 1455, name: 'Lotus Imprint', rarity: 'Restricted', body: 'hd' },
  { id: '17_1454', weapon: 26, paint: 1454, name: 'Arabesque Mosaic', rarity: 'Classified', body: 'hd' },
  { id: 'garam_crimson_asiimov', weapon: 7, paint: 279, name: 'Sovereign Crimson', rarity: 'Covert', body: 'hd' },
  { id: 'garam_hyper_howl', weapon: 16, paint: 309, name: 'Solar Contraband', rarity: 'Contraband', body: 'hd' },
];

export function wearConditionLabel(wear: number): WearConditionLabel {
  const w = Math.max(0, Math.min(1, Number.isFinite(wear) ? wear : 0.01));
  if (w < 0.07) return 'Factory New';
  if (w < 0.15) return 'Minimal Wear';
  if (w < 0.38) return 'Field-Tested';
  if (w < 0.45) return 'Well-Worn';
  return 'Battle-Scarred';
}

export function sanitizeNameTag(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 20);
}

export function sanitizeSkinSelection(raw?: Partial<SkinSelection> | null): SkinSelection {
  const seenSlots = new Set<number>();
  const stickers: StickerSlotPlacement[] = [];
  if (Array.isArray(raw?.stickers)) {
    for (const s of raw!.stickers!) {
      if (!s || typeof s.stickerId !== 'string' || !s.stickerId.trim()) continue;
      const slot = Math.max(0, Math.min(4, Math.trunc(Number(s.slot) || 0))) as 0 | 1 | 2 | 3 | 4;
      if (seenSlots.has(slot)) continue;
      seenSlots.add(slot);
      stickers.push({
        slot,
        stickerId: s.stickerId.trim().slice(0, 48),
        u: Number.isFinite(s.u) ? Math.max(0, Math.min(1, s.u)) : 0.2 + slot * 0.15,
        v: Number.isFinite(s.v) ? Math.max(0, Math.min(1, s.v)) : 0.5,
        rotationDeg: Number.isFinite(s.rotationDeg) ? Math.max(-180, Math.min(180, s.rotationDeg)) : 0,
        scale: Number.isFinite(s.scale) ? Math.max(0.5, Math.min(1.6, s.scale!)) : 1.0,
        scrape: Number.isFinite(s.scrape) ? Math.max(0, Math.min(1, s.scrape)) : 0,
      });
      if (stickers.length >= 5) break;
    }
  }
  const nameTag = sanitizeNameTag(raw?.nameTag);
  return {
    id: typeof raw?.id === 'string' ? raw.id : '',
    wear: Number.isFinite(raw?.wear) ? Math.max(0, Math.min(1, raw!.wear!)) : 0.01,
    seed: Number.isFinite(raw?.seed) ? Math.max(0, Math.min(1000, Math.round(raw!.seed!))) : 1,
    ...(stickers.length > 0 ? { stickers } : {}),
    ...(nameTag ? { nameTag } : {}),
  };
}

/**
 * CS2 shuffled Park-Miller PRNG stream (ported from cs2go skin-paint.ts).
 * Deterministic across WebGPU and WebGL2 fallbacks for a given finish seed.
 */
export function parkMillerStream(seed: number): () => number {
  let state = Math.max(1, Math.abs(Math.trunc(seed)));
  const table: number[] = [];
  const next = (): number => {
    state = (state * 16807) % 2147483647;
    return state;
  };
  for (let i = 39; i >= 0; i--) {
    const val = next();
    if (i < 32) table[i] = val;
  }
  let previous = table[0];
  return () => {
    const index = Math.floor(previous / 67108864);
    previous = table[index];
    table[index] = next();
    return previous / 2147483647;
  };
}

interface OriginalMaterialMaps {
  map: THREE.Texture | null;
  roughness: number;
  metalness: number;
  color: THREE.Color;
}

const originalMaterialCache = new WeakMap<THREE.MeshStandardMaterial, OriginalMaterialMaps>();

interface RawPaintPass {
  textures?: Record<string, string>;
  variables?: Record<string, unknown>;
}
interface RawPaintJson {
  targets?: Array<{ passes?: RawPaintPass[] }>;
}

const paintJsonCache = new Map<string, RawPaintJson | null>();
const rgbaTexCache = new Map<string, Promise<{ width: number; height: number; data: Uint8Array } | null>>();

function rgbFloatToHex(arr: unknown): string | null {
  if (!Array.isArray(arr) || arr.length < 3) return null;
  const to255 = (v: number) => Math.max(0, Math.min(255, Math.round(Math.pow(Math.max(0, v), 1 / 2.2) * 255)));
  const r = to255(Number(arr[0]) || 0);
  const g = to255(Number(arr[1]) || 0);
  const b = to255(Number(arr[2]) || 0);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

async function fetchPaintJson(skinId: string): Promise<RawPaintJson | null> {
  if (!skinId || skinId.startsWith('garam_')) return null;
  if (paintJsonCache.has(skinId)) return paintJsonCache.get(skinId) ?? null;
  if (typeof fetch !== 'function' || typeof window === 'undefined') return null;
  try {
    const resp = await fetchCs2goAsset(`/skins/paints/${skinId}.json`);
    const data = resp.ok ? ((await resp.json()) as RawPaintJson) : null;
    paintJsonCache.set(skinId, data);
    return data;
  } catch {
    paintJsonCache.set(skinId, null);
    return null;
  }
}

function fetchDecodedRgbaGz(assetPath: string): Promise<{ width: number; height: number; data: Uint8Array } | null> {
  if (!assetPath || typeof fetch !== 'function' || typeof window === 'undefined') return Promise.resolve(null);
  const existing = rgbaTexCache.get(assetPath);
  if (existing) return existing;
  const task = (async () => {
    try {
      const resp = await fetchCs2goAsset(assetPath);
      if (!resp.ok) return null;
      let rawBytes: Uint8Array;
      if (assetPath.endsWith('.gz') && typeof DecompressionStream !== 'undefined' && resp.body) {
        const ds = new DecompressionStream('gzip');
        const decompressed = await new Response(resp.body.pipeThrough(ds)).arrayBuffer();
        rawBytes = new Uint8Array(decompressed);
      } else {
        rawBytes = new Uint8Array(await resp.arrayBuffer());
      }
      if (rawBytes.byteLength < 12) return null;
      const view = new DataView(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength);
      const width = view.getUint32(0, true);
      const height = view.getUint32(4, true);
      const expected = width * height * 4;
      if (width <= 0 || height <= 0 || width > 4096 || height > 4096 || rawBytes.byteLength < 8 + expected) {
        return null;
      }
      return { width, height, data: rawBytes.subarray(8, 8 + expected) };
    } catch {
      return null;
    }
  })();
  if (rgbaTexCache.size > 40) rgbaTexCache.clear();
  rgbaTexCache.set(assetPath, task);
  return task;
}

export class SkinBaker {
  private static instance: SkinBaker | null = null;
  private catalogPromise: Promise<SkinCatalogEntry[]> | null = null;
  private catalogItems: SkinCatalogEntry[] = [...BUILTIN_SKIN_PRESETS];
  private wgslCache = new Map<string, string | null>();
  private bakedCache = new Map<string, BakedSkinResult>();
  private webGpuTested = false;
  private webGpuAvailable = false;

  public static getInstance(): SkinBaker {
    if (!SkinBaker.instance) SkinBaker.instance = new SkinBaker();
    return SkinBaker.instance;
  }

  public supportsWebGpu(): boolean {
    return typeof navigator !== 'undefined' && Boolean((navigator as { gpu?: unknown }).gpu);
  }

  private async probeWebGpuDevice(): Promise<boolean> {
    if (this.webGpuTested) return this.webGpuAvailable;
    this.webGpuTested = true;
    try {
      const gpu = (navigator as unknown as { gpu?: { requestAdapter: () => Promise<{ requestDevice: () => Promise<unknown> } | null> } }).gpu;
      if (!gpu) return false;
      const adapter = await gpu.requestAdapter();
      if (!adapter) return false;
      const dev = await adapter.requestDevice();
      this.webGpuAvailable = Boolean(dev);
    } catch {
      this.webGpuAvailable = false;
    }
    return this.webGpuAvailable;
  }

  public async loadCatalog(): Promise<SkinCatalogEntry[]> {
    if (this.catalogPromise) return this.catalogPromise;
    if (typeof fetch !== 'function' || typeof window === 'undefined') {
      return this.catalogItems;
    }
    this.catalogPromise = fetchCs2goAsset('/skins/catalog.json')
      .then(async (r) => {
        if (!r.ok) return this.catalogItems;
        const json = (await r.json()) as SkinCatalogEntry[];
        if (Array.isArray(json) && json.length > 0) {
          this.catalogItems = [...BUILTIN_SKIN_PRESETS, ...json];
        }
        return this.catalogItems;
      })
      .catch(() => this.catalogItems);
    return this.catalogPromise;
  }

  public getLoadedCatalog(): SkinCatalogEntry[] {
    return this.catalogItems;
  }

  public getSkinThumbnailUrl(entry: Pick<SkinCatalogEntry, 'id' | 'image'>): string {
    return entry.image ? resolveCs2goUrl(entry.image) : resolveCs2goUrl(`/skins/thumbs/${entry.id}.webp`);
  }

  public async loadWgslShader(shaderHexId: string): Promise<string | null> {
    if (!/^[0-9a-f]{16}$/i.test(shaderHexId)) return null;
    if (this.wgslCache.has(shaderHexId)) return this.wgslCache.get(shaderHexId) ?? null;
    if (typeof fetch !== 'function' || typeof window === 'undefined') return null;
    try {
      const resp = await fetchCs2goAsset(`/skins/shaders/${shaderHexId}.wgsl`);
      const text = resp.ok ? await resp.text() : null;
      this.wgslCache.set(shaderHexId, text);
      return text;
    } catch {
      this.wgslCache.set(shaderHexId, null);
      return null;
    }
  }

  public async bakeFinish(
    rawSelection: SkinSelection,
    explicitEntry?: SkinCatalogEntry,
    wgslShaderId?: string
  ): Promise<BakedSkinResult> {
    const sel = sanitizeSkinSelection(rawSelection);
    const stickerSig = sel.stickers?.length
      ? sel.stickers
          .map((s) => `${s.slot}:${s.stickerId}@${s.u.toFixed(2)},${s.v.toFixed(2)},${s.rotationDeg.toFixed(0)},${(s.scale ?? 1).toFixed(2)},${s.scrape.toFixed(2)}`)
          .join(';')
      : '';
    const cacheKey = `${sel.id}|${sel.wear.toFixed(4)}|${sel.seed}|${stickerSig}|${sel.nameTag ?? ''}`;
    const cached = this.bakedCache.get(cacheKey);
    if (cached) return cached;

    const entry =
      explicitEntry ??
      this.catalogItems.find((c) => c.id === sel.id) ?? {
        id: sel.id || 'custom_finish',
        weapon: 7,
        paint: 0,
        name: sel.id || 'Factory Standard',
        rarity: 'Mil-Spec Grade',
        body: 'hd' as const,
      };

    let backend: BakedSkinResult['backend'] = 'webgl2-procedural';
    if (this.supportsWebGpu()) {
      const hasGpu = await this.probeWebGpuDevice();
      if (wgslShaderId) await this.loadWgslShader(wgslShaderId);
      if (hasGpu) backend = 'webgpu';
    }

    const paintData = await fetchPaintJson(entry.id);
    const pass0 = paintData?.targets?.[0]?.passes?.[0];
    const vars = pass0?.variables ?? {};
    const texMap = pass0?.textures ?? {};

    const realColors: [string, string, string, string] | null = (() => {
      const c0 = rgbFloatToHex(vars['g_vColor0']);
      const c1 = rgbFloatToHex(vars['g_vColor1']);
      const c2 = rgbFloatToHex(vars['g_vColor2']);
      const c3 = rgbFloatToHex(vars['g_vColor3']);
      if (c0 && c1 && c2) return [c0, c1, c2, c3 ?? c0];
      return null;
    })();

    let albedoMap = await this.bakeRealPaintTexture(texMap, vars, sel.wear);
    if (!albedoMap) {
      albedoMap = this.synthesizeFinishTexture(entry, sel.wear, sel.seed, realColors);
    }
    if (albedoMap && ((sel.stickers && sel.stickers.length > 0) || sel.nameTag)) {
      this.compositeStickersAndNameTag(albedoMap, sel.stickers, sel.nameTag, sel.seed);
    }

    const paintRough = typeof vars['g_flPaintRoughness'] === 'number' ? vars['g_flPaintRoughness'] : 0.28;
    const paintMetal = typeof vars['g_flPaintMetalness'] === 'number' ? vars['g_flPaintMetalness'] : 0.45;
    const condition = wearConditionLabel(sel.wear);
    const accentHex = realColors?.[0] ?? SKIN_RARITY_COLORS[entry.rarity] ?? '#3b9eff';

    const baked: BakedSkinResult = {
      key: cacheKey,
      id: entry.id,
      name: entry.name,
      rarity: entry.rarity,
      condition,
      wear: sel.wear,
      seed: sel.seed,
      backend,
      accentHex,
      roughnessScalar: Math.min(0.95, Math.max(0.12, paintRough + sel.wear * 0.55)),
      metalnessScalar: Math.max(0.05, Math.min(0.95, paintMetal - sel.wear * 0.25)),
      albedoMap,
      dispose: () => {
        albedoMap?.dispose();
        this.bakedCache.delete(cacheKey);
      },
    };

    if (this.bakedCache.size >= 16) {
      const oldestKey = this.bakedCache.keys().next().value;
      if (oldestKey) {
        this.bakedCache.get(oldestKey)?.dispose();
      }
    }
    this.bakedCache.set(cacheKey, baked);
    return baked;
  }

  private async bakeRealPaintTexture(
    texMap: Record<string, string>,
    vars: Record<string, unknown>,
    wear: number
  ): Promise<THREE.Texture | null> {
    if (typeof document === 'undefined') return null;
    const patternPath = texMap['g_tPattern'];
    const colorPath = texMap['g_tColor'];
    const [patternImg, colorImg] = await Promise.all([
      patternPath ? fetchDecodedRgbaGz(patternPath) : Promise.resolve(null),
      colorPath ? fetchDecodedRgbaGz(colorPath) : Promise.resolve(null),
    ]);
    const src = patternImg ?? colorImg;
    if (!src) return null;

    const c0 = (vars['g_vColor0'] as number[] | undefined) ?? [1, 1, 1];
    const c1 = (vars['g_vColor1'] as number[] | undefined) ?? c0;
    const c2 = (vars['g_vColor2'] as number[] | undefined) ?? c0;
    const c3 = (vars['g_vColor3'] as number[] | undefined) ?? c0;
    const isPatternTint = Boolean(patternImg && vars['g_vColor0']);

    const outSize = 512;
    const canvas = document.createElement('canvas');
    canvas.width = outSize;
    canvas.height = outSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const imgData = ctx.createImageData(outSize, outSize);
    const dst = imgData.data;

    const scale = typeof vars['g_flPatternTexCoordScale'] === 'number' && vars['g_flPatternTexCoordScale'] > 0
      ? vars['g_flPatternTexCoordScale']
      : 1.0;

    const to255 = (lin: number) => Math.max(0, Math.min(255, Math.round(Math.pow(Math.max(0, lin), 1 / 2.2) * 255)));
    const pData = src.data;
    const pw = src.width;
    const ph = src.height;

    for (let y = 0; y < outSize; y++) {
      const sy = Math.floor(((y / outSize) * scale * ph) % ph);
      for (let x = 0; x < outSize; x++) {
        const sx = Math.floor(((x / outSize) * scale * pw) % pw);
        const si = (sy * pw + sx) * 4;
        const di = (y * outSize + x) * 4;

        let r = pData[si];
        let g = pData[si + 1];
        let b = pData[si + 2];
        const a = pData[si + 3];

        if (isPatternTint) {
          // CS2 pattern mask channels blend g_vColor0..3
          const w0 = Math.max(0, 1 - (r + g + b) / 255);
          const w1 = r / 255;
          const w2 = g / 255;
          const w3 = b / 255;
          const linR = w0 * c0[0] + w1 * c1[0] + w2 * c2[0] + w3 * c3[0];
          const linG = w0 * c0[1] + w1 * c1[1] + w2 * c2[1] + w3 * c3[1];
          const linB = w0 * c0[2] + w1 * c1[2] + w2 * c2[2] + w3 * c3[2];
          r = to255(linR);
          g = to255(linG);
          b = to255(linB);
        }

        // Blend subtle AO / base weapon shading from g_tColor if available
        if (colorImg && isPatternTint) {
          const cx = Math.floor((x / outSize) * colorImg.width);
          const cy = Math.floor((y / outSize) * colorImg.height);
          const ci = (cy * colorImg.width + cx) * 4;
          const ao = 0.45 + 0.55 * ((colorImg.data[ci] + colorImg.data[ci + 1] + colorImg.data[ci + 2]) / 765);
          r = Math.min(255, Math.round(r * ao));
          g = Math.min(255, Math.round(g * ao));
          b = Math.min(255, Math.round(b * ao));
        }

        if (wear > 0.05 && ((si ^ (di >> 2)) & 31) === 0 && Math.random() < wear * 0.25) {
          r = Math.round(r * 0.72 + 70);
          g = Math.round(g * 0.72 + 70);
          b = Math.round(b * 0.72 + 72);
        }

        dst[di] = r;
        dst[di + 1] = g;
        dst[di + 2] = b;
        dst[di + 3] = a > 0 ? a : 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.flipY = false;
    tex.needsUpdate = true;
    return tex;
  }

  private synthesizeFinishTexture(
    entry: SkinCatalogEntry,
    wear: number,
    seed: number,
    realColors?: [string, string, string, string] | null
  ): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const rand = parkMillerStream(seed + entry.paint * 17 + entry.weapon * 31);
    const [primary, accent, dark] = realColors
      ? [realColors[0], realColors[1], realColors[2]]
      : (RARITY_PALETTES[entry.rarity] ?? ['#2563eb', '#38bdf8', '#0f172a']);

    const grad = ctx.createLinearGradient(0, 0, 512 * (0.5 + rand() * 0.5), 512);
    grad.addColorStop(0, dark);
    grad.addColorStop(0.45, primary);
    grad.addColorStop(0.85, accent);
    grad.addColorStop(1, dark);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Pattern-seed-driven tactical striping / geometric shards
    ctx.save();
    for (let i = 0; i < 48; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const w = 18 + rand() * 96;
      const h = 4 + rand() * 22;
      const angle = (rand() - 0.5) * Math.PI;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.globalAlpha = 0.14 + rand() * 0.28;
      ctx.fillStyle = i % 3 === 0 ? accent : i % 2 === 0 ? primary : '#f8fafc';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.restore();
    }
    ctx.restore();

    // Gunmetal wear scuffs scaled strictly by wear float [0..1]
    if (wear > 0.02) {
      const scratchCount = Math.floor(wear * 420);
      ctx.save();
      ctx.fillStyle = '#3f3f46';
      ctx.strokeStyle = '#71717a';
      for (let i = 0; i < scratchCount; i++) {
        ctx.globalAlpha = 0.08 + wear * 0.25;
        const sx = rand() * 512;
        const sy = rand() * 512;
        const len = 6 + rand() * (28 * wear);
        ctx.lineWidth = 0.7 + rand() * 1.4;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + len, sy + (rand() - 0.5) * 14);
        ctx.stroke();
      }
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  private compositeStickersAndNameTag(
    albedoMap: THREE.Texture,
    stickers: ReadonlyArray<StickerSlotPlacement> | undefined,
    nameTag: string | undefined,
    seed: number
  ): void {
    const canvas = albedoMap.image as HTMLCanvasElement | undefined;
    if (!canvas || typeof canvas.getContext !== 'function') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width || 512;
    const h = canvas.height || 512;

    if (stickers && stickers.length > 0) {
      for (const st of stickers) {
        const rand = parkMillerStream(seed * 31 + st.slot * 97 + st.stickerId.length * 13);
        const cx = st.u * w;
        const cy = st.v * h;
        const rad = Math.max(18, Math.round(30 * (st.scale ?? 1.0)));

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((st.rotationDeg * Math.PI) / 180);
        ctx.globalAlpha = Math.max(0.18, 1.0 - st.scrape * 0.78);

        // Brushed metallic esports shield emblem with subtle foil gradient (zero cartoon colors)
        const foilGrad = ctx.createLinearGradient(-rad, -rad, rad, rad);
        foilGrad.addColorStop(0.0, '#1e293b');
        foilGrad.addColorStop(0.5, '#cbd5e1');
        foilGrad.addColorStop(1.0, '#ca8a04');
        ctx.fillStyle = foilGrad;
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 2.0;

        ctx.beginPath();
        ctx.moveTo(0, -rad);
        ctx.lineTo(rad * 0.86, -rad * 0.35);
        ctx.lineTo(rad * 0.68, rad * 0.82);
        ctx.lineTo(0, rad);
        ctx.lineTo(-rad * 0.68, rad * 0.82);
        ctx.lineTo(-rad * 0.86, -rad * 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#0f172a';
        ctx.font = `800 ${Math.max(9, Math.round(rad * 0.42))}px "Barlow Condensed", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(st.stickerId.slice(0, 6).toUpperCase(), 0, 1);

        // Scrape abrasion wear peeling
        if (st.scrape > 0.04) {
          ctx.globalCompositeOperation = 'destination-out';
          const peelCount = Math.floor(st.scrape * 34);
          for (let p = 0; p < peelCount; p++) {
            const px = (rand() - 0.5) * rad * 1.8;
            const py = (rand() - 0.5) * rad * 1.8;
            ctx.beginPath();
            ctx.arc(px, py, 1.5 + rand() * (5.5 * st.scrape), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalCompositeOperation = 'source-over';
        }
        ctx.restore();
      }
    }

    if (nameTag) {
      ctx.save();
      const pw = 148;
      const ph = 24;
      const px = Math.round(w * 0.5 - pw * 0.5);
      const py = Math.round(h * 0.78);
      ctx.fillStyle = '#18181b';
      ctx.strokeStyle = '#a1a1aa';
      ctx.lineWidth = 1.5;
      ctx.fillRect(px, py, pw, ph);
      ctx.strokeRect(px, py, pw, ph);
      // Rivet pins
      ctx.fillStyle = '#d4d4d8';
      ctx.beginPath();
      ctx.arc(px + 6, py + ph * 0.5, 2, 0, Math.PI * 2);
      ctx.arc(px + pw - 6, py + ph * 0.5, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e4e4e7';
      ctx.font = '700 11px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(nameTag, px + pw * 0.5, py + ph * 0.5 + 0.5);
      ctx.restore();
    }

    albedoMap.needsUpdate = true;
  }

  public applyFinishToObject3D(root: THREE.Object3D, finish: BakedSkinResult | null): void {
    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
        // Never overwrite hand/glove skin materials or holographic optics
        const lowName = (mesh.name + ' ' + mat.name).toLowerCase();
        if (lowName.includes('arm') || lowName.includes('glove') || lowName.includes('lens')) {
          continue;
        }
        if (!originalMaterialCache.has(mat)) {
          originalMaterialCache.set(mat, {
            map: mat.map,
            roughness: mat.roughness,
            metalness: mat.metalness,
            color: mat.color.clone(),
          });
        }
        const orig = originalMaterialCache.get(mat)!;
        if (!finish || !finish.id) {
          mat.map = orig.map;
          mat.roughness = orig.roughness;
          mat.metalness = orig.metalness;
          mat.color.copy(orig.color);
          mat.needsUpdate = true;
        } else {
          if (finish.albedoMap) mat.map = finish.albedoMap;
          mat.roughness = finish.roughnessScalar;
          mat.metalness = finish.metalnessScalar;
          mat.color.setHex(0xffffff);
          mat.needsUpdate = true;
        }
      }
    });
  }
}
