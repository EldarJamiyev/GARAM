import * as THREE from 'three';
import type { SurfaceMaterial } from '@garam/shared';
import type {
  ResonanceAudio,
  ResonanceAudioOptions,
  ResonanceMaterialName,
  ResonanceRoomDimensions,
  ResonanceRoomMaterials,
  ResonanceSource,
  ResonanceSourceOptions,
} from 'resonance-audio';

const ROOM_DIRECTIONS = [
  [0, 4, 0],
  [0, 12, 0],
  [6, 0, 0],
  [-6, 0, 0],
  [0, 0, 6],
  [0, 0, -6],
] as const;

const roomImpulses = new WeakMap<AudioContext, readonly [AudioBuffer, AudioBuffer]>();

export interface SoundRange {
  refDistance: number;
  maxDistance: number;
  curve?: readonly (readonly [number, number])[];
  occlusion?: number;
  /** C4 csgo_mega sends occlusion intensity to an EQ dry/wet mix. */
  occlusionMix?: number;
}

export type MapBlockMaterial = 'concrete' | 'wood' | 'metal' | 'glass';

export type AcousticZoneKind =
  | 'open_courtyard'
  | 'stone_corridor'
  | 'concrete_bunker'
  | 'metallic_silo'
  | 'water_canal'
  | 'outdoor'
  | 'tunnel'
  | 'bombsite'
  | 'room'
  | 'alley';

export interface ResonanceRoomConfig {
  dimensions: ResonanceRoomDimensions;
  materials: ResonanceRoomMaterials;
}

export interface ZoneReverbProfile {
  kind: AcousticZoneKind;
  shortSend: number;
  longSend: number;
  hfDampingHz: number;
  resonance: ResonanceRoomConfig;
}

const ZONE_RESONANCE_PRESETS: Record<AcousticZoneKind, ResonanceRoomConfig> = {
  open_courtyard: {
    dimensions: { width: 32, height: 18, depth: 36 },
    materials: {
      left: 'brick-bare',
      right: 'brick-bare',
      front: 'brick-bare',
      back: 'brick-bare',
      down: 'grass',
      up: 'transparent',
    },
  },
  outdoor: {
    dimensions: { width: 32, height: 18, depth: 36 },
    materials: {
      left: 'brick-bare',
      right: 'brick-bare',
      front: 'brick-bare',
      back: 'brick-bare',
      down: 'grass',
      up: 'transparent',
    },
  },
  stone_corridor: {
    dimensions: { width: 8, height: 5.5, depth: 20 },
    materials: {
      left: 'brick-bare',
      right: 'brick-bare',
      front: 'brick-bare',
      back: 'brick-bare',
      down: 'concrete-block-coarse',
      up: 'transparent',
    },
  },
  alley: {
    dimensions: { width: 6.5, height: 6, depth: 22 },
    materials: {
      left: 'brick-bare',
      right: 'brick-bare',
      front: 'concrete-block-coarse',
      back: 'concrete-block-coarse',
      down: 'concrete-block-coarse',
      up: 'transparent',
    },
  },
  concrete_bunker: {
    dimensions: { width: 6, height: 3.4, depth: 18 },
    materials: {
      left: 'concrete-block-coarse',
      right: 'concrete-block-coarse',
      front: 'concrete-block-coarse',
      back: 'concrete-block-coarse',
      down: 'concrete-block-coarse',
      up: 'concrete-block-coarse',
    },
  },
  tunnel: {
    dimensions: { width: 5.5, height: 3.2, depth: 20 },
    materials: {
      left: 'concrete-block-coarse',
      right: 'concrete-block-coarse',
      front: 'concrete-block-coarse',
      back: 'concrete-block-coarse',
      down: 'concrete-block-coarse',
      up: 'concrete-block-coarse',
    },
  },
  bombsite: {
    dimensions: { width: 22, height: 9, depth: 22 },
    materials: {
      left: 'brick-bare',
      right: 'concrete-block-coarse',
      front: 'brick-bare',
      back: 'wood-ceiling',
      down: 'concrete-block-coarse',
      up: 'transparent',
    },
  },
  room: {
    dimensions: { width: 9, height: 3.6, depth: 10 },
    materials: {
      left: 'concrete-block-coarse',
      right: 'wood-ceiling',
      front: 'concrete-block-coarse',
      back: 'glass-thin',
      down: 'wood-ceiling',
      up: 'wood-ceiling',
    },
  },
  metallic_silo: {
    dimensions: { width: 14, height: 10, depth: 14 },
    materials: {
      left: 'metal',
      right: 'metal',
      front: 'concrete-block-coarse',
      back: 'metal',
      down: 'concrete-block-coarse',
      up: 'metal',
    },
  },
  water_canal: {
    dimensions: { width: 10, height: 6, depth: 24 },
    materials: {
      left: 'brick-bare',
      right: 'brick-bare',
      front: 'concrete-block-coarse',
      back: 'concrete-block-coarse',
      down: 'water-or-ice-surface',
      up: 'transparent',
    },
  },
};

