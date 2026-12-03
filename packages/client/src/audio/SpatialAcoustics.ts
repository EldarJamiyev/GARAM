import * as THREE from 'three';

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
  occlusionMix?: number;
}

export type AcousticZoneKind =
  | 'open_courtyard'
  | 'stone_corridor'
  | 'concrete_bunker'
  | 'metallic_silo'
  | 'water_canal';

export interface ZoneReverbProfile {
  kind: AcousticZoneKind;
  shortSend: number;
  longSend: number;
  hfDampingHz: number;
}

export function classifyCalloutAcousticZone(callout: string): ZoneReverbProfile {
  const upper = (callout || '').toUpperCase();
  if (/CANAL|WATER|SEWER/.test(upper)) {
    return { kind: 'water_canal', shortSend: 0.24, longSend: 0.16, hfDampingHz: 6200 };
  }
  if (/SILO|VENT|LOBBY|HEAVEN|NUKE|RAMP|HUT/.test(upper)) {
    return { kind: 'metallic_silo', shortSend: 0.28, longSend: 0.19, hfDampingHz: 7800 };
  }
  if (/TUNNEL|CAVE|UNDERPASS|APARTMENTS|PALACE|OFFICE|HALL|DONUT/.test(upper)) {
    return { kind: 'concrete_bunker', shortSend: 0.34, longSend: 0.14, hfDampingHz: 4800 };
  }
  if (/SHORT|CONNECTOR|BANANA|MAIN|ARCH|DOORS/.test(upper)) {
    return { kind: 'stone_corridor', shortSend: 0.18, longSend: 0.08, hfDampingHz: 9600 };
  }
  return { kind: 'open_courtyard', shortSend: 0.05, longSend: 0.04, hfDampingHz: 16000 };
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
}

/**
 * Spatial Acoustics Engine (ported from 3kh0/cs2go SpatialAudio):
 * - 6-ray staggered enclosure probe (every 60ms) driving dual short/long room convolvers
 * - 11-ray/frame budget corner/doorway diffraction (+/-2m, +/-5m lateral bends)
 * - Protected voice flag preventing priority cues (bomb beep/defuse) from ambient eviction
 */
export class SpatialAcousticsEngine {
  public position = new THREE.Vector3();
  public native?: NativeAcoustics;
  public useNativeProbes = false;
  public obstructed?: (from: THREE.Vector3, to: THREE.Vector3) => boolean;

  private listenerProbe = -1;
  private nextProbe = 0;
  private probeIdx = 0;
  private enclosure = [false, false, false, false, false, false];
  private probeEnd = new THREE.Vector3();
  private bend = new THREE.Vector3();
  private voices = new Set<SpatialAcousticsVoice>();
  private rooms?: {
    context: AudioContext;
    output: AudioNode;
    sends: GainNode[];
    convolvers: ConvolverNode[];
  };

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

  public stepFrame(context: AudioContext, listenerPos: THREE.Vector3): void {
    this.position.copy(listenerPos);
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
      } catch {}
    };
  }
}
