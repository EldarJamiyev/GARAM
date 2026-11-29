import type { MapBlockCollider, Vec3 } from '../maps/DeCitadelData.js';
import type { SmokeOccluder } from '../physics/RaycastEngine.js';
import { hasLineOfSight } from '../physics/RaycastEngine.js';
import type { SpatialGrid } from '../physics/SpatialGrid.js';
import { BotBrain, type PerceptionConfig, type PerceptionResult } from '../simulation/BotBrain.js';

export type VisibleBodyPoint = 'head' | 'chest' | 'leftShoulder' | 'rightShoulder';

export interface MultiPointVisibilityInput {
  botEye: Vec3;
  botYaw: number;
  targetFeet: Vec3;
  targetEye: Vec3;
  targetCrouched: boolean;
  targetVel?: Vec3;
  blocks: MapBlockCollider[];
  activeSmokes: readonly SmokeOccluder[];
  spatialGrid?: SpatialGrid;
  perceptionConfig: PerceptionConfig;
  isBotMovingOrTurning?: boolean;
  isBlinded?: boolean;
  flashAlpha?: number;
  maxSightRange?: number;
}

export interface MultiPointVisibilityResult {
  visible: boolean;
  perception: PerceptionResult;
  visiblePoints: VisibleBodyPoint[];
  bestPoint: Vec3 | null;
  raycastsExecuted: number;
}

/**
 * Multi-point human-constrained visual probe:
 * Checks FOV + flash blindness first (0 raycasts if outside FOV or blinded),
 * then casts up to 4 visibility rays (head, chest, left shoulder, right shoulder)
 * ALWAYS passing live active smoke volumes to hasLineOfSight.
 */
export function evaluateMultiPointVisibility(
  input: MultiPointVisibilityInput
): MultiPointVisibilityResult {
  const {
    botEye,
    botYaw,
    targetFeet,
    targetEye,
    targetCrouched,
    blocks,
    activeSmokes,
    spatialGrid,
    perceptionConfig,
    isBotMovingOrTurning = false,
    isBlinded = false,
    flashAlpha = 0,
    maxSightRange = 68,
  } = input;

  if (isBlinded || flashAlpha >= 0.62) {
    return {
      visible: false,
      perception: {
        spotted: false,
        visionZone: 'OUTSIDE',
        offCenterDeg: 180,
        distance: Math.hypot(targetFeet.x - botEye.x, targetFeet.z - botEye.z),
        effectiveReactionMs: Infinity,
      },
      visiblePoints: [],
      bestPoint: null,
      raycastsExecuted: 0,
    };
  }

  const chestY = targetFeet.y + (targetCrouched ? 0.84 : 1.24);
  const chestPos: Vec3 = { x: targetFeet.x, y: chestY, z: targetFeet.z };

  const dx = chestPos.x - botEye.x;
  const dz = chestPos.z - botEye.z;
  const horizDist = Math.hypot(dx, dz);
  if (horizDist > maxSightRange) {
    return {
      visible: false,
      perception: {
        spotted: false,
        visionZone: 'OUTSIDE',
        offCenterDeg: 180,
        distance: horizDist,
        effectiveReactionMs: Infinity,
      },
      visiblePoints: [],
      bestPoint: null,
      raycastsExecuted: 0,
    };
  }

  // Gate on human FOV cone before issuing raycasts
  // BotBrain.evaluateVisualPerception uses +Z mesh-forward convention (atan2(dx, dz));
  // KinematicPlayerController / server bots use -Z forward (atan2(-dx, -dz)), offset by PI.
  const botMeshYaw = botYaw + Math.PI;
  const perception = BotBrain.evaluateVisualPerception(
    botMeshYaw,
    botEye,
    chestPos,
    true,
    perceptionConfig,
    isBotMovingOrTurning
  );
  if (!perception.spotted) {
    return {
      visible: false,
      perception,
      visiblePoints: [],
      bestPoint: null,
      raycastsExecuted: 0,
    };
  }

  // Compute perpendicular shoulder offset vector relative to observer sightline
  const invD = horizDist > 1e-4 ? 1 / horizDist : 0;
  const perpX = -dz * invD * 0.24;
  const perpZ = dx * invD * 0.24;
  const shoulderY = targetFeet.y + (targetCrouched ? 0.92 : 1.38);

  const probes: Array<{ name: VisibleBodyPoint; pos: Vec3 }> = [
    { name: 'chest', pos: chestPos },
    { name: 'head', pos: { x: targetEye.x, y: targetEye.y + 0.04, z: targetEye.z } },
    { name: 'leftShoulder', pos: { x: targetFeet.x + perpX, y: shoulderY, z: targetFeet.z + perpZ } },
    { name: 'rightShoulder', pos: { x: targetFeet.x - perpX, y: shoulderY, z: targetFeet.z - perpZ } },
  ];

  // Always pass live activeSmokes into hasLineOfSight (never bypass smoke occlusion)
  const smokeList = activeSmokes as SmokeOccluder[];
  const visiblePoints: VisibleBodyPoint[] = [];
  let bestPoint: Vec3 | null = null;
  let raycastsExecuted = 0;

  for (let i = 0; i < probes.length; i++) {
    raycastsExecuted++;
    if (hasLineOfSight(botEye, probes[i].pos, blocks, smokeList, spatialGrid)) {
      visiblePoints.push(probes[i].name);
      if (!bestPoint) bestPoint = probes[i].pos;
    }
  }

  if (visiblePoints.length === 0) {
    return {
      visible: false,
      perception: { ...perception, spotted: false },
      visiblePoints,
      bestPoint: null,
      raycastsExecuted,
    };
  }

  // Partial peek (shoulder-only) adds slight recognition penalty like human vision
  const partialPeekPenaltyMs = visiblePoints.length === 1 && !visiblePoints.includes('chest') ? 55 : 0;
  const flashPenaltyMs = flashAlpha > 0.15 ? Math.round(flashAlpha * 280) : 0;

  return {
    visible: true,
    perception: {
      ...perception,
      effectiveReactionMs: perception.effectiveReactionMs + partialPeekPenaltyMs + flashPenaltyMs,
    },
    visiblePoints,
    bestPoint,
    raycastsExecuted,
  };
}