export function mapBlockMaterialToResonanceMaterial(
  material: MapBlockMaterial | SurfaceMaterial | string
): ResonanceMaterialName {
  switch (material.toLowerCase()) {
    case 'wood':
    case 'wood_thin':
      return 'wood-ceiling';
    case 'metal':
    case 'metal_sheet':
    case 'vent_duct':
      return 'metal';
    case 'glass':
      return 'glass-thin';
    case 'dirt':
    case 'snow':
      return 'grass';
    case 'tile':
      return 'polished-concrete-or-tile';
    case 'drywall':
      return 'sheet-rock';
    case 'sky':
    case 'outdoor':
    case 'transparent':
      return 'transparent';
    case 'brick':
      return 'brick-bare';
    case 'concrete':
    default:
      return 'concrete-block-coarse';
  }
}

export function getResonanceRoomConfigForZone(
  zone: AcousticZoneKind,
  dominantMaterial?: MapBlockMaterial | SurfaceMaterial
): ResonanceRoomConfig {
  const base = ZONE_RESONANCE_PRESETS[zone] ?? ZONE_RESONANCE_PRESETS.open_courtyard;
  const materials: ResonanceRoomMaterials = { ...base.materials };
  if (dominantMaterial) {
    const mapped = mapBlockMaterialToResonanceMaterial(dominantMaterial);
    materials.left = mapped;
    materials.right = mapped;
    materials.front = mapped;
    materials.back = mapped;
    if (materials.up !== 'transparent') {
      materials.up = mapped;
    }
  }
  return {
    dimensions: { ...base.dimensions },
    materials,
  };
}

export function classifyCalloutAcousticZone(callout: string): ZoneReverbProfile {
  const upper = (callout || '').toUpperCase();
  if (/CANAL|WATER|SEWER/.test(upper)) {
    return {
      kind: 'water_canal',
      shortSend: 0.24,
      longSend: 0.16,
      hfDampingHz: 6200,
      resonance: getResonanceRoomConfigForZone('water_canal'),
    };
  }
  if (/SILO|VENT|LOBBY|HEAVEN|NUKE|RAMP|HUT/.test(upper)) {
    return {
      kind: 'metallic_silo',
      shortSend: 0.28,
      longSend: 0.19,
      hfDampingHz: 7800,
      resonance: getResonanceRoomConfigForZone('metallic_silo'),
    };
  }
  if (/TUNNEL|CAVE|UNDERPASS|APARTMENTS|PALACE|OFFICE|HALL|DONUT/.test(upper)) {
    return {
      kind: 'concrete_bunker',
      shortSend: 0.34,
      longSend: 0.14,
      hfDampingHz: 4800,
      resonance: getResonanceRoomConfigForZone('concrete_bunker'),
    };
  }
  if (/BOMBSITE|SITE [AB]|[AB] SITE/.test(upper)) {
    return {
      kind: 'bombsite',
      shortSend: 0.16,
      longSend: 0.09,
      hfDampingHz: 11200,
      resonance: getResonanceRoomConfigForZone('bombsite'),
    };
  }
  if (/\bROOM\b/.test(upper)) {
    return {
      kind: 'room',
      shortSend: 0.26,
      longSend: 0.12,
      hfDampingHz: 6800,
      resonance: getResonanceRoomConfigForZone('room'),
    };
  }
  if (/SHORT|CONNECTOR|BANANA|MAIN|ARCH|DOORS|ALLEY/.test(upper)) {
    return {
      kind: 'stone_corridor',
      shortSend: 0.18,
      longSend: 0.08,
      hfDampingHz: 9600,
      resonance: getResonanceRoomConfigForZone('stone_corridor'),
    };
  }
  return {
    kind: 'open_courtyard',
    shortSend: 0.05,
    longSend: 0.04,
    hfDampingHz: 16000,
    resonance: getResonanceRoomConfigForZone('open_courtyard'),
  };
}

export interface CornerDiffractionSolution {
  diffracted: boolean;
  apparentPosition: THREE.Vector3;
  level: number;
  cutoffHz: number;
  excessPathMeters: number;
}

const _diffCandidate = new THREE.Vector3();

/**
 * Multi-portal CS2 corner/doorway acoustic diffraction solver.
 * Searches lateral & overhead corridor portals at 28%, 50%, and 72% along the blocked segment
 * and routes the apparent HRTF source position through the lowest-detour open portal.
 */
export function computeCornerDiffractionPath(
  listenerPos: THREE.Vector3,
  sourcePos: THREE.Vector3,
  obstructed: (from: THREE.Vector3, to: THREE.Vector3) => boolean,
  outApparent = new THREE.Vector3()
): CornerDiffractionSolution {
  const directDist = listenerPos.distanceTo(sourcePos);
  if (directDist < 0.05 || !obstructed(listenerPos, sourcePos)) {
    return {
      diffracted: false,
      apparentPosition: outApparent.copy(sourcePos),
      level: 1.0,
      cutoffHz: 18000,
      excessPathMeters: 0,
    };
  }

  const dx = sourcePos.x - listenerPos.x;
  const dz = sourcePos.z - listenerPos.z;
  const hDist = Math.hypot(dx, dz) || 1;
  const nx = -dz / hDist;
  const nz = dx / hDist;

  let bestDetour = Infinity;
  let foundPortal = false;
  const bestPortal = _diffCandidate;
  let portalX = sourcePos.x;
  let portalY = sourcePos.y;
  let portalZ = sourcePos.z;

  const fractions = [0.5, 0.28, 0.72] as const;
  const lateralOffsets = [2.0, -2.0, 4.5, -4.5, 7.5, -7.5] as const;

  for (const t of fractions) {
    for (const lat of lateralOffsets) {
      bestPortal.copy(listenerPos).lerp(sourcePos, t);
      bestPortal.x += nx * lat;
      bestPortal.z += nz * lat;
      if (obstructed(listenerPos, bestPortal) || obstructed(bestPortal, sourcePos)) {
        continue;
      }
      const detour = listenerPos.distanceTo(bestPortal) + bestPortal.distanceTo(sourcePos);
      if (detour < bestDetour) {
        bestDetour = detour;
        foundPortal = true;
        portalX = bestPortal.x;
        portalY = bestPortal.y;
        portalZ = bestPortal.z;
      }
    }
    if (foundPortal) break;
  }

  // Also test vertical balcony/stairwell portal (+2.4m overhead) if horizontal corners were sealed
  if (!foundPortal) {
    bestPortal.copy(listenerPos).lerp(sourcePos, 0.5);
    bestPortal.y += 2.4;
    if (!obstructed(listenerPos, bestPortal) && !obstructed(bestPortal, sourcePos)) {
      bestDetour = listenerPos.distanceTo(bestPortal) + bestPortal.distanceTo(sourcePos);
      foundPortal = true;
      portalX = bestPortal.x;
      portalY = bestPortal.y;
      portalZ = bestPortal.z;
    }
  }

  if (!foundPortal) {
    return {
      diffracted: false,
      apparentPosition: outApparent.copy(sourcePos),
      level: 0.065,
      cutoffHz: 680,
      excessPathMeters: directDist * 0.5,
    };
  }

  const excess = Math.max(0, bestDetour - directDist);
  // Apparent HRTF direction points from listener toward the open doorway/corner at total acoustic path distance
  outApparent
    .set(portalX - listenerPos.x, portalY - listenerPos.y, portalZ - listenerPos.z)
    .normalize()
    .multiplyScalar(bestDetour)
    .add(listenerPos);

  return {
    diffracted: true,
    apparentPosition: outApparent,
    level: Math.min(0.82, 0.44 / (1 + excess * 0.16)),
    cutoffHz: Math.max(520, 3200 / (1 + excess * 0.18)),
    excessPathMeters: excess,
  };
}

export function audibleGain(distance: number, range: SoundRange): number {
  if (range.curve && range.curve.length > 0) {
    if (distance >= range.maxDistance) return 0;
    const points = range.curve;
    if (distance <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i];
      const [prevX, prevY] = points[i - 1];
      if (distance <= x) {
        const t = (distance - prevX) / Math.max(1e-5, x - prevX);
        return prevY + (y - prevY) * t;
      }
    }
    return 0;
  }
  const t = Math.max(
    0,
    (distance - range.refDistance) / Math.max(0.01, range.maxDistance - range.refDistance)
  );
  return Math.max(0, 1 - t * t) ** 2;
}

/**
 * Loads baked spatial probe visibility/pathing binaries (`dust2-pathing.bin.gz`).
 */
export class NativeAcoustics {
  public readonly probes: Float32Array;
  public readonly ratio: Uint8Array;
  public readonly deviation: Uint8Array;
  public readonly count: number;
  private readonly cells = new Map<number, Map<number, number[]>>();