export type AcousticEventKind =
  | 'footstep_run'
  | 'footstep_walk'
  | 'jump_land'
  | 'gunfire'
  | 'suppressed_gunfire'
  | 'reload'
  | 'weapon_switch'
  | 'grenade_impact'
  | 'door'
  | 'breakable'
  | 'bomb_plant'
  | 'bomb_defuse'
  | 'bomb_beep';

export interface AcousticEvent {
  id: string;
  kind: AcousticEventKind;
  sourceId: string;
  sourceTeam: 'Vanguard' | 'Syndicate' | 'Neutral';
  position: Vec3;
  timestampSec: number;
  /** Optional custom range override */
  maxRange?: number;
}

export interface AcousticHypothesis {
  sourceId: string;
  kind: AcousticEventKind;
  estimatedPosition: Vec3;
  uncertaintyRadius: number;
  confidence: number;
  timestampSec: number;
  isObjectiveCue: boolean;
}

const ACOUSTIC_RANGES: Record<AcousticEventKind, { range: number; baseConf: number; jitter: number }> = {
  footstep_run: { range: 17.5, baseConf: 0.62, jitter: 2.2 },
  footstep_walk: { range: 4.5, baseConf: 0.32, jitter: 2.6 },
  jump_land: { range: 19.0, baseConf: 0.68, jitter: 2.1 },
  gunfire: { range: 58.0, baseConf: 0.82, jitter: 3.0 },
  suppressed_gunfire: { range: 22.0, baseConf: 0.58, jitter: 3.4 },
  reload: { range: 13.5, baseConf: 0.64, jitter: 2.0 },
  weapon_switch: { range: 5.0, baseConf: 0.25, jitter: 2.5 },
  grenade_impact: { range: 26.0, baseConf: 0.70, jitter: 2.8 },
  door: { range: 22.0, baseConf: 0.68, jitter: 1.8 },
  breakable: { range: 32.0, baseConf: 0.76, jitter: 2.2 },
  bomb_plant: { range: 24.0, baseConf: 0.88, jitter: 1.4 },
  bomb_defuse: { range: 20.0, baseConf: 0.90, jitter: 1.3 },
  bomb_beep: { range: 28.0, baseConf: 0.74, jitter: 2.0 },
};