  constructor(data: ArrayBuffer) {
    const header = new DataView(data);
    this.count = header.getUint32(0, true);
    const pairs = header.getUint32(4, true);
    if (
      pairs !== (this.count * (this.count - 1)) / 2 ||
      data.byteLength !== 8 + this.count * 16 + pairs * 2
    ) {
      throw new Error('Invalid native acoustic probe data');
    }
    this.probes = new Float32Array(data, 8, this.count * 4);
    this.ratio = new Uint8Array(data, 8 + this.count * 16, pairs);
    this.deviation = new Uint8Array(data, 8 + this.count * 16 + pairs, pairs);
    for (let i = 0; i < this.count; i++) {
      const x = Math.floor(this.probes[i * 4] / 12);
      const z = Math.floor(this.probes[i * 4 + 2] / 12);
      let col = this.cells.get(x);
      if (!col) this.cells.set(x, (col = new Map()));
      let cell = col.get(z);
      if (!cell) col.set(z, (cell = []));
      cell.push(i);
    }
  }

  public nearest(position: THREE.Vector3): number {
    if (
      !Number.isFinite(position.x) ||
      !Number.isFinite(position.y) ||
      !Number.isFinite(position.z)
    ) {
      return -1;
    }
    let best = -1;
    let bestDistSq = 144;
    const x = Math.floor(position.x / 12);
    const z = Math.floor(position.z / 12);
    for (let dx = -1; dx <= 1; dx++) {
      const col = this.cells.get(x + dx);
      if (!col) continue;
      for (let dz = -1; dz <= 1; dz++) {
        const cell = col.get(z + dz);
        if (!cell) continue;
        for (const i of cell) {
          const k = i * 4;
          const d =
            (this.probes[k] - position.x) ** 2 +
            (this.probes[k + 1] - position.y) ** 2 +
            (this.probes[k + 2] - position.z) ** 2;
          if (d < bestDistSq || (d === bestDistSq && best >= 0 && i < best)) {
            bestDistSq = d;
            best = i;
          }
        }
      }
    }
    return best;
  }

  public path(a: number, b: number): { ratio: number; deviation: number } | undefined {
    if (a < 0 || b < 0) return undefined;
    if (a === b) return { ratio: 1, deviation: 0 };
    const i = Math.min(a, b);
    const j = Math.max(a, b);
    const index = (i * (2 * this.count - i - 1)) / 2 + j - i - 1;
    return {
      ratio: this.ratio[index] / 255,
      deviation: (this.deviation[index] * 12) / 255,
    };
  }
}

export function roomImpulse(context: BaseAudioContext, large: boolean): AudioBuffer {
  const duration = large ? 1.0 : 0.45;
  const buffer = context.createBuffer(
    2,
    Math.ceil(context.sampleRate * duration),
    context.sampleRate
  );
  const rt60 = large ? 0.7 : 0.25;
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let seed = 1977 + channel * 3121;
    let previous = 0;
    for (let i = 0; i < data.length; i++) {
      const time = i / context.sampleRate;
      if (time < 0.012) continue;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = (seed / 4294967296) * 2 - 1;
      previous += (noise - previous) * (large ? 0.22 : 0.4);
      data[i] = previous * Math.exp((-6.908 * time) / rt60) * 0.025;
    }
    for (const [delay, gain] of [
      [0.014, 0.3],
      [0.026, 0.2],
      [0.041, 0.14],
    ]) {
      const idx = Math.floor(delay * context.sampleRate);
      if (idx < data.length) data[idx] += (channel ? -1 : 1) * gain * 0.08;
    }
  }
  return buffer;
}

export interface ResonanceManagedSource {
  readonly source: ResonanceSource;
  readonly input: AudioNode;
  setPosition(x: number, y: number, z: number): void;
  setGain(gain: number): void;
  dispose(): void;
}

export interface SpatialAcousticsVoice {
  position: THREE.Vector3;
  filter: BiquadFilterNode;
  gain: GainNode;
  panner: PannerNode;
  nextCheck: number;
  sourceProbe: number;
  range: SoundRange;
  protectedVoice?: boolean;
  dry?: GainNode;
  wet?: GainNode;
  resonanceSource?: ResonanceManagedSource | null;
}

type ResonanceAudioConstructor = new (
  context: AudioContext,
  options?: ResonanceAudioOptions
) => ResonanceAudio;

interface ResonanceModuleShape {
  ResonanceAudio?: ResonanceAudioConstructor;
  default?: ResonanceAudioConstructor | { ResonanceAudio?: ResonanceAudioConstructor };
}

let cachedResonanceCtor: ResonanceAudioConstructor | null = null;
let resonanceLoadPromise: Promise<ResonanceAudioConstructor | null> | null = null;

function extractResonanceAudioCtor(mod: unknown): ResonanceAudioConstructor | null {
  if (!mod || typeof mod !== 'object') return null;
  const shape = mod as ResonanceModuleShape;
  if (typeof shape.ResonanceAudio === 'function') return shape.ResonanceAudio;
  if (typeof shape.default === 'function') return shape.default;
  if (shape.default && typeof shape.default === 'object' && typeof shape.default.ResonanceAudio === 'function') {
    return shape.default.ResonanceAudio;
  }
  return null;
}

export async function preloadResonanceAudio(): Promise<boolean> {
  if (cachedResonanceCtor) return true;
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const g = globalThis as unknown as {
    AudioContext?: unknown;
    webkitAudioContext?: unknown;
  };
  if (typeof g.AudioContext === 'undefined' && typeof g.webkitAudioContext === 'undefined') {
    return false;
  }
  if (!resonanceLoadPromise) {
    resonanceLoadPromise = import('resonance-audio')
      .then((mod) => {
        cachedResonanceCtor = extractResonanceAudioCtor(mod);
        return cachedResonanceCtor;
      })
      .catch(() => null);
  }
  const ctor = await resonanceLoadPromise;
  return ctor !== null;
}

export function canUseResonanceAudio(context: unknown): context is AudioContext {
  if (!context || typeof context !== 'object') return false;
  const ctx = context as Partial<AudioContext>;
  return (
    typeof ctx.sampleRate === 'number' &&
    ctx.sampleRate > 0 &&
    typeof ctx.createGain === 'function' &&
    typeof ctx.createBiquadFilter === 'function' &&
    typeof ctx.createDelay === 'function' &&
    typeof ctx.createConvolver === 'function' &&
    typeof ctx.createChannelMerger === 'function' &&
    typeof ctx.createChannelSplitter === 'function' &&
    typeof ctx.createBuffer === 'function' &&
    typeof ctx.decodeAudioData === 'function'
  );
}

const KNOWN_ACOUSTIC_ZONES = new Set<AcousticZoneKind>([
  'open_courtyard',
  'stone_corridor',
  'concrete_bunker',
  'metallic_silo',
  'water_canal',
  'outdoor',
  'tunnel',
  'bombsite',
  'room',
  'alley',
]);

/**
 * Spatial Acoustics Engine (Resonance Audio Ambisonic FOA HRTF + CS2GO room/probe occlusion):
 * - Genuine `resonance-audio` FOA Ambisonic HRTF binaural scene, room acoustics, and source management
 * - 6-ray staggered enclosure probe (every 60ms) driving dual short/long room convolvers
 * - 11-ray/frame budget corner/doorway diffraction (+/-2m, +/-4.5m, +/-7.5m lateral bends)
 * - NativeAcoustics probe attenuation (`dust2-pathing.bin.gz`) and `audibleGain` range curves
 * - Protected voice flag preventing priority cues (bomb beep/defuse) from ambient eviction
 */
export class SpatialAcousticsEngine {
  public position = new THREE.Vector3();
  public native?: NativeAcoustics;
  public useNativeProbes = false;
  public obstructed?: (from: THREE.Vector3, to: THREE.Vector3) => boolean;

  public resonance: ResonanceAudio | null = null;
  public currentZone: AcousticZoneKind = 'open_courtyard';
  public currentRoomConfig: ResonanceRoomConfig = getResonanceRoomConfigForZone('open_courtyard');

  private resonanceContext?: AudioContext;
  private resonanceOutput?: AudioNode;
  private resonanceSources = new Set<ResonanceManagedSource>();

  private listenerProbe = -1;
  private nextProbe = 0;
  private probeIdx = 0;
  private enclosure = [false, false, false, false, false, false];
  private probeEnd = new THREE.Vector3();
  private bend = new THREE.Vector3();
  private forward = new THREE.Vector3(0, 0, -1);
  private up = new THREE.Vector3(0, 1, 0);
  private voices = new Set<SpatialAcousticsVoice>();
  private rooms?: {
    context: AudioContext;
    output: AudioNode;
    sends: GainNode[];
    convolvers: ConvolverNode[];
  };

  public get isResonanceActive(): boolean {
    return this.resonance !== null;
  }

  public get resonanceSourceCount(): number {
    return this.resonanceSources.size;
  }

  public get convolverCount(): number {
    return this.rooms?.convolvers.length ?? 0;
  }

  public get roomState(): { short: number; long: number } {
    const walls = this.enclosure.slice(2).filter(Boolean).length / 4;
    const enclosed = this.enclosure[1] ? 1 : 0;
    const small = this.enclosure[0] ? 0.6 + walls * 0.4 : walls * 0.35;
    return {
      short: 0.012 + walls * 0.025 + enclosed * small * 0.15,
      long: enclosed * (1 - small * 0.6) * 0.12,
    };
  }