function deterministicHash01(seedStr: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/**
 * Evaluates whether a bot hears an acoustic cue and turns it into an UNCERTAIN
 * investigation hypothesis (never exact omniscient coordinates).
 */
export function evaluateAcousticPerception(
  listenerPos: Vec3,
  listenerTeam: 'Vanguard' | 'Syndicate',
  spatialAwareness: number,
  event: AcousticEvent,
  blocks: MapBlockCollider[],
  spatialGrid?: SpatialGrid
): AcousticHypothesis | null {
  if (event.sourceTeam === listenerTeam) return null;

  const spec = ACOUSTIC_RANGES[event.kind];
  const awarenessScale = 0.82 + (Math.max(0, Math.min(100, spatialAwareness)) / 100) * 0.30;
  const maxRange = (event.maxRange ?? spec.range) * awarenessScale;

  const dx = event.position.x - listenerPos.x;
  const dy = event.position.y - listenerPos.y;
  const dz = event.position.z - listenerPos.z;
  const dist = Math.hypot(dx, dy * 1.25, dz);
  if (dist > maxRange) return null;

  // Check wall occlusion (sounds pass through walls attenuated, increasing uncertainty)
  const occluded = !hasLineOfSight(
    { x: listenerPos.x, y: listenerPos.y + 1.5, z: listenerPos.z },
    { x: event.position.x, y: event.position.y + 0.8, z: event.position.z },
    blocks,
    [],
    spatialGrid
  );

  const effectiveRange = occluded ? maxRange * 0.68 : maxRange;
  if (dist > effectiveRange) return null;

  const distRatio = dist / Math.max(1, effectiveRange);
  const confidence = Math.max(
    0.12,
    Math.min(0.95, spec.baseConf * (1 - distRatio * 0.62) * (occluded ? 0.72 : 1.0))
  );

  // Uncertainty grows with distance and occlusion; exact coordinates are NEVER leaked
  const uncertaintyRadius = Math.max(
    1.0,
    spec.jitter * (0.55 + distRatio * 1.35) * (occluded ? 1.45 : 1.0) * (1.25 - (spatialAwareness / 100) * 0.45)
  );

  const angle = deterministicHash01(event.id, 17) * Math.PI * 2;
  const mag = (0.35 + deterministicHash01(event.id, 53) * 0.65) * uncertaintyRadius * 0.55;

  return {
    sourceId: event.sourceId,
    kind: event.kind,
    estimatedPosition: {
      x: event.position.x + Math.cos(angle) * mag,
      y: event.position.y,
      z: event.position.z + Math.sin(angle) * mag,
    },
    uncertaintyRadius,
    confidence,
    timestampSec: event.timestampSec,
    isObjectiveCue:
      event.kind === 'bomb_plant' || event.kind === 'bomb_defuse' || event.kind === 'bomb_beep',
  };
}

export interface TargetMemoryEntry {
  targetId: string;
  lastKnownPosition: Vec3;
  estimatedVelocity: Vec3;
  predictedPosition: Vec3;
  lastSeenTimestampSec: number;
  lastHeardTimestampSec: number;
  /** Continuous visible exposure accumulated for human reaction gating */
  visibleExposureMs: number;
  reactionThresholdMs: number;
  confidence: number;
  uncertaintyRadius: number;
  weaponThreatId?: string;
  isCurrentlyVisible: boolean;
  isObjectiveThreat: boolean;
}

/**
 * Per-bot spatial target memory store with bounded velocity extrapolation,
 * uncertainty growth over time, confidence decay, and stale pruning.
 */
export class TargetMemoryStore {
  private readonly entries = new Map<string, TargetMemoryEntry>();
  private readonly maxHorizonSec: number;
  private readonly maxAgeSec: number;

  constructor(maxHorizonSec = 2.0, maxAgeSec = 11.0) {
    this.maxHorizonSec = maxHorizonSec;
    this.maxAgeSec = maxAgeSec;
  }

  public clear(): void {
    this.entries.clear();
  }

  public recordSighting(params: {
    targetId: string;
    position: Vec3;
    velocity?: Vec3;
    simTimeSec: number;
    dtMs: number;
    reactionThresholdMs: number;
    weaponThreatId?: string;
    isObjectiveThreat?: boolean;
  }): TargetMemoryEntry {
    const prev = this.entries.get(params.targetId);
    let estVx = params.velocity?.x ?? 0;
    let estVy = params.velocity?.y ?? 0;
    let estVz = params.velocity?.z ?? 0;

    if (!params.velocity && prev) {
      const dt = Math.max(0.02, params.simTimeSec - prev.lastSeenTimestampSec);
      if (dt < 1.5) {
        estVx = Math.max(-6.5, Math.min(6.5, (params.position.x - prev.lastKnownPosition.x) / dt));
        estVy = Math.max(-4.0, Math.min(4.0, (params.position.y - prev.lastKnownPosition.y) / dt));
        estVz = Math.max(-6.5, Math.min(6.5, (params.position.z - prev.lastKnownPosition.z) / dt));
      }
    }

    const entry: TargetMemoryEntry = {
      targetId: params.targetId,
      lastKnownPosition: { ...params.position },
      estimatedVelocity: { x: estVx, y: estVy, z: estVz },
      predictedPosition: { ...params.position },
      lastSeenTimestampSec: params.simTimeSec,
      lastHeardTimestampSec: prev?.lastHeardTimestampSec ?? -999,
      visibleExposureMs: (prev?.isCurrentlyVisible ? prev.visibleExposureMs : 0) + Math.max(0, params.dtMs),
      reactionThresholdMs: prev?.isCurrentlyVisible
        ? Math.min(prev.reactionThresholdMs, params.reactionThresholdMs)
        : params.reactionThresholdMs,
      confidence: 1.0,
      uncertaintyRadius: 0.35,
      weaponThreatId: params.weaponThreatId ?? prev?.weaponThreatId,
      isCurrentlyVisible: true,
      isObjectiveThreat: params.isObjectiveThreat ?? false,
    };

    this.entries.set(params.targetId, entry);
    return entry;
  }

  public recordAcousticHypothesis(hyp: AcousticHypothesis): TargetMemoryEntry {
    const prev = this.entries.get(hyp.sourceId);
    // Do not overwrite an actively visible target with a noisier audio estimate
    if (prev && prev.isCurrentlyVisible && hyp.timestampSec - prev.lastSeenTimestampSec < 0.4) {
      prev.lastHeardTimestampSec = hyp.timestampSec;
      return prev;
    }

    const entry: TargetMemoryEntry = {
      targetId: hyp.sourceId,
      lastKnownPosition: { ...hyp.estimatedPosition },
      estimatedVelocity: { x: 0, y: 0, z: 0 },
      predictedPosition: { ...hyp.estimatedPosition },
      lastSeenTimestampSec: prev?.lastSeenTimestampSec ?? -999,
      lastHeardTimestampSec: hyp.timestampSec,
      visibleExposureMs: 0,
      reactionThresholdMs: prev?.reactionThresholdMs ?? 240,
      confidence: Math.max(prev?.confidence ?? 0, hyp.confidence),
      uncertaintyRadius: hyp.uncertaintyRadius,
      weaponThreatId: prev?.weaponThreatId,
      isCurrentlyVisible: false,
      isObjectiveThreat: hyp.isObjectiveCue || (prev?.isObjectiveThreat ?? false),
    };
    this.entries.set(hyp.sourceId, entry);
    return entry;
  }

  public markNotVisible(targetId: string): void {
    const entry = this.entries.get(targetId);
    if (!entry) return;
    entry.isCurrentlyVisible = false;
    entry.visibleExposureMs = 0;
  }

  /**
   * Advances time decay, bounded extrapolation, uncertainty expansion, and stale pruning.
   */
  public tick(simTimeSec: number, retentionSkill = 65): void {
    const retentionMult = 0.72 + (Math.max(0, Math.min(100, retentionSkill)) / 100) * 0.56;
    const effectiveMaxAge = this.maxAgeSec * retentionMult;

    for (const [id, entry] of this.entries) {
      if (entry.isCurrentlyVisible) {
        entry.predictedPosition = { ...entry.lastKnownPosition };
        continue;
      }

      const lastSignal = Math.max(entry.lastSeenTimestampSec, entry.lastHeardTimestampSec);
      const age = Math.max(0, simTimeSec - lastSignal);
      if (age > effectiveMaxAge) {
        this.entries.delete(id);
        continue;
      }

      const predT = Math.min(this.maxHorizonSec, age * 0.75);
      entry.predictedPosition = {
        x: entry.lastKnownPosition.x + entry.estimatedVelocity.x * predT,
        y: entry.lastKnownPosition.y,
        z: entry.lastKnownPosition.z + entry.estimatedVelocity.z * predT,
      };
      entry.uncertaintyRadius = Math.min(10.5, 0.5 + age * 1.15);
      entry.confidence = Math.max(0.05, Math.exp((-0.24 / retentionMult) * age));
    }
  }

  public get(targetId: string): TargetMemoryEntry | undefined {
    return this.entries.get(targetId);
  }

  public getAll(): TargetMemoryEntry[] {
    return Array.from(this.entries.values());
  }

  public getHighestConfidenceInvestigation(): TargetMemoryEntry | null {
    let best: TargetMemoryEntry | null = null;
    for (const entry of this.entries.values()) {
      if (entry.isCurrentlyVisible) continue;
      if (entry.confidence < 0.22) continue;
      if (!best || entry.confidence > best.confidence) {
        best = entry;
      }
    }
    return best;
  }

  public remove(targetId: string): void {
    this.entries.delete(targetId);
  }
}