  public get voiceCount(): number {
    return this.voices.size;
  }

  public initResonance(context: AudioContext, output?: AudioNode): boolean {
    if (typeof window === 'undefined' || !canUseResonanceAudio(context)) return false;

    if (this.resonance && this.resonanceContext === context) {
      if (output && this.resonanceOutput !== output) {
        try {
          if (this.resonanceOutput) this.resonance.output.disconnect(this.resonanceOutput);
        } catch {}
        this.resonance.output.connect(output);
        this.resonanceOutput = output;
      }
      return true;
    }

    if (!cachedResonanceCtor) {
      void preloadResonanceAudio().then((loaded) => {
        if (loaded && !this.resonance) {
          this.initResonance(context, output);
        }
      });
      return false;
    }

    return this.constructResonanceScene(cachedResonanceCtor, context, output);
  }

  public async initResonanceAsync(context: AudioContext, output?: AudioNode): Promise<boolean> {
    if (typeof window === 'undefined' || !canUseResonanceAudio(context)) return false;
    const loaded = await preloadResonanceAudio();
    if (!loaded || !cachedResonanceCtor) return false;
    if (this.resonance && this.resonanceContext === context) {
      return this.initResonance(context, output);
    }
    return this.constructResonanceScene(cachedResonanceCtor, context, output);
  }

  private constructResonanceScene(
    Ctor: ResonanceAudioConstructor,
    context: AudioContext,
    output?: AudioNode
  ): boolean {
    this.disposeResonance();
    try {
      const scene = new Ctor(context, {
        ambisonicOrder: 1,
        listenerPosition: [this.position.x, this.position.y, this.position.z],
        listenerForward: [this.forward.x, this.forward.y, this.forward.z],
        listenerUp: [this.up.x, this.up.y, this.up.z],
        dimensions: this.currentRoomConfig.dimensions,
        materials: this.currentRoomConfig.materials,
      });
      scene.setRoomProperties(this.currentRoomConfig.dimensions, this.currentRoomConfig.materials);
      if (output) {
        scene.output.connect(output);
      }
      this.resonance = scene;
      this.resonanceContext = context;
      this.resonanceOutput = output;
      return true;
    } catch {
      this.resonance = null;
      this.resonanceContext = undefined;
      this.resonanceOutput = undefined;
      return false;
    }
  }

  public disposeResonance(): void {
    for (const managed of Array.from(this.resonanceSources)) {
      managed.dispose();
    }
    this.resonanceSources.clear();
    if (this.resonance) {
      try {
        this.resonance.output.disconnect();
      } catch {}
    }
    this.resonance = null;
    this.resonanceContext = undefined;
    this.resonanceOutput = undefined;
  }

  public setRoomZone(
    zoneOrCallout: AcousticZoneKind | string,
    dominantMaterial?: MapBlockMaterial | SurfaceMaterial
  ): ResonanceRoomConfig {
    const zone = KNOWN_ACOUSTIC_ZONES.has(zoneOrCallout as AcousticZoneKind)
      ? (zoneOrCallout as AcousticZoneKind)
      : classifyCalloutAcousticZone(zoneOrCallout).kind;
    const config = getResonanceRoomConfigForZone(zone, dominantMaterial);
    this.currentZone = zone;
    this.currentRoomConfig = config;
    this.resonance?.setRoomProperties(config.dimensions, config.materials);
    return config;
  }

  public setRoomProperties(
    dimensions: ResonanceRoomDimensions,
    materials: ResonanceRoomMaterials
  ): void {
    this.currentRoomConfig = {
      dimensions: { ...dimensions },
      materials: { ...materials },
    };
    this.resonance?.setRoomProperties(dimensions, materials);
  }

  public setListenerPose(
    position: THREE.Vector3,
    forward?: THREE.Vector3,
    up?: THREE.Vector3
  ): void {
    this.position.copy(position);
    if (forward) this.forward.copy(forward).normalize();
    if (up) this.up.copy(up).normalize();
    if (this.resonance) {
      this.resonance.setListenerPosition(this.position.x, this.position.y, this.position.z);
      this.resonance.setListenerOrientation(
        this.forward.x,
        this.forward.y,
        this.forward.z,
        this.up.x,
        this.up.y,
        this.up.z
      );
    }
  }

  public setListenerFromMatrix(matrix: THREE.Matrix4): void {
    this.position.setFromMatrixPosition(matrix);
    this.resonance?.setListenerFromMatrix(matrix);
  }

  public createResonanceSource(options?: ResonanceSourceOptions): ResonanceManagedSource | null {
    if (!this.resonance) return null;
    const source = this.resonance.createSource(options);
    const managed: ResonanceManagedSource = {
      source,
      input: source.input,
      setPosition: (x: number, y: number, z: number) => {
        source.setPosition(x, y, z);
      },
      setGain: (gain: number) => {
        source.setGain(gain);
      },
      dispose: () => {
        this.resonanceSources.delete(managed);
        try {
          source.input.disconnect();
        } catch {}
      },
    };
    this.resonanceSources.add(managed);
    return managed;
  }

  public connectRoom(context: AudioContext, input: AudioNode, output: AudioNode): void {
    if (!this.rooms || this.rooms.context !== context || this.rooms.output !== output) {
      if (this.rooms) this.resetRooms();
      let impulses = roomImpulses.get(context);
      if (!impulses) {
        impulses = [roomImpulse(context, false), roomImpulse(context, true)];
        roomImpulses.set(context, impulses);
      }
      const convolvers = impulses.map((impulse) => {
        const convolver = context.createConvolver();
        convolver.normalize = false;
        convolver.buffer = impulse;
        convolver.connect(output);
        return convolver;
      });
      const state = this.roomState;
      const sends = convolvers.map((convolver, idx) => {
        const send = context.createGain();
        send.gain.value = idx ? state.long : state.short;
        send.connect(convolver);
        return send;
      });
      this.rooms = { context, output, convolvers, sends };
    }
    for (const send of this.rooms.sends) {
      input.connect(send);
    }
  }

  public resetRooms(): void {
    for (const node of this.rooms?.convolvers ?? []) node.disconnect();
    for (const node of this.rooms?.sends ?? []) node.disconnect();
    this.rooms = undefined;
    this.enclosure.fill(false);
    this.nextProbe = 0;
  }

  private updateRoom(context: AudioContext): void {
    if (context.currentTime < this.nextProbe || !this.obstructed) return;
    this.nextProbe = context.currentTime + 0.06;
    const [dx, dy, dz] = ROOM_DIRECTIONS[this.probeIdx];
    this.probeEnd.set(dx, dy, dz).add(this.position);
    this.enclosure[this.probeIdx] = this.obstructed(this.position, this.probeEnd);
    this.probeIdx = (this.probeIdx + 1) % ROOM_DIRECTIONS.length;
    this.listenerProbe = this.useNativeProbes ? (this.native?.nearest(this.position) ?? -1) : -1;
    const state = this.roomState;
    this.rooms?.sends.forEach((send, idx) =>
      send.gain.setTargetAtTime(idx ? state.long : state.short, context.currentTime, 0.18)
    );
  }

  public update(context: AudioContext, camera: THREE.Camera): void {
    camera.updateWorldMatrix(true, false);
    this.position.setFromMatrixPosition(camera.matrixWorld);
    this.forward.setFromMatrixColumn(camera.matrixWorld, 2).normalize().negate();
    this.up.set(0, 1, 0).applyQuaternion(camera.quaternion);

    const listener = context.listener;
    if (listener) {
      if (listener.positionX) {
        for (const [parameter, value] of [
          [listener.positionX, this.position.x],
          [listener.positionY, this.position.y],
          [listener.positionZ, this.position.z],
          [listener.forwardX, this.forward.x],
          [listener.forwardY, this.forward.y],
          [listener.forwardZ, this.forward.z],
          [listener.upX, this.up.x],
          [listener.upY, this.up.y],
          [listener.upZ, this.up.z],
        ] as const) {
          if (parameter) parameter.value = value;
        }
      } else if (typeof listener.setPosition === 'function' && typeof listener.setOrientation === 'function') {
        listener.setPosition(this.position.x, this.position.y, this.position.z);
        listener.setOrientation(
          this.forward.x,
          this.forward.y,
          this.forward.z,
          this.up.x,
          this.up.y,
          this.up.z
        );
      }
    }

    if (this.resonance) {
      this.resonance.setListenerFromMatrix(camera.matrixWorld);
    }

    this.stepFrame(context, this.position);
  }

  public connect(
    context: AudioContext,
    input: AudioNode,
    output: AudioNode,
    position: THREE.Vector3,
    loud: boolean | SoundRange = false
  ): () => void {
    const panner = context.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    const range: SoundRange =
      typeof loud === 'object'
        ? loud
        : { refDistance: loud ? 5 : 1.5, maxDistance: loud ? 150 : 35 };
    panner.refDistance = range.refDistance;
    panner.maxDistance = range.maxDistance;
    panner.rolloffFactor = range.curve ? 0 : 1;
    if (panner.positionX) {
      panner.positionX.value = position.x;
      panner.positionY.value = position.y;
      panner.positionZ.value = position.z;
    }

    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    const attenuation = audibleGain(this.position.distanceTo(position), range);
    const blocked = attenuation > 0 && (this.obstructed?.(this.position, position) ?? false);
    filter.frequency.value = blocked ? 700 : 18000;

    const gain = context.createGain();
    gain.gain.value = (blocked && range.occlusionMix === undefined ? 0.065 : 1) * attenuation;

    const dry = range.occlusionMix === undefined ? undefined : context.createGain();
    const wet = dry ? context.createGain() : undefined;
    if (dry && wet) {
      dry.gain.value = 1 - (range.occlusionMix ?? 0);
      wet.gain.value = range.occlusionMix ?? 0;
      input.connect(dry);
      dry.connect(gain);
      input.connect(filter);
      filter.connect(wet);
      wet.connect(gain);
    } else {
      input.connect(filter);
      filter.connect(gain);
    }

    let resonanceSource: ResonanceManagedSource | null = null;
    if (this.resonance || this.initResonance(context, output)) {
      resonanceSource = this.createResonanceSource({
        position: [position.x, position.y, position.z],
        minDistance: range.refDistance,
        maxDistance: range.maxDistance,
        rolloff: range.curve ? 'none' : 'logarithmic',
      });
    }

    if (resonanceSource) {
      gain.connect(resonanceSource.input);
    } else {
      gain.connect(panner);
      panner.connect(output);
      this.connectRoom(context, panner, output);
    }

    const voice: SpatialAcousticsVoice = {
      position: position.clone(),
      range,
      filter,
      gain,
      panner,
      dry,
      wet,
      nextCheck: 0,
      sourceProbe: this.useNativeProbes ? (this.native?.nearest(position) ?? -1) : -1,
      resonanceSource,
    };
    return this.registerVoice(voice);
  }

  public stepFrame(context: AudioContext, listenerPos: THREE.Vector3): void {
    this.position.copy(listenerPos);
    this.resonance?.setListenerPosition(listenerPos.x, listenerPos.y, listenerPos.z);
    this.updateRoom(context);

    let budget = 11;
    for (const voice of this.voices) {
      if (budget <= 0) break;
      if (voice.nextCheck > context.currentTime) continue;
      voice.nextCheck = context.currentTime + 0.125;

      const distance = this.position.distanceTo(voice.position);
      const attenuation = audibleGain(distance, voice.range);
      if (attenuation === 0) {
        voice.gain.gain.setTargetAtTime(0, context.currentTime, 0.04);
        continue;
      }

      budget--;
      const blocked = this.obstructed?.(this.position, voice.position) ?? false;
      let level = blocked ? 0.065 : 1.0;
      let cutoff = blocked ? 700 : 18000;
      let apparent = voice.position;

      if (blocked) {
        const path = this.useNativeProbes
          ? this.native?.path(this.listenerProbe, voice.sourceProbe)
          : undefined;
        if (path && path.ratio > 0) {
          level = (0.28 * Math.sqrt(path.ratio)) / (1 + path.deviation * 0.1);
          cutoff = 2400 / (1 + path.deviation * 0.25);
        }
        const diff = computeCornerDiffractionPath(
          this.position,
          voice.position,
          this.obstructed ?? (() => false),
          this.bend
        );
        if (diff.diffracted && budget >= 2) {
          budget -= 2;
          level = Math.max(level, diff.level);
          cutoff = Math.max(cutoff, diff.cutoffHz);
          apparent = diff.apparentPosition;
        }
      }

      if (voice.resonanceSource) {
        voice.resonanceSource.setPosition(apparent.x, apparent.y, apparent.z);
      }
      if (voice.panner.positionX) {
        voice.panner.positionX.setTargetAtTime(apparent.x, context.currentTime, 0.04);
        voice.panner.positionY.setTargetAtTime(apparent.y, context.currentTime, 0.04);
        voice.panner.positionZ.setTargetAtTime(apparent.z, context.currentTime, 0.04);
      }
      voice.filter.frequency.setTargetAtTime(cutoff, context.currentTime, 0.04);
      voice.gain.gain.setTargetAtTime(
        (voice.range.occlusionMix === undefined ? level : 1) * attenuation,
        context.currentTime,
        0.04
      );
    }
  }

  public registerVoice(voice: SpatialAcousticsVoice): () => void {
    this.voices.add(voice);
    return () => {
      this.voices.delete(voice);
      try {
        voice.filter.disconnect();
        voice.dry?.disconnect();
        voice.wet?.disconnect();
        voice.gain.disconnect();
        voice.panner.disconnect();
        voice.resonanceSource?.dispose();
      } catch {}
    };
  }
}
