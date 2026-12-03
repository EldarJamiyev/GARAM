import * as THREE from 'three';
import {
  MapBlockCollider,
  AABBCollider,
  Vec3,
  SmokeOccluder,
  SpatialGrid,
  hasLineOfSight,
  resolveHorizontalAABB,
  clampHorizontalDisplacement,
  computeSpreadRayDirection,
  KINEMATICS,
  MapBounds,
  executeTacticalRaycast,
  TargetCollider,
  Ray,
  HitZone,
  SurfaceMaterial,
  MAP_REGISTRY,
  type MapId,
  NavNode,
  findNearestNavNode,
  findPathAStar,
  rollRandomStrategies,
  RoundStrategySelection,
  BotBrain,
  createAimState,
  type AimState,
  type BotFiringPolicy,
  type BotStrategyRoutes,
  TacticalBlackboard,
  CombatFootworkPhase,
  PerceptionConfig,
  PerceptionResult,
  normalizeAngleRad,
  meshYawToRaycastYaw,
  resolveBotArchetype,
  BotArchetype,
  WEAPONS,
  findBestAuthoredLineup,
  evaluateRetakeSaveDecision,
} from '@garam/shared';
import { BotEntity } from '../maps/DeCitadelMap.js';
import { settingsStore } from '../core/SettingsStore.js';
import type { RadioCommsManager } from './RadioCommsManager.js';
import type { RoundManager } from './RoundManager.js';

export interface BotMapConfig {
  navGraph: Record<string, NavNode>;
  blocks: MapBlockCollider[];
  bounds: MapBounds;
  bombsites: { A: { center: Vec3; radius: number }; B: { center: Vec3; radius: number } };
  spawnPoints: { VANGUARD_CT: Vec3; OBSIDIAN_T: Vec3 };
  vanguardHolds: readonly string[];
  syndicateExecutes: readonly string[];
  smokeChokes: readonly string[];
  postPlantFallbackNode: string;
  strategyRoutes?: BotStrategyRoutes;
}

export type BotDifficulty = 'Recruit' | 'Veteran' | 'Elite' | 'Sovereign';

interface DifficultyConfig {
  reactionTimeMs: number;
  halfFovDeg: number;
  fovealHalfFovDeg: number;
  exposureConfirmMs: number;
  peripheralPenaltyMs: number;
  distancePenaltyMsPer10m: number;
  surprisePenaltyMs: number;
  slewRateDegPerSec: number;
  maxFireErrorDeg: number;
  maxFireSpeed: number;
  trackingTauSec: number;
  burstCount: number;
  burstCooldownMs: number;
  patrolSpeed: number;
  canUseUtility: boolean;
  spreadAngleRad: number;
  hearingScale: number;
}

const DIFFICULTY_PRESETS: Record<BotDifficulty, DifficultyConfig> = {
  Recruit: {
    reactionTimeMs: 540,
    halfFovDeg: 50,
    fovealHalfFovDeg: 30,
    exposureConfirmMs: 110,
    peripheralPenaltyMs: 280,
    distancePenaltyMsPer10m: 55,
    surprisePenaltyMs: 210,
    slewRateDegPerSec: 210,
    maxFireErrorDeg: 6.5,
    maxFireSpeed: 1.1,
    trackingTauSec: 0.16,
    burstCount: 3,
    burstCooldownMs: 1150,
    patrolSpeed: 2.9,
    canUseUtility: false,
    spreadAngleRad: 0.062,
    hearingScale: 0.55,
  },
  Veteran: {
    reactionTimeMs: 350,
    halfFovDeg: 53,
    fovealHalfFovDeg: 32,
    exposureConfirmMs: 90,
    peripheralPenaltyMs: 210,
    distancePenaltyMsPer10m: 42,
    surprisePenaltyMs: 160,
    slewRateDegPerSec: 360,
    maxFireErrorDeg: 5.0,
    maxFireSpeed: 1.05,
    trackingTauSec: 0.115,
    burstCount: 4,
    burstCooldownMs: 880,
    patrolSpeed: 3.3,
    canUseUtility: true,
    spreadAngleRad: 0.036,
    hearingScale: 0.80,
  },
  Elite: {
    reactionTimeMs: 240,
    halfFovDeg: 55,
    fovealHalfFovDeg: 32,
    exposureConfirmMs: 75,
    peripheralPenaltyMs: 155,
    distancePenaltyMsPer10m: 32,
    surprisePenaltyMs: 110,
    slewRateDegPerSec: 520,
    maxFireErrorDeg: 4.0,
    maxFireSpeed: 0.95,
    trackingTauSec: 0.08,
    burstCount: 4,
    burstCooldownMs: 680,
    patrolSpeed: 3.55,
    canUseUtility: true,
    spreadAngleRad: 0.019,
    hearingScale: 0.95,
  },
  Sovereign: {
    reactionTimeMs: 180,
    halfFovDeg: 55,
    fovealHalfFovDeg: 32,
    exposureConfirmMs: 60,
    peripheralPenaltyMs: 110,
    distancePenaltyMsPer10m: 22,
    surprisePenaltyMs: 75,
    slewRateDegPerSec: 680,
    maxFireErrorDeg: 3.2,
    maxFireSpeed: 0.90,
    trackingTauSec: 0.055,
    burstCount: 5,
    burstCooldownMs: 540,
    patrolSpeed: 3.8,
    canUseUtility: true,
    spreadAngleRad: 0.009,
    hearingScale: 1.0,
  },
};

export interface SoundEvent {
  type: 'footstep' | 'gunfire' | 'suppressed_gunfire' | 'reload' | 'bomb';
  pos: THREE.Vector3;
  radius: number;
  team: 'Vanguard' | 'Syndicate';
  timestamp: number;
}

export interface BotAISystemCallbacks {
  onBotShootPlayer: (
    bot: BotEntity,
    dmg: number,
    hitZone: HitZone,
    isHeadshot: boolean,
    penetratedWalls: number,
    armorDamage?: number
  ) => void;
  onBotShootBot: (
    shooter: BotEntity,
    victim: BotEntity,
    dmg: number,
    hitZone: HitZone,
    isHeadshot: boolean,
    penetratedWalls: number,
    armorDamage?: number
  ) => void;
  onEnemySpotted?: (bot: BotEntity) => void;
  onBotSpawnTracer?: (from: THREE.Vector3, to: THREE.Vector3, weaponId?: string) => void;
  onBotSpawnDecal?: (point: THREE.Vector3, normal: THREE.Vector3, material: SurfaceMaterial) => void;
  onBotThrowUtility?: (bot: BotEntity, type: 'smoke' | 'flash' | 'molotov', target: THREE.Vector3) => void;
  onBotRadioCallout?: (bot: BotEntity, message: string) => void;
}

// Pre-allocated scratch objects for zero-GC bot AI hot loop
const _botEye = new THREE.Vector3();
const _targetEye = new THREE.Vector3();
const _aimVec = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _stepNormal = new THREE.Vector3();
const _terminalPoint = new THREE.Vector3();
const _hitNormal = new THREE.Vector3();
const _hitPoint = new THREE.Vector3();
const _otherPositionsScratch: Vec3[] = [];

const MAX_FOV_YAW_RAD = (55 * Math.PI) / 180; // ±55° forward visual cone
const MAX_FOV_PITCH_RAD = (38 * Math.PI) / 180; // 38° pitch cone

/**
 * Minimum horizontal separation (meters) strictly enforced between friendly bots'
 * assigned hold anchors at round start and during mid-round rotations.
 */
export const MIN_FRIENDLY_HOLD_SEPARATION_M = 3.0;

/**
 * Single-source-of-truth derivation of BotMapConfig from @garam/shared MAP_REGISTRY.
 * Eliminates duplicated per-map nav graphs, blocks, bombsites, and hold tables.
 */
export function getBotMapConfigForMap(mapId: MapId): BotMapConfig {
  const desc = MAP_REGISTRY[mapId];
  return {
    navGraph: desc.aiConfig.navGraph,
    blocks: desc.blocks,
    bounds: desc.bounds,
    bombsites: desc.bombsites,
    spawnPoints: desc.spawnPoints,
    vanguardHolds: desc.aiConfig.vanguardHolds,
    syndicateExecutes: desc.aiConfig.syndicateExecutes,
    smokeChokes: desc.aiConfig.smokeChokes,
    postPlantFallbackNode: desc.aiConfig.postPlantFallbackNode,
    strategyRoutes: desc.aiConfig.strategyRoutes,
  };
}

export const CS_OFFICE_BOT_MAP_CONFIG: BotMapConfig = getBotMapConfigForMap('cs_office');
export const DE_DUST2_BOT_MAP_CONFIG: BotMapConfig = getBotMapConfigForMap('de_dust2');
export const DE_NUKE_BOT_MAP_CONFIG: BotMapConfig = getBotMapConfigForMap('de_nuke');
export const DE_INFERNO_BOT_MAP_CONFIG: BotMapConfig = getBotMapConfigForMap('de_inferno');
export const FY_SNOW_BOT_MAP_CONFIG: BotMapConfig = getBotMapConfigForMap('fy_snow');

interface BotInternalState {
  botId: string;
  botName: string;
  team: 'Vanguard' | 'Syndicate';
  archetype: BotArchetype;
  weaponId: string;
  ammo: number;
  isReloading: boolean;
  reloadTimeRemaining: number;
  burstRemaining: number;
  burstShotIndex: number;
  burstTimer: number;
  // Human perception & zero-prefire tracking (staggered 20Hz LOS)
  perceptionTimer: number;
  cachedPlayerLos: boolean;
  cachedBotLos: Map<string, boolean>;
  reactionJitterMs: number;
  playerVisibleMs: number;
  playerLostSec: number;
  announcedPlayerContact: boolean;
  trackedPlayerPos: THREE.Vector3;
  hasTrackedPlayer: boolean;
  botVisibleMs: Map<string, number>;
  trackedBotPos: THREE.Vector3;
  trackedBotId: string | null;
  // Combat footwork & cover
  combatPhase: CombatFootworkPhase;
  combatPhaseTimer: number;
  strafeSign: number;
  isCrouching: boolean;
  // Flashbang blindness & anti-flash dodge
  blindTimer: number;
  antiFlashTurnTimer: number;
  antiFlashYaw: number;
  // Navigation & tactical angle-holding
  path: Vec3[];
  pathIndex: number;
  assignedHoldPos: Vec3 | null;
  role: 'entry' | 'support' | 'lurker' | 'anchor' | 'rotator';
  isLurking: boolean;
  holdAngleTimer: number;
  holdWatchYaw: number;
  hasCommittedPostPlant: boolean;
  swayPhase: number;
  // 3-Stage Unstuck steering & blockedEdges
  lastDisplacementPos: THREE.Vector3;
  stuckTimer: number;
  unstuckDuration: number;
  unstuckDir: THREE.Vector3;
  consecutiveStuckCount: number;
  blockedEdges: Map<string, number>;
  // C4 Fake-Defuse & Retake state
  hasFakeDefused: boolean;
  fakeDefuseHoldTimer: number;
  // Audio investigation & active chasing
  soundInvestigateTarget: THREE.Vector3 | null;
  soundInvestigateTimer: number;
  hasThrownSmoke: boolean;
  hasThrownFlash: boolean;
  // Orientation & kinematics
  aimState: AimState;
  targetYaw: number;
  currentYaw: number;
  currentPitch: number;
  vy: number;
}

export class BotAISystem {
  public difficulty: BotDifficulty = 'Veteran';
  public firingPolicy: BotFiringPolicy = 'combat';
  private callbacks: BotAISystemCallbacks;
  private botStates: Map<string, BotInternalState> = new Map();
  public currentStrategies: RoundStrategySelection;
  private teamBlackboards: Record<'Vanguard' | 'Syndicate', TacticalBlackboard | null> = {
    Vanguard: null,
    Syndicate: null,
  };
  private roundStartTime = performance.now();
  private lastSmokeOccluders: SmokeOccluder[] = [];
  private lastSpatialGrid?: SpatialGrid;
  private lastPlayerFeet = new THREE.Vector3();
  private hasLastPlayerFeet = false;
  private playerVelX = 0;
  private playerVelZ = 0;
  private mapConfig: BotMapConfig;

  constructor(
    callbacks: BotAISystemCallbacks,
    difficulty: BotDifficulty = 'Veteran',
    mapConfig: BotMapConfig = CS_OFFICE_BOT_MAP_CONFIG
  ) {
    this.callbacks = callbacks;
    this.difficulty = difficulty;
    this.mapConfig = mapConfig;
    this.currentStrategies = rollRandomStrategies();
  }

  public setFiringPolicy(policy: BotFiringPolicy): void {
    this.firingPolicy = policy;
  }

  public getTeamBlackboard(team: 'Vanguard' | 'Syndicate'): TacticalBlackboard | null {
    return this.teamBlackboards[team];
  }

  public setDifficulty(diff: BotDifficulty): void {
    this.difficulty = diff;
    for (const state of this.botStates.values()) {
      state.archetype = resolveBotArchetype(state.botId, state.botName, state.team, diff);
      // Reset active reaction timers so switching difficulty immediately applies fair reaction windows
      state.playerVisibleMs = 0;
      state.botVisibleMs.clear();
    }
  }

  public setMapConfig(mapConfig: BotMapConfig): void {
    this.mapConfig = mapConfig;
    this.botStates.clear();
  }

  private createBotState(
    bot: BotEntity,
    path: Vec3[],
    role: BotInternalState['role'],
    indexSeed: number,
    weaponId: string
  ): BotInternalState {
    const weaponStats = WEAPONS[weaponId] ?? WEAPONS[bot.team === 'Vanguard' ? 'vanguard-m4' : 'garam-47'];
    return {
      botId: bot.id,
      botName: bot.name,
      team: bot.team,
      archetype: resolveBotArchetype(bot.id, bot.name, bot.team, this.difficulty),
      weaponId: weaponStats.id,
      ammo: weaponStats.magCapacity,
      isReloading: false,
      reloadTimeRemaining: 0,
      burstRemaining: 0,
      burstShotIndex: 0,
      burstTimer: 0,
      perceptionTimer: 0, // Evaluate immediately on first active tick, then stagger at 20Hz
      cachedPlayerLos: false,
      cachedBotLos: new Map(),
      reactionJitterMs: BotBrain.computeGaussianJitterMs(indexSeed * 17.3 + 3.1),
      playerVisibleMs: 0,
      playerLostSec: 10,
      announcedPlayerContact: false,
      trackedPlayerPos: new THREE.Vector3(),
      hasTrackedPlayer: false,
      botVisibleMs: new Map(),
      trackedBotPos: new THREE.Vector3(),
      trackedBotId: null,
      combatPhase: 'HOLD_FIRE',
      combatPhaseTimer: 0.45,
      strafeSign: indexSeed % 2 === 0 ? 1 : -1,
      isCrouching: false,
      blindTimer: 0,
      antiFlashTurnTimer: 0,
      antiFlashYaw: bot.mesh.rotation.y,
      path,
      pathIndex: 0,
      assignedHoldPos: path.length > 0 ? { ...path[path.length - 1] } : null,
      role,
      isLurking: role === 'lurker',
      holdAngleTimer: 0,
      holdWatchYaw: bot.mesh.rotation.y,
      hasCommittedPostPlant: false,
      swayPhase: indexSeed * 1.37,
      lastDisplacementPos: bot.mesh.position.clone(),
      stuckTimer: 0,
      unstuckDuration: 0,
      unstuckDir: new THREE.Vector3(),
      consecutiveStuckCount: 0,
      blockedEdges: new Map(),
      hasFakeDefused: false,
      fakeDefuseHoldTimer: 0,
      soundInvestigateTarget: null,
      soundInvestigateTimer: 0,
      hasThrownSmoke: false,
      hasThrownFlash: false,
      aimState: createAimState(bot.mesh.rotation.y, 0),
      targetYaw: bot.mesh.rotation.y,
      currentYaw: bot.mesh.rotation.y,
      currentPitch: 0,
      vy: 0,
    };
  }

  public startNewRound(roundNumber: number, bots: BotEntity[], ctLossStreak = 0, tLossStreak = 0): void {
    this.roundStartTime = performance.now();
    this.currentStrategies = rollRandomStrategies(undefined, roundNumber);
    this.botStates.clear();
    this.hasLastPlayerFeet = false;
    this.playerVelX = 0;
    this.playerVelZ = 0;

    const synBots = bots.filter((b) => b.team === 'Syndicate');
    const vgBotsForBb = bots.filter((b) => b.team === 'Vanguard');
    if (this.mapConfig.strategyRoutes) {
      this.teamBlackboards.Vanguard = new TacticalBlackboard({
        teamId: 'Vanguard',
        roundId: roundNumber,
        seed: 1009 + roundNumber * 37,
        memberIds: vgBotsForBb.map((b) => b.id),
        routes: this.mapConfig.strategyRoutes,
      });
      this.teamBlackboards.Syndicate = new TacticalBlackboard({
        teamId: 'Syndicate',
        roundId: roundNumber,
        seed: 2027 + roundNumber * 53,
        memberIds: synBots.map((b) => b.id),
        routes: this.mapConfig.strategyRoutes,
      });
    }
    const vgBots = bots.filter((b) => b.team === 'Vanguard');

    const defaultCash = roundNumber === 1 || roundNumber === 13 ? 800 : 4800;
    const synBuys = BotBrain.evaluateTeamEconomy(
      synBots.map(() => defaultCash),
      tLossStreak,
      roundNumber,
      false
    );
    const vgBuys = BotBrain.evaluateTeamEconomy(
      vgBots.map(() => defaultCash),
      ctLossStreak,
      roundNumber,
      true
    );

    const { navGraph, blocks: mapBlocks, bombsites, vanguardHolds, syndicateExecutes, strategyRoutes } = this.mapConfig;
    const nodePos = (id: string, fallback: Vec3): Vec3 => navGraph[id]?.pos ?? fallback;

    const pickSeparatedHoldNode = (
      candidates: readonly string[],
      startIdx: number,
      usedIds: Set<string>,
      usedPositions: Vec3[],
      fallback: Vec3
    ): Vec3 => {
      const isFarEnough = (pos: Vec3, minDist: number): boolean =>
        usedPositions.every((other) => Math.hypot(pos.x - other.x, pos.z - other.z) >= minDist);

      // Pass 1: unique candidate strictly >= MIN_FRIENDLY_HOLD_SEPARATION_M from all teammates' holds
      for (let offset = 0; offset < candidates.length; offset++) {
        const id = candidates[(startIdx + offset) % candidates.length];
        const node = navGraph[id];
        if (!node || usedIds.has(id)) continue;
        if (isFarEnough(node.pos, MIN_FRIENDLY_HOLD_SEPARATION_M)) {
          usedIds.add(id);
          usedPositions.push(node.pos);
          return node.pos;
        }
      }

      // Pass 2: scan full navGraph for any well-separated hold node if the pool is small
      for (const id of Object.keys(navGraph)) {
        if (usedIds.has(id)) continue;
        const pos = navGraph[id].pos;
        if (isFarEnough(pos, MIN_FRIENDLY_HOLD_SEPARATION_M)) {
          usedIds.add(id);
          usedPositions.push(pos);
          return pos;
        }
      }

      const id = candidates[startIdx % Math.max(1, candidates.length)];
      const chosen = nodePos(id, fallback);
      usedIds.add(id);
      usedPositions.push(chosen);
      return chosen;
    };

    const toNodePool = (wps?: readonly { position: Vec3 }[]): readonly string[] => {
      if (!wps || wps.length === 0) return syndicateExecutes;
      return wps.map((wp) => findNearestNavNode(wp.position, undefined, mapBlocks, navGraph).id);
    };
    const toAnchorPool = (pts?: readonly Vec3[]): readonly string[] => {
      if (!pts || pts.length === 0) return vanguardHolds;
      return pts.map((pt) => findNearestNavNode(pt, undefined, mapBlocks, navGraph).id);
    };

    const usedSynNodes = new Set<string>();
    const usedSynPositions: Vec3[] = [];
    const longAPool = toNodePool(strategyRoutes?.lanes.longA);
    const shortAPool = toNodePool(strategyRoutes?.lanes.shortA);
    const tunnelsBPool = toNodePool(strategyRoutes?.lanes.tunnelsB);
    const midBPool = toNodePool(strategyRoutes?.lanes.midB);

    synBots.forEach((bot, index) => {
      const decision = synBuys[index];
      bot.armor = decision.buyArmor ? 100 : 0;
      bot.hasHelmet = decision.buyHelmet;
      const weaponId = decision.primaryWeaponId;
      bot.rig?.setWeapon(weaponId);

      let role: BotInternalState['role'] = 'entry';
      let rawDest: Vec3 = bombsites.A.center;
      const synPlan = this.currentStrategies.syndicate;

      if (synPlan === 'FAST_A_LONG' || synPlan === 'RUSH_A_LONG') {
        role = index === 0 ? 'entry' : index === 4 ? 'lurker' : 'support';
        const pool = index === 4 ? tunnelsBPool : longAPool;
        rawDest = pickSeparatedHoldNode(pool, index, usedSynNodes, usedSynPositions, bombsites.A.center);
      } else if (synPlan === 'A_SPLIT_EXEC' || synPlan === 'SPLIT_A_MID') {
        role = index < 2 ? 'entry' : index === 4 ? 'lurker' : 'support';
        const pool = index < 2 ? longAPool : index < 4 ? shortAPool : tunnelsBPool;
        rawDest = pickSeparatedHoldNode(pool, index, usedSynNodes, usedSynPositions, bombsites.A.center);
      } else if (synPlan === 'FAST_B_RUSH' || synPlan === 'RUSH_B_TUNNELS') {
        role = index === 0 ? 'entry' : index === 4 ? 'lurker' : 'support';
        const pool = index === 4 ? shortAPool : tunnelsBPool;
        rawDest = pickSeparatedHoldNode(pool, index, usedSynNodes, usedSynPositions, bombsites.B.center);
      } else if (synPlan === 'MID_TO_B_SPLIT') {
        role = index < 2 ? 'entry' : 'support';
        const pool = index < 2 ? tunnelsBPool : midBPool;
        rawDest = pickSeparatedHoldNode(pool, index, usedSynNodes, usedSynPositions, bombsites.B.center);
      } else if (synPlan === 'DEFAULT_MAP_CONTROL' || synPlan === 'DEFAULT_PICKS_AND_LATE_EXEC') {
        role = index === 0 ? 'entry' : index >= 3 ? 'lurker' : 'rotator';
        const pool = index === 0 ? longAPool : index <= 2 ? shortAPool : tunnelsBPool;
        rawDest = pickSeparatedHoldNode(pool, index, usedSynNodes, usedSynPositions, bombsites.A.center);
      } else {
        // FAKE_AND_ROTATE
        role = index < 2 ? 'lurker' : index === 2 ? 'entry' : 'rotator';
        const pool = index < 2 ? longAPool : tunnelsBPool;
        rawDest = pickSeparatedHoldNode(pool, index, usedSynNodes, usedSynPositions, bombsites.B.center);
      }

      const dest = this.teamBlackboards.Syndicate
        ? this.teamBlackboards.Syndicate.reserveTacticalSlot(bot.id, rawDest, navGraph, 2.6, false)
        : rawDest;

      const path = findPathAStar(
        { x: bot.mesh.position.x, y: bot.mesh.position.y, z: bot.mesh.position.z },
        dest,
        undefined,
        mapBlocks,
        navGraph
      );

      const st = this.createBotState(bot, path, role, index, weaponId);
      st.assignedHoldPos = { ...dest };
      this.botStates.set(bot.id, st);
    });

    const usedVgNodes = new Set<string>();
    const usedVgPositions: Vec3[] = [];
    const anchorsAPool = toAnchorPool(strategyRoutes?.anchors.a);
    const anchorsBPool = toAnchorPool(strategyRoutes?.anchors.b);
    const ctRotatePool = strategyRoutes?.ctRotate?.length ? toNodePool(strategyRoutes.ctRotate) : vanguardHolds;

    vgBots.forEach((bot, index) => {
      const decision = vgBuys[index];
      bot.armor = decision.buyArmor ? 100 : 0;
      bot.hasHelmet = decision.buyHelmet;
      const weaponId = decision.primaryWeaponId;
      bot.rig?.setWeapon(weaponId);

      let role: BotInternalState['role'] = 'anchor';
      let rawDest: Vec3 = bombsites.A.center;
      const vgPlan = this.currentStrategies.vanguard;

      if (vgPlan === '2A_1MID_2B' || vgPlan === 'STANDARD_2_1_2') {
        const pool = index < 2 ? anchorsAPool : index === 2 ? ctRotatePool : anchorsBPool;
        rawDest = pickSeparatedHoldNode(pool, index, usedVgNodes, usedVgPositions, bombsites.A.center);
        role = index === 2 ? 'rotator' : 'anchor';
      } else if (vgPlan === '2A_2MID_1B' || vgPlan === 'AGGRESSIVE_MID_CONTROL') {
        const pool = index < 2 ? anchorsAPool : index < 4 ? ctRotatePool : anchorsBPool;
        rawDest = pickSeparatedHoldNode(pool, index, usedVgNodes, usedVgPositions, bombsites.A.center);
        role = index >= 2 && index < 4 ? 'rotator' : 'anchor';
      } else if (vgPlan === '3A_1MID_1B' || vgPlan === 'HEAVY_A_STACK') {
        const pool = index < 3 ? anchorsAPool : index === 3 ? ctRotatePool : anchorsBPool;
        rawDest = pickSeparatedHoldNode(pool, index, usedVgNodes, usedVgPositions, bombsites.A.center);
        role = index === 3 ? 'rotator' : 'anchor';
      } else {
        // RETAKE_PASSIVE
        const pool = index < 2 ? anchorsAPool : index < 4 ? anchorsBPool : ctRotatePool;
        rawDest = pickSeparatedHoldNode(pool, index, usedVgNodes, usedVgPositions, bombsites.A.center);
        role = index % 2 === 0 ? 'rotator' : 'anchor';
      }

      const dest = this.teamBlackboards.Vanguard
        ? this.teamBlackboards.Vanguard.reserveTacticalSlot(bot.id, rawDest, navGraph, 2.6, false)
        : rawDest;

      const path = findPathAStar(
        { x: bot.mesh.position.x, y: bot.mesh.position.y, z: bot.mesh.position.z },
        dest,
        undefined,
        mapBlocks,
        navGraph
      );

      const st = this.createBotState(bot, path, role, index + 5, weaponId);
      st.assignedHoldPos = { ...dest };
      this.botStates.set(bot.id, st);
    });
  }

  public onSoundEvent(event: SoundEvent): void {
    const config = DIFFICULTY_PRESETS[this.difficulty];
    const effectiveRadius = event.radius * config.hearingScale;

    for (const state of this.botStates.values()) {
      if (state.team === event.team) continue;
      // Recruit bots ignore quiet footsteps unless very close
      if (this.difficulty === 'Recruit' && event.type === 'footstep') {
        const dist = event.pos.distanceTo(state.lastDisplacementPos);
        if (dist > 6.5) continue;
      }
      const dist = event.pos.distanceTo(state.lastDisplacementPos);
      if (dist <= effectiveRadius) {
        state.soundInvestigateTarget = event.pos.clone();
        state.soundInvestigateTimer = event.type === 'gunfire' || event.type === 'bomb' ? 4.2 : 2.6;
        // Hearing a sound alerts the bot to turn & check, never to prefire through walls
        if (state.holdAngleTimer > 0) {
          const dx = event.pos.x - state.lastDisplacementPos.x;
          const dz = event.pos.z - state.lastDisplacementPos.z;
          state.holdWatchYaw = Math.atan2(dx, dz);
        }
      }
    }
  }

  public onFlashbangExploded(flashPos: THREE.Vector3, bots: BotEntity[]): void {
    for (const bot of bots) {
      if (bot.isDead) continue;
      const state = this.botStates.get(bot.id);
      if (!state) continue;

      const botEye: Vec3 = { x: bot.mesh.position.x, y: bot.mesh.position.y + 1.68, z: bot.mesh.position.z };
      const flashVec: Vec3 = { x: flashPos.x, y: flashPos.y, z: flashPos.z };
      const dist = dist3D(botEye, flashVec);
      if (dist > 26) continue;

      // Always pass active smoke occluders + spatialGrid to preserve the deterministic smoke LOS invariant
      const hasFlashLos = hasLineOfSight(
        botEye,
        flashVec,
        this.mapConfig.blocks,
        this.lastSmokeOccluders,
        this.lastSpatialGrid
      );
      if (!hasFlashLos) continue;

      // Convert +Z meshYaw into -Z convention expected by BotBrain.calculateAntiFlashYaw
      const rayYaw = meshYawToRaycastYaw(state.currentYaw);
      const antiFlash = BotBrain.calculateAntiFlashYaw(rayYaw, flashVec, botEye);

      if (antiFlash.shouldTurn) {
        const canDodge = this.difficulty === 'Elite' || this.difficulty === 'Sovereign';
        if (canDodge && dist > 6.5) {
          // Smooth human turn-away (NO robotic instant 180° teleport) + brief partial flash
          state.antiFlashYaw = normalizeAngleRad(antiFlash.targetYaw + Math.PI);
          state.antiFlashTurnTimer = 0.45;
          state.blindTimer = Math.max(state.blindTimer, 0.55);
          this.callbacks.onBotRadioCallout?.(bot, 'Flashing! Turning away!');
        } else {
          // Full tactical flash blindness: bot cannot shoot and retreats toward cover
          const distFactor = Math.max(0.4, 1 - dist / 26);
          state.blindTimer = Math.max(state.blindTimer, 1.4 + distFactor * 1.4);
          state.playerVisibleMs = 0;
          state.botVisibleMs.clear();
          this.callbacks.onBotRadioCallout?.(bot, 'Blinded!');
        }
      } else if (dist < 7.5) {
        // Very close flashbang behind still causes brief stun/daze
        state.blindTimer = Math.max(state.blindTimer, 0.65);
      }
    }
  }

  /**
   * 3-point human visual LOS confirmation (head, upper chest, right shoulder)
   * always passing live smoke occluders and SpatialGrid.
   */
  private hasThreePointVisualLOS(
    botEye: Vec3,
    targetFeet: Vec3,
    targetEye: Vec3,
    blocks: MapBlockCollider[],
    smokeOccluders: SmokeOccluder[],
    spatialGrid?: SpatialGrid
  ): boolean {
    if (hasLineOfSight(botEye, targetEye, blocks, smokeOccluders, spatialGrid)) {
      return true;
    }
    const chestY = targetFeet.y + Math.max(0.75, (targetEye.y - targetFeet.y) * 0.74);
    if (hasLineOfSight(botEye, { x: targetFeet.x, y: chestY, z: targetFeet.z }, blocks, smokeOccluders, spatialGrid)) {
      return true;
    }
    // Check perpendicular shoulder offset so bots notice players peeking half-body around doorframes
    const dx = targetFeet.x - botEye.x;
    const dz = targetFeet.z - botEye.z;
    const len = Math.hypot(dx, dz) || 1;
    const perpX = (-dz / len) * 0.24;
    const perpZ = (dx / len) * 0.24;
    return hasLineOfSight(
      botEye,
      { x: targetFeet.x + perpX, y: chestY + 0.1, z: targetFeet.z + perpZ },
      blocks,
      smokeOccluders,
      spatialGrid
    );
  }

  private findSupportingFloorY(
    x: number,
    y: number,
    z: number,
    colliders: AABBCollider[],
    prevY = y,
    stepTolerance = KINEMATICS.STEP_HEIGHT
  ): number {
    let bestY = 0;
    const r = KINEMATICS.CAPSULE_RADIUS;
    const rSq = r * r;
    const maxAcceptY = Math.max(y, prevY) + stepTolerance;
    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (b.maxY > maxAcceptY || b.maxY <= bestY) continue;
      const cx = Math.max(b.minX, Math.min(x, b.maxX));
      const cz = Math.max(b.minZ, Math.min(z, b.maxZ));
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz <= rSq) {
        bestY = b.maxY;
      }
    }
    return bestY;
  }

  private buildPerceptionConfig(
    config: DifficultyConfig,
    arch: BotArchetype,
    reactionJitterMs: number
  ): PerceptionConfig {
    // Enforce human-realistic floor: no difficulty tier ever produces sub-human 0ms/100ms prefires
    const baseReactionMs =
      this.difficulty === 'Sovereign'
        ? Math.max(165, Math.min(config.reactionTimeMs, arch.reactionTimeMs + 25))
        : Math.max(config.reactionTimeMs, arch.reactionTimeMs);

    return {
      halfFovDeg: config.halfFovDeg,
      fovealHalfFovDeg: config.fovealHalfFovDeg,
      baseReactionMs,
      peripheralPenaltyMs: config.peripheralPenaltyMs,
      distancePenaltyMsPer10m: config.distancePenaltyMsPer10m,
      surprisePenaltyMs: config.surprisePenaltyMs,
      exposureConfirmMs: config.exposureConfirmMs,
      reactionJitterMs,
    };
  }

  private computeThreatWatchYaw(
    botPos: Vec3,
    team: 'Vanguard' | 'Syndicate',
    isBombArmed: boolean,
    bombTargetSite: 'A' | 'B' | null,
    blocks: MapBlockCollider[]
  ): number {
    // Primary expected threat origin: bomb site if armed, else opposing spawn direction
    const { navGraph, bombsites, spawnPoints } = this.mapConfig;
    const threatAnchor: Vec3 = isBombArmed
      ? bombTargetSite === 'A'
        ? bombsites.A.center
        : bombsites.B.center
      : team === 'Vanguard'
        ? spawnPoints.OBSIDIAN_T
        : spawnPoints.VANGUARD_CT;

    const currentNode = findNearestNavNode(botPos, undefined, blocks, navGraph);
    const threatYaw = Math.atan2(threatAnchor.x - botPos.x, threatAnchor.z - botPos.z);
    const eye: Vec3 = { x: botPos.x, y: botPos.y + 1.48, z: botPos.z };

    const isSightlineOpen = (meshYaw: number, probeDist = 3.0): boolean => {
      const probe: Vec3 = {
        x: eye.x + Math.sin(meshYaw) * probeDist,
        y: eye.y,
        z: eye.z + Math.cos(meshYaw) * probeDist,
      };
      return hasLineOfSight(eye, probe, blocks, this.lastSmokeOccluders, this.lastSpatialGrid);
    };

    // 1. Prefer pre-computed doorway watchAngles that have >= 3.0m clear LOS (never stare at walls)
    if (currentNode.watchAngles && currentNode.watchAngles.length > 0) {
      let bestOpenYaw: number | null = null;
      let smallestDelta = Infinity;
      for (const rawWatch of currentNode.watchAngles) {
        const meshWatchYaw = normalizeAngleRad(rawWatch + Math.PI);
        if (!isSightlineOpen(meshWatchYaw, 3.0)) continue;
        const delta = Math.abs(normalizeAngleRad(meshWatchYaw - threatYaw));
        if (delta < smallestDelta) {
          smallestDelta = delta;
          bestOpenYaw = meshWatchYaw;
        }
      }
      if (bestOpenYaw !== null) return bestOpenYaw;
    }

    // 2. Otherwise inspect open corridor neighbors toward the expected threat
    let bestNeighborYaw: number | null = null;
    let bestScore = Infinity;

    for (const neighborId of currentNode.neighbors) {
      const neighbor = navGraph[neighborId];
      if (!neighbor) continue;
      const candYaw = Math.atan2(neighbor.pos.x - botPos.x, neighbor.pos.z - botPos.z);
      if (!isSightlineOpen(candYaw, 3.0)) continue;
      const dToThreat = dist3D(neighbor.pos, threatAnchor);
      if (dToThreat < bestScore) {
        bestScore = dToThreat;
        bestNeighborYaw = candYaw;
      }
    }
    if (bestNeighborYaw !== null) return bestNeighborYaw;

    // 3. Radial fallback: pick the closest open >= 3.0m sightline to threatYaw so bots never face walls
    if (isSightlineOpen(threatYaw, 3.0)) return threatYaw;
    let bestRadialYaw = threatYaw;
    let bestRadialDelta = Infinity;
    for (let i = 0; i < 12; i++) {
      const candYaw = normalizeAngleRad(threatYaw + (i * Math.PI * 2) / 12);
      if (!isSightlineOpen(candYaw, 3.0)) continue;
      const delta = Math.abs(normalizeAngleRad(candYaw - threatYaw));
      if (delta < bestRadialDelta) {
        bestRadialDelta = delta;
        bestRadialYaw = candYaw;
      }
    }
    return bestRadialYaw;
  }

  private findNearbyCoverPos(botPos: Vec3, enemyPos: Vec3): Vec3 | null {
    const { navGraph } = this.mapConfig;
    const toEnemyX = enemyPos.x - botPos.x;
    const toEnemyZ = enemyPos.z - botPos.z;
    const enemyDist = Math.hypot(toEnemyX, toEnemyZ) || 1;
    const enemyDirX = toEnemyX / enemyDist;
    const enemyDirZ = toEnemyZ / enemyDist;

    // 1. Prioritize pre-computed retreatNodeIds from current nav node
    const currentNode = findNearestNavNode(botPos, undefined, undefined, navGraph);
    if (currentNode.retreatNodeIds && currentNode.retreatNodeIds.length > 0) {
      let bestRetreat: Vec3 | null = null;
      let bestRetreatScore = Infinity;
      for (const retreatId of currentNode.retreatNodeIds) {
        const rNode = navGraph[retreatId];
        if (!rNode || Math.abs(rNode.pos.y - botPos.y) > 1.3) continue;
        const dx = rNode.pos.x - botPos.x;
        const dz = rNode.pos.z - botPos.z;
        const dist = Math.hypot(dx, dz);
        const dotTowardEnemy = dist > 0.2 ? (dx * enemyDirX + dz * enemyDirZ) / dist : 0;
        const score = dist + Math.max(0, dotTowardEnemy) * 10.0;
        if (score < bestRetreatScore) {
          bestRetreatScore = score;
          bestRetreat = rNode.pos;
        }
      }
      if (bestRetreat) return bestRetreat;
    }

    // 2. Fallback scan across HIGH cover nav nodes
    let bestPos: Vec3 | null = null;
    let bestScore = Infinity;

    for (const key of Object.keys(navGraph)) {
      const node = navGraph[key];
      if (node.coverType !== 'HIGH') continue;
      const dx = node.pos.x - botPos.x;
      const dz = node.pos.z - botPos.z;
      const dy = Math.abs(node.pos.y - botPos.y);
      if (dy > 1.2) continue;
      const dist = Math.hypot(dx, dz);
      if (dist > 14.5) continue;

      const dotTowardEnemy = dist > 0.2 ? (dx * enemyDirX + dz * enemyDirZ) / dist : 0;
      const score = dist + Math.max(0, dotTowardEnemy) * 8.0;
      if (score < bestScore) {
        bestScore = score;
        bestPos = node.pos;
      }
    }

    return bestPos;
  }

  private applyHorizontalMovement(
    bot: BotEntity,
    state: BotInternalState,
    dirX: number,
    dirZ: number,
    desiredSpeed: number,
    dt: number,
    colliders: AABBCollider[]
  ): { speed: number; isMoving: boolean } {
    const botPos = bot.mesh.position;
    const prevX = botPos.x;
    const prevZ = botPos.z;

    // Smooth acceleration/counter-strafe braking (CS2 crisp stop)
    const targetVx = dirX * desiredSpeed;
    const targetVz = dirZ * desiredSpeed;
    const accelRate = desiredSpeed < 0.1 ? 26.0 : 16.0;
    const blend = 1 - Math.exp(-accelRate * dt);
    const nextVx = bot.vx + (targetVx - bot.vx) * blend;
    const nextVz = bot.vz + (targetVz - bot.vz) * blend;

    const resolved = resolveHorizontalAABB(
      botPos.x,
      botPos.y,
      botPos.z,
      nextVx,
      nextVz,
      dt,
      KINEMATICS.CAPSULE_RADIUS,
      state.isCrouching ? KINEMATICS.CAPSULE_HEIGHT_CROUCH : KINEMATICS.CAPSULE_HEIGHT_STAND,
      colliders,
      true,
      KINEMATICS.STEP_HEIGHT,
      this.mapConfig.bounds
    );

    // Hard physics invariant: forbid any mid-round position teleport (> maxSpeed * dt + 0.08m)
    const prevPosVec: Vec3 = { x: prevX, y: botPos.y, z: prevZ };
    const nextPosVec: Vec3 = { x: resolved.x, y: resolved.y, z: resolved.z };
    const clampedPos = clampHorizontalDisplacement(
      prevPosVec,
      nextPosVec,
      Math.max(KINEMATICS.SPEED_KNIFE, desiredSpeed),
      dt
    );

    const prevY = resolved.y;
    const floorY = this.findSupportingFloorY(clampedPos.x, prevY, clampedPos.z, colliders, prevY, KINEMATICS.STEP_HEIGHT);
    let nextY = prevY;
    if (nextY > floorY + 0.02) {
      if (nextY - floorY <= KINEMATICS.STEP_HEIGHT && state.vy <= 0) {
        // Source-style smooth step-down on ramps/stairs so bots stay grounded
        nextY = floorY;
        state.vy = 0;
      } else {
        state.vy -= KINEMATICS.GRAVITY * dt;
        const proposedY = nextY + state.vy * dt;
        // Swept check ensures falling bots never tunnel through thin 0.125m floor slabs
        const sweptFloorY = this.findSupportingFloorY(clampedPos.x, prevY, clampedPos.z, colliders, prevY, 0.25);
        const landY = Math.max(floorY, sweptFloorY);
        if (proposedY <= landY) {
          nextY = landY;
          state.vy = 0;
        } else {
          nextY = proposedY;
        }
      }
    } else {
      nextY = floorY;
      state.vy = 0;
    }

    bot.mesh.position.set(clampedPos.x, nextY, clampedPos.z);
    bot.vx = desiredSpeed < 0.1 && Math.hypot(resolved.vx, resolved.vz) < 0.25 ? 0 : resolved.vx;
    bot.vz = desiredSpeed < 0.1 && Math.hypot(resolved.vx, resolved.vz) < 0.25 ? 0 : resolved.vz;

    const resolvedSpeed = Math.hypot(bot.vx, bot.vz);
    return {
      speed: resolvedSpeed > 0.12 ? resolvedSpeed : 0,
      isMoving: resolvedSpeed > 0.12,
    };
  }

  private computeBotShotSpread(
    config: DifficultyConfig,
    skill: number,
    burstShotIndex: number,
    horizontalSpeed: number,
    isCrouching: boolean
  ): number {
    const skillSpread = Math.max(0.008, (100 - skill) * 0.00072);
    let spread = Math.max(config.spreadAngleRad * 0.85, skillSpread);
    // Progressive burst bloom (realistic recoil rise across shots 2-5)
    spread += Math.min(4, burstShotIndex) * 0.0065;
    // Movement inaccuracy penalty if firing during CQB emergency strafe
    if (horizontalSpeed > KINEMATICS.PINPOINT_ACCURACY_THRESHOLD) {
      spread += Math.min(0.045, horizontalSpeed * 0.012);
    }
    if (isCrouching) {
      spread *= 0.82;
    }
    return spread;
  }

  public update(
    bots: BotEntity[],
    dt: number,
    colliders: AABBCollider[],
    blocks: MapBlockCollider[],
    playerFeetPos: THREE.Vector3,
    playerEye: THREE.Vector3,
    smokeOccluders: SmokeOccluder[] = [],
    isBombArmed = false,
    bombTargetSite: 'A' | 'B' | null = null,
    playerHealth = 100,
    playerArmor = 100,
    playerTeam: 'Vanguard' | 'Syndicate' = 'Vanguard',
    isFreezeTime = false,
    spatialGrid?: SpatialGrid,
    playerHasHelmet = true,
    cameraForward?: THREE.Vector3,
    radioComms?: RadioCommsManager,
    roundManager?: RoundManager
  ): void {
    const clampedDt = Math.min(0.05, Math.max(0.0001, dt));
    const config = DIFFICULTY_PRESETS[this.difficulty];
    const now = performance.now();
    const roundElapsed = (now - this.roundStartTime) / 1000;
    this.lastSmokeOccluders = smokeOccluders;
    this.lastSpatialGrid = spatialGrid;

    if (roundManager) {
      roundManager.botWantsPlantId = null;
      roundManager.botWantsDefuseId = null;
    }

    // Estimate player horizontal velocity for realistic human moving-target tracking lag
    if (this.hasLastPlayerFeet) {
      const invDt = 1 / clampedDt;
      const rawVx = (playerFeetPos.x - this.lastPlayerFeet.x) * invDt;
      const rawVz = (playerFeetPos.z - this.lastPlayerFeet.z) * invDt;
      const vBlend = 1 - Math.exp(-12 * clampedDt);
      this.playerVelX += (Math.max(-9, Math.min(9, rawVx)) - this.playerVelX) * vBlend;
      this.playerVelZ += (Math.max(-9, Math.min(9, rawVz)) - this.playerVelZ) * vBlend;
    }
    this.lastPlayerFeet.copy(playerFeetPos);
    this.hasLastPlayerFeet = true;

    // Identify nearest alive Syndicate bot to retrieve dropped C4, and nearest alive Vanguard bot to defuse planted C4
    let designatedRetrieverId: string | null = null;
    if (roundManager && roundManager.c4State === 'DROPPED' && roundManager.droppedBombPosition) {
      let bestDist = Infinity;
      for (const b of bots) {
        if (b.isDead || b.team !== 'Syndicate') continue;
        const d = b.mesh.position.distanceTo(roundManager.droppedBombPosition);
        if (d < bestDist) {
          bestDist = d;
          designatedRetrieverId = b.id;
        }
      }
    }

    let designatedDefuserId: string | null = null;
    let aliveSyndicateCount = playerTeam === 'Syndicate' && playerHealth > 0 ? 1 : 0;
    for (const b of bots) {
      if (!b.isDead && b.team === 'Syndicate') aliveSyndicateCount++;
    }
    if (roundManager && roundManager.bombPosition && (roundManager.c4State === 'PLANTED' || roundManager.c4State === 'DEFUSING')) {
      let bestDist = Infinity;
      for (const b of bots) {
        if (b.isDead || b.team !== 'Vanguard') continue;
        const d = b.mesh.position.distanceTo(roundManager.bombPosition);
        if (d < bestDist) {
          bestDist = d;
          designatedDefuserId = b.id;
        }
      }
    }

    for (let bIdx = 0; bIdx < bots.length; bIdx++) {
      const bot = bots[bIdx];
      const dxCam = bot.mesh.position.x - playerEye.x;
      const dyCam = bot.mesh.position.y + 1.0 - playerEye.y;
      const dzCam = bot.mesh.position.z - playerEye.z;
      const camDist = Math.hypot(dxCam, dyCam - 1.0, dzCam);
      const isBehindCamera = cameraForward
        ? dxCam * cameraForward.x + dyCam * cameraForward.y + dzCam * cameraForward.z < -2.0
        : false;

      if (bot.isDead) {
        bot.vx = 0;
        bot.vz = 0;
        bot.rig?.update(clampedDt, {
          isMoving: false,
          speed: 0,
          isDead: true,
          healthRatio: 0,
          team: bot.team,
          name: bot.name,
          cameraDistance: camDist,
          isBehindCamera,
          blocks,
          spatialGrid,
        });
        continue;
      }

      if (isFreezeTime) {
        bot.vx = 0;
        bot.vz = 0;
        bot.rig?.update(clampedDt, {
          isMoving: false,
          speed: 0,
          isDead: false,
          healthRatio: Math.max(0, bot.health / bot.maxHealth),
          team: bot.team,
          name: bot.name,
          cameraDistance: camDist,
          isBehindCamera,
        });
        continue;
      }

      let state = this.botStates.get(bot.id);
      if (!state) {
        const fallbackWp = bot.team === 'Vanguard' ? 'vanguard-m4' : 'garam-47';
        state = this.createBotState(bot, [bot.mesh.position.clone()], 'entry', bIdx, fallbackWp);
        this.botStates.set(bot.id, state);
      }

      const botWeapon = WEAPONS[state.weaponId] ?? WEAPONS[bot.team === 'Vanguard' ? 'vanguard-m4' : 'garam-47'];
      const shotIntervalSec = Math.max(0.068, 60 / Math.max(60, botWeapon.fireRateRpm));

      state.swayPhase += clampedDt;
      state.perceptionTimer -= clampedDt;
      const doPerceptionTick = state.perceptionTimer <= 0;
      if (doPerceptionTick) {
        // Staggered 20Hz perception cadence (0.05s + small per-bot phase spread)
        state.perceptionTimer = 0.05 + (bIdx % 3) * 0.004;
      }

      const botPos = bot.mesh.position;
      const eyeHeight = state.isCrouching ? 1.24 : 1.68;
      _botEye.set(botPos.x, botPos.y + eyeHeight, botPos.z);

      // Update reload, flash blindness, anti-flash dodge, fake-defuse bait, and audio investigation timers
      if (state.isReloading) {
        state.reloadTimeRemaining -= clampedDt;
        if (state.reloadTimeRemaining <= 0) {
          state.isReloading = false;
          state.ammo = botWeapon.magCapacity;
          state.burstRemaining = 0;
          state.burstShotIndex = 0;
        }
      }

      if (state.blindTimer > 0) {
        state.blindTimer = Math.max(0, state.blindTimer - clampedDt);
      }

      if (state.fakeDefuseHoldTimer > 0) {
        state.fakeDefuseHoldTimer = Math.max(0, state.fakeDefuseHoldTimer - clampedDt);
      }

      if (state.antiFlashTurnTimer > 0) {
        state.antiFlashTurnTimer = Math.max(0, state.antiFlashTurnTimer - clampedDt);
        const turnRes = BotBrain.stepHumanAim({
          currentYaw: state.currentYaw,
          currentPitch: state.currentPitch,
          desiredYaw: state.antiFlashYaw,
          desiredPitch: 0,
          dt: clampedDt,
          slewRateDegPerSec: state.archetype.slewRateDegPerSec * 1.15,
        });
        state.currentYaw = turnRes.nextYaw;
        state.currentPitch = turnRes.nextPitch;
        bot.mesh.rotation.y = state.currentYaw;
      }

      if (state.soundInvestigateTimer > 0) {
        state.soundInvestigateTimer -= clampedDt;
        if (state.soundInvestigateTimer <= 0) {
          state.soundInvestigateTarget = null;
        }
      }

      const perceptionCfg = this.buildPerceptionConfig(config, state.archetype, state.reactionJitterMs);
      const currentHozSpeed = Math.hypot(bot.vx, bot.vz);

      // --- 0. ESCAPE_BOMB Emergency Overrides (Final 4.5s of C4 Fuse) ---
      if (
        roundManager &&
        roundManager.bombPosition &&
        (roundManager.c4State === 'PLANTED' || roundManager.c4State === 'DEFUSING') &&
        roundManager.phaseTimer <= 4.5 &&
        roundManager.activeDefuserId !== bot.id
      ) {
        const distToBomb = botPos.distanceTo(roundManager.bombPosition);
        if (distToBomb < 18.0) {
          const awayX = botPos.x - roundManager.bombPosition.x;
          const awayZ = botPos.z - roundManager.bombPosition.z;
          const awayLen = Math.hypot(awayX, awayZ) || 1;
          const moveRes = this.applyHorizontalMovement(
            bot,
            state,
            awayX / awayLen,
            awayZ / awayLen,
            config.patrolSpeed * 1.08,
            clampedDt,
            colliders
          );
          const escapeYaw = Math.atan2(awayX, awayZ);
          const aimRes = BotBrain.stepHumanAim({
            currentYaw: state.currentYaw,
            currentPitch: state.currentPitch,
            desiredYaw: escapeYaw,
            desiredPitch: 0,
            dt: clampedDt,
            slewRateDegPerSec: state.archetype.slewRateDegPerSec,
          });
          state.currentYaw = aimRes.nextYaw;
          state.currentPitch = aimRes.nextPitch;
          bot.mesh.rotation.y = state.currentYaw;
          bot.rig?.update(clampedDt, {
            isMoving: moveRes.isMoving,
            speed: moveRes.speed,
            isDead: false,
            healthRatio: Math.max(0, bot.health / bot.maxHealth),
            team: bot.team,
            name: bot.name,
            isCrouching: false,
            isReloading: state.isReloading,
            pitch: state.currentPitch,
            cameraDistance: camDist,
            isBehindCamera,
            velocity: { x: bot.vx, z: bot.vz },
          });
          continue;
        }
      }

      // --- 0B. CS2 Pro Retake Save IQ (Preserve Rifle/AWP in unwinnable 1v3+ or impossible timer) ---
      if (
        roundManager &&
        bot.team === 'Vanguard' &&
        roundManager.bombPosition &&
        roundManager.c4State === 'PLANTED' &&
        roundManager.activeDefuserId !== bot.id
      ) {
        let aliveVg = playerTeam === 'Vanguard' && playerHealth > 0 ? 1 : 0;
        let aliveSyn = playerTeam === 'Syndicate' && playerHealth > 0 ? 1 : 0;
        for (let k = 0; k < bots.length; k++) {
          if (bots[k].isDead) continue;
          if (bots[k].team === 'Vanguard') aliveVg++;
          else aliveSyn++;
        }
        const distBomb = botPos.distanceTo(roundManager.bombPosition);
        const saveDec = evaluateRetakeSaveDecision({
          aliveDefenders: aliveVg,
          aliveAttackers: aliveSyn,
          weaponId: bot.weaponId || 'm4a4',
          remainingBombSec: roundManager.phaseTimer,
          hasDefuseKit: bot.hasDefuseKit ?? true,
          distanceToBombMeters: distBomb,
        });
        if (saveDec.shouldSave && distBomb > 6.5) {
          const awayX = botPos.x - roundManager.bombPosition.x;
          const awayZ = botPos.z - roundManager.bombPosition.z;
          const awayLen = Math.hypot(awayX, awayZ) || 1;
          const moveRes = this.applyHorizontalMovement(
            bot,
            state,
            awayX / awayLen,
            awayZ / awayLen,
            config.patrolSpeed,
            clampedDt,
            colliders
          );
          bot.rig?.update(clampedDt, {
            isMoving: moveRes.isMoving,
            speed: moveRes.speed,
            isDead: false,
            healthRatio: Math.max(0, bot.health / bot.maxHealth),
            team: bot.team,
            name: bot.name,
            isCrouching: false,
            isReloading: state.isReloading,
            pitch: state.currentPitch,
            cameraDistance: camDist,
            isBehindCamera,
            velocity: { x: bot.vx, z: bot.vz },
          });
          continue;
        }
      }

      // --- 1. Human-Perception Player Engagement (ZERO Prefires, 3-Point LOS @ 20Hz) ---
      let engagedPlayer = false;
      const distToPlayer = botPos.distanceTo(playerFeetPos);

      if (bot.team !== playerTeam && playerHealth > 0 && distToPlayer <= 52 && state.blindTimer <= 0.15) {
        // 1. Hard unbypassable angular check (yaw ±55°, pitch ±38°) BEFORE LOS or reaction accumulation
        const pDx = playerEye.x - _botEye.x;
        const pDy = playerEye.y - _botEye.y;
        const pDz = playerEye.z - _botEye.z;
        const pHozDist = Math.hypot(pDx, pDz);
        const angleToPlayer = Math.atan2(pDx, pDz);
        const yawDeltaToPlayer = Math.abs(normalizeAngleRad(angleToPlayer - state.currentYaw));
        const pitchToPlayer = Math.atan2(pDy, Math.max(0.001, pHozDist));
        const pitchDeltaToPlayer = Math.abs(pitchToPlayer - state.currentPitch);

        const isPlayerInCone = yawDeltaToPlayer <= MAX_FOV_YAW_RAD && pitchDeltaToPlayer <= MAX_FOV_PITCH_RAD;

        if (!isPlayerInCone) {
          state.playerVisibleMs = Math.max(0, state.playerVisibleMs - clampedDt * 1500);
          state.playerLostSec += clampedDt;
          state.cachedPlayerLos = false;
        } else {
          if (doPerceptionTick) {
            state.cachedPlayerLos = this.hasThreePointVisualLOS(
              { x: _botEye.x, y: _botEye.y, z: _botEye.z },
              { x: playerFeetPos.x, y: playerFeetPos.y, z: playerFeetPos.z },
              { x: playerEye.x, y: playerEye.y, z: playerEye.z },
              blocks,
              smokeOccluders,
              spatialGrid
            );
          }

          if (!state.cachedPlayerLos) {
            state.playerVisibleMs = Math.max(0, state.playerVisibleMs - clampedDt * 1500);
            state.playerLostSec += clampedDt;
          } else {
            const wasMovingOrSurprised = currentHozSpeed > 1.2 || state.playerLostSec > 0.35;
            const perception = BotBrain.evaluateVisualPerception(
              state.currentYaw,
              { x: _botEye.x, y: _botEye.y, z: _botEye.z },
              { x: playerEye.x, y: playerEye.y, z: playerEye.z },
              state.cachedPlayerLos,
              perceptionCfg,
              wasMovingOrSurprised
            );

        if (perception.spotted) {
          engagedPlayer = true;
          this.callbacks.onEnemySpotted?.(bot);

          if (!state.announcedPlayerContact) {
            state.announcedPlayerContact = true;
            this.callbacks.onBotRadioCallout?.(bot, 'Visual contact on hostile!');
          }

          state.playerLostSec = 0;
          state.playerVisibleMs += clampedDt * 1000;
          state.holdAngleTimer = 0;

          // Select realistic chest/upper-torso/head target point (never 100% forehead lock)
          const isPlayerCrouched = playerEye.y - playerFeetPos.y < 1.35;
          const aimRoll = Math.abs(Math.sin(state.swayPhase * 3.1 + bIdx * 1.7 + state.burstShotIndex * 2.3));
          const desiredAimPt = BotBrain.selectAimTargetPoint(
            { x: playerFeetPos.x, y: playerFeetPos.y, z: playerFeetPos.z },
            { x: playerEye.x, y: playerEye.y, z: playerEye.z },
            isPlayerCrouched,
            state.archetype.skill,
            state.burstShotIndex,
            aimRoll
          );

          // Apply realistic human visual tracking inertia so fast-peeking players aren't glued on frame 0
          if (!state.hasTrackedPlayer) {
            const lagSec = config.trackingTauSec * 0.85;
            state.trackedPlayerPos.set(
              desiredAimPt.x - this.playerVelX * lagSec,
              desiredAimPt.y,
              desiredAimPt.z - this.playerVelZ * lagSec
            );
            state.hasTrackedPlayer = true;
          } else {
            const trackBlend = 1 - Math.exp(-clampedDt / config.trackingTauSec);
            state.trackedPlayerPos.x += (desiredAimPt.x - state.trackedPlayerPos.x) * trackBlend;
            state.trackedPlayerPos.y += (desiredAimPt.y - state.trackedPlayerPos.y) * trackBlend;
            state.trackedPlayerPos.z += (desiredAimPt.z - state.trackedPlayerPos.z) * trackBlend;
          }

          _aimVec.subVectors(state.trackedPlayerPos, _botEye);
          const aimDist = _aimVec.length() || 1;
          const desiredYaw = Math.atan2(_aimVec.x, _aimVec.z);
          const desiredPitch = Math.asin(Math.max(-0.98, Math.min(0.98, _aimVec.y / aimDist)));

          // Subtle natural human micro-sway + second-order spring-damper aim
          const swayAmp = ((100 - state.archetype.skill) / 100) * 0.018;
          state.aimState.currentYaw = state.currentYaw;
          state.aimState.currentPitch = state.currentPitch;
          const spring = BotBrain.getDifficultySpringParams(this.difficulty.toUpperCase());
          const aimRes = BotBrain.stepSpringDamperAim(state.aimState, {
            desiredYaw,
            desiredPitch,
            dt: clampedDt,
            omegaN: spring.omegaN,
            zeta: spring.zeta,
            maxSpeedRadPerSec: spring.maxSpeedRadPerSec,
            maxAccelRadPerSec2: spring.maxAccelRadPerSec2,
            swayYawRad: Math.sin(state.swayPhase * 4.3) * swayAmp,
            swayPitchRad: Math.cos(state.swayPhase * 3.7) * swayAmp * 0.65,
          });
          state.currentYaw = aimRes.nextYaw;
          state.currentPitch = aimRes.nextPitch;
          state.targetYaw = desiredYaw;
          bot.mesh.rotation.y = state.currentYaw;

          // Tactical combat footwork: counter-strafe burst -> lateral strafe -> cover on reload/low HP
          const nearbyCover = this.findNearbyCoverPos(
            { x: botPos.x, y: botPos.y, z: botPos.z },
            { x: playerFeetPos.x, y: playerFeetPos.y, z: playerFeetPos.z }
          );
          const footwork = BotBrain.evaluateCombatFootwork({
            botPos: { x: botPos.x, y: botPos.y, z: botPos.z },
            enemyPos: { x: playerFeetPos.x, y: playerFeetPos.y, z: playerFeetPos.z },
            healthRatio: Math.max(0, bot.health / bot.maxHealth),
            isReloading: state.isReloading,
            isBlinded: state.blindTimer > 0.15,
            skill: state.archetype.skill,
            aggression: state.archetype.aggression,
            phaseTimer: state.combatPhaseTimer,
            currentPhase: state.combatPhase,
            strafeSign: state.strafeSign,
            nearbyCoverPos: nearbyCover,
            dt: clampedDt,
          });
          state.combatPhase = footwork.nextPhase;
          state.combatPhaseTimer = footwork.nextPhaseTimer;
          state.strafeSign = footwork.nextStrafeSign;
          state.isCrouching = footwork.shouldCrouch;

          const moveRes = this.applyHorizontalMovement(
            bot,
            state,
            footwork.moveDirX,
            footwork.moveDirZ,
            footwork.desiredSpeed,
            clampedDt,
            colliders
          );

          // Tactical utility throw at mid-long range (when already aware)
          const canUseUtil = config.canUseUtility && state.archetype.skill >= 75;
          if (
            canUseUtil &&
            !state.hasThrownFlash &&
            state.playerVisibleMs > perception.effectiveReactionMs * 0.8 &&
            distToPlayer > 18 &&
            distToPlayer < 34
          ) {
            state.hasThrownFlash = true;
            this.callbacks.onBotThrowUtility?.(bot, 'flash', playerFeetPos.clone());
            this.callbacks.onBotRadioCallout?.(bot, 'Deploying tactical flash!');
          }

          if (!state.isReloading && state.ammo <= 0) {
            state.isReloading = true;
            state.reloadTimeRemaining = botWeapon.reloadTime || 2.4;
          }

          // Strict anti-prefire fire gate: must have LOS + FOV + full reaction time + aligned crosshair + counter-strafed
          const minReactionMs =
            this.difficulty === 'Recruit' ? 480 : this.difficulty === 'Veteran' ? 310 : this.difficulty === 'Elite' ? 220 : 175;
          const fireThresholdDeg = state.weaponId === 'sovereign-awp' ? Math.min(config.maxFireErrorDeg, 2.5) : config.maxFireErrorDeg;
          const permittedToFire = BotBrain.canBotFire({
            spotted: true,
            isReloading: state.isReloading,
            ammo: state.ammo,
            blindTimerSec: state.blindTimer,
            visibleDurationMs: state.playerVisibleMs,
            effectiveReactionMs: Math.max(minReactionMs, perception.effectiveReactionMs),
            aimErrorDeg: aimRes.totalErrorDeg,
            maxFireErrorDeg: fireThresholdDeg,
            horizontalSpeed: moveRes.speed,
            maxFireSpeed: config.maxFireSpeed,
            targetDistance: distToPlayer,
          });

          if (permittedToFire && (now - bot.lastShotTime > config.burstCooldownMs || state.burstRemaining > 0)) {
            if (state.burstRemaining === 0) {
              state.burstRemaining = botWeapon.fireMode === 'semi' ? 1 : config.burstCount;
              state.burstShotIndex = 0;
              state.burstTimer = 0;
            }

            state.burstTimer -= clampedDt;
            if (state.burstTimer <= 0) {
              state.burstTimer = shotIntervalSec;
              state.burstRemaining--;
              bot.lastShotTime = now;
              state.ammo--;

              const spreadAngle = this.computeBotShotSpread(
                config,
                state.archetype.skill,
                state.burstShotIndex,
                moveRes.speed,
                state.isCrouching
              );
              state.burstShotIndex++;

              const spreadX = (Math.random() - 0.5) * 2 * spreadAngle;
              const spreadY = (Math.random() - 0.5) * 2 * spreadAngle;

              // CRITICAL: Fire strictly along the bot's ACTUAL slewed crosshair (currentYaw, currentPitch)
              const rayYaw = meshYawToRaycastYaw(state.currentYaw);
              const rayDirVec = computeSpreadRayDirection(rayYaw, state.currentPitch, spreadX, spreadY);

              const sharedRay: Ray = {
                origin: { x: _botEye.x, y: _botEye.y, z: _botEye.z },
                direction: rayDirVec,
              };

              const playerTarget: TargetCollider = {
                id: 'player',
                name: 'Player',
                team: playerTeam,
                center: { x: playerFeetPos.x, y: playerFeetPos.y, z: playerFeetPos.z },
                hasHelmet: playerHasHelmet,
                armor: playerArmor,
                isDead: playerHealth <= 0,
                isCrouched: isPlayerCrouched,
                hitboxes: {
                  head: { x: playerFeetPos.x, y: playerEye.y + 0.04, z: playerFeetPos.z },
                  chest: { x: playerFeetPos.x, y: playerFeetPos.y + (isPlayerCrouched ? 0.82 : 1.25), z: playerFeetPos.z },
                  stomach: { x: playerFeetPos.x, y: playerFeetPos.y + (isPlayerCrouched ? 0.62 : 0.95), z: playerFeetPos.z },
                  leftArm: { x: playerFeetPos.x - 0.28, y: playerFeetPos.y + (isPlayerCrouched ? 0.80 : 1.20), z: playerFeetPos.z },
                  rightArm: { x: playerFeetPos.x + 0.28, y: playerFeetPos.y + (isPlayerCrouched ? 0.80 : 1.20), z: playerFeetPos.z },
                  leftLeg: { x: playerFeetPos.x - 0.16, y: playerFeetPos.y + (isPlayerCrouched ? 0.30 : 0.45), z: playerFeetPos.z },
                  rightLeg: { x: playerFeetPos.x + 0.16, y: playerFeetPos.y + (isPlayerCrouched ? 0.30 : 0.45), z: playerFeetPos.z },
                },
              };

              const hits = executeTacticalRaycast(
                sharedRay,
                botWeapon.damage,
                botWeapon.armorPenetration,
                botWeapon.penetrationPower,
                200,
                blocks,
                [playerTarget],
                botWeapon.damageDropoffPer10m,
                spatialGrid,
                botWeapon.headDamageMultiplier
              );

              _terminalPoint.set(
                _botEye.x + rayDirVec.x * 80,
                _botEye.y + rayDirVec.y * 80,
                _botEye.z + rayDirVec.z * 80
              );

              for (const hit of hits) {
                _hitPoint.set(hit.point.x, hit.point.y, hit.point.z);
                _terminalPoint.copy(_hitPoint);

                if (hit.targetId === 'player') {
                  this.callbacks.onBotShootPlayer(
                    bot,
                    hit.awardedDamage,
                    hit.hitZone || 'CHEST',
                    hit.isHeadshot || false,
                    hit.penetratedWalls,
                    hit.armorDamage
                  );
                  break;
                } else if (hit.material) {
                  _hitNormal.set(hit.normal.x, hit.normal.y, hit.normal.z);
                  this.callbacks.onBotSpawnDecal?.(_hitPoint, _hitNormal, hit.material);
                }
              }

              bot.rig?.triggerMuzzleFlash();
              this.callbacks.onBotSpawnTracer?.(_botEye, _terminalPoint, state.weaponId);
            }
          }

          bot.rig?.update(clampedDt, {
            isMoving: moveRes.isMoving,
            speed: moveRes.speed,
            isDead: false,
            healthRatio: Math.max(0, bot.health / bot.maxHealth),
            team: bot.team,
            name: bot.name,
            isCrouching: state.isCrouching,
            isReloading: state.isReloading,
            pitch: state.currentPitch,
            yawOffset: normalizeAngleRad(desiredYaw - state.currentYaw),
            cameraDistance: camDist,
            isBehindCamera,
            velocity: { x: bot.vx, z: bot.vz },
          });
          continue;
        }
          }
        }
      }

      // Target not currently spotted: decay visual confirmation so re-peeks NEVER trigger instant prefires
      if (!engagedPlayer) {
        state.playerLostSec += clampedDt;
        state.playerVisibleMs = Math.max(0, state.playerVisibleMs - clampedDt * 1500);
        if (state.playerLostSec > 0.12) {
          // Cap residual alertness below 40% of base reaction so re-peeking requires real visual re-acquisition
          state.playerVisibleMs = Math.min(state.playerVisibleMs, perceptionCfg.baseReactionMs * 0.40);
        }
        if (state.playerLostSec > 3.5) {
          state.hasTrackedPlayer = false;
          state.announcedPlayerContact = false;
          state.burstRemaining = 0;
          state.burstShotIndex = 0;
          state.reactionJitterMs = BotBrain.computeGaussianJitterMs(state.swayPhase * 13.7 + bIdx * 5.3);
        }
      }

      // --- 2. Human-Perception Inter-Bot Combat (FOV + Reaction + Counter-Strafe @ 20Hz LOS) ---
      let engagedBotTarget: BotEntity | null = null;
      let engagedBotPerception: PerceptionResult | null = null;
      const enemyTeam = bot.team === 'Syndicate' ? 'Vanguard' : 'Syndicate';

      if (state.blindTimer <= 0.15) {
        let bestEnemyDist = Infinity;
        for (const other of bots) {
          if (other.team !== enemyTeam || other.isDead) {
            state.botVisibleMs.delete(other.id);
            state.cachedBotLos.delete(other.id);
            continue;
          }
          const distToOther = botPos.distanceTo(other.mesh.position);
          if (distToOther > 44) {
            state.botVisibleMs.set(other.id, Math.max(0, (state.botVisibleMs.get(other.id) ?? 0) - clampedDt * 1500));
            state.cachedBotLos.set(other.id, false);
            continue;
          }

          // Hard unbypassable angular check (yaw ±55°, pitch ±38°) BEFORE LOS or reaction accumulation
          const bDx = other.mesh.position.x - _botEye.x;
          const bDy = (other.mesh.position.y + 1.68) - _botEye.y;
          const bDz = other.mesh.position.z - _botEye.z;
          const bHozDist = Math.hypot(bDx, bDz);
          const angleToOther = Math.atan2(bDx, bDz);
          const yawDeltaToOther = Math.abs(normalizeAngleRad(angleToOther - state.currentYaw));
          const pitchToOther = Math.atan2(bDy, Math.max(0.001, bHozDist));
          const pitchDeltaToOther = Math.abs(pitchToOther - state.currentPitch);

          if (yawDeltaToOther > MAX_FOV_YAW_RAD || pitchDeltaToOther > MAX_FOV_PITCH_RAD) {
            state.botVisibleMs.set(other.id, Math.max(0, (state.botVisibleMs.get(other.id) ?? 0) - clampedDt * 1500));
            state.cachedBotLos.set(other.id, false);
            continue;
          }

          _targetEye.set(other.mesh.position.x, other.mesh.position.y + 1.68, other.mesh.position.z);
          let los = state.cachedBotLos.get(other.id) ?? false;
          if (doPerceptionTick) {
            los = this.hasThreePointVisualLOS(
              { x: _botEye.x, y: _botEye.y, z: _botEye.z },
              { x: other.mesh.position.x, y: other.mesh.position.y, z: other.mesh.position.z },
              { x: _targetEye.x, y: _targetEye.y, z: _targetEye.z },
              blocks,
              smokeOccluders,
              spatialGrid
            );
            state.cachedBotLos.set(other.id, los);
          }

          const p = BotBrain.evaluateVisualPerception(
            state.currentYaw,
            { x: _botEye.x, y: _botEye.y, z: _botEye.z },
            { x: _targetEye.x, y: _targetEye.y, z: _targetEye.z },
            los,
            perceptionCfg,
            currentHozSpeed > 1.2
          );

          if (p.spotted) {
            const prevMs = state.botVisibleMs.get(other.id) ?? 0;
            state.botVisibleMs.set(other.id, prevMs + clampedDt * 1000);
            if (distToOther < bestEnemyDist) {
              bestEnemyDist = distToOther;
              engagedBotTarget = other;
              engagedBotPerception = p;
            }
          } else {
            const prevMs = state.botVisibleMs.get(other.id) ?? 0;
            state.botVisibleMs.set(other.id, Math.max(0, prevMs - clampedDt * 1500));
          }
        }
      }

      if (engagedBotTarget && engagedBotPerception) {
        state.holdAngleTimer = 0;
        const aimRoll = Math.abs(Math.sin(state.swayPhase * 2.9 + bIdx * 1.1 + state.burstShotIndex * 1.9));
        const desiredBotAimPt = BotBrain.selectAimTargetPoint(
          { x: engagedBotTarget.mesh.position.x, y: engagedBotTarget.mesh.position.y, z: engagedBotTarget.mesh.position.z },
          { x: engagedBotTarget.mesh.position.x, y: engagedBotTarget.mesh.position.y + 1.68, z: engagedBotTarget.mesh.position.z },
          false,
          state.archetype.skill,
          state.burstShotIndex,
          aimRoll
        );

        if (state.trackedBotId !== engagedBotTarget.id) {
          state.trackedBotId = engagedBotTarget.id;
          state.trackedBotPos.set(desiredBotAimPt.x, desiredBotAimPt.y, desiredBotAimPt.z);
        } else {
          const trackBlend = 1 - Math.exp(-clampedDt / config.trackingTauSec);
          state.trackedBotPos.x += (desiredBotAimPt.x - state.trackedBotPos.x) * trackBlend;
          state.trackedBotPos.y += (desiredBotAimPt.y - state.trackedBotPos.y) * trackBlend;
          state.trackedBotPos.z += (desiredBotAimPt.z - state.trackedBotPos.z) * trackBlend;
        }

        _aimVec.subVectors(state.trackedBotPos, _botEye);
        const aimDist = _aimVec.length() || 1;
        const desiredYaw = Math.atan2(_aimVec.x, _aimVec.z);
        const desiredPitch = Math.asin(Math.max(-0.98, Math.min(0.98, _aimVec.y / aimDist)));

        state.aimState.currentYaw = state.currentYaw;
        state.aimState.currentPitch = state.currentPitch;
        const spring = BotBrain.getDifficultySpringParams(this.difficulty.toUpperCase());
        const aimRes = BotBrain.stepSpringDamperAim(state.aimState, {
          desiredYaw,
          desiredPitch,
          dt: clampedDt,
          omegaN: spring.omegaN,
          zeta: spring.zeta,
          maxSpeedRadPerSec: spring.maxSpeedRadPerSec,
          maxAccelRadPerSec2: spring.maxAccelRadPerSec2,
        });
        state.currentYaw = aimRes.nextYaw;
        state.currentPitch = aimRes.nextPitch;
        state.targetYaw = desiredYaw;
        bot.mesh.rotation.y = state.currentYaw;

        const nearbyCover = this.findNearbyCoverPos(
          { x: botPos.x, y: botPos.y, z: botPos.z },
          { x: engagedBotTarget.mesh.position.x, y: engagedBotTarget.mesh.position.y, z: engagedBotTarget.mesh.position.z }
        );
        const footwork = BotBrain.evaluateCombatFootwork({
          botPos: { x: botPos.x, y: botPos.y, z: botPos.z },
          enemyPos: { x: engagedBotTarget.mesh.position.x, y: engagedBotTarget.mesh.position.y, z: engagedBotTarget.mesh.position.z },
          healthRatio: Math.max(0, bot.health / bot.maxHealth),
          isReloading: state.isReloading,
          isBlinded: state.blindTimer > 0.15,
          skill: state.archetype.skill,
          aggression: state.archetype.aggression,
          phaseTimer: state.combatPhaseTimer,
          currentPhase: state.combatPhase,
          strafeSign: state.strafeSign,
          nearbyCoverPos: nearbyCover,
          dt: clampedDt,
        });
        state.combatPhase = footwork.nextPhase;
        state.combatPhaseTimer = footwork.nextPhaseTimer;
        state.strafeSign = footwork.nextStrafeSign;
        state.isCrouching = footwork.shouldCrouch;

        const moveRes = this.applyHorizontalMovement(
          bot,
          state,
          footwork.moveDirX,
          footwork.moveDirZ,
          footwork.desiredSpeed,
          clampedDt,
          colliders
        );

        if (!state.isReloading && state.ammo <= 0) {
          state.isReloading = true;
          state.reloadTimeRemaining = botWeapon.reloadTime || 2.4;
        }

        const visibleBotMs = state.botVisibleMs.get(engagedBotTarget.id) ?? 0;
        const minBotReactionMs =
          this.difficulty === 'Recruit' ? 480 : this.difficulty === 'Veteran' ? 310 : this.difficulty === 'Elite' ? 220 : 175;
        const botFireThresholdDeg = state.weaponId === 'sovereign-awp' ? Math.min(config.maxFireErrorDeg, 2.5) : config.maxFireErrorDeg;
        const permittedToFire = BotBrain.canBotFire({
          spotted: true,
          isReloading: state.isReloading,
          ammo: state.ammo,
          blindTimerSec: state.blindTimer,
          visibleDurationMs: visibleBotMs,
          effectiveReactionMs: Math.max(minBotReactionMs, engagedBotPerception.effectiveReactionMs),
          aimErrorDeg: aimRes.totalErrorDeg,
          maxFireErrorDeg: botFireThresholdDeg,
          horizontalSpeed: moveRes.speed,
          maxFireSpeed: config.maxFireSpeed,
          targetDistance: engagedBotPerception.distance,
        });

        if (permittedToFire && (now - bot.lastShotTime > config.burstCooldownMs || state.burstRemaining > 0)) {
          if (state.burstRemaining === 0) {
            state.burstRemaining = botWeapon.fireMode === 'semi' ? 1 : config.burstCount;
            state.burstShotIndex = 0;
            state.burstTimer = 0;
          }
          state.burstTimer -= clampedDt;

          if (state.burstTimer <= 0) {
            state.burstTimer = shotIntervalSec;
            state.burstRemaining--;
            bot.lastShotTime = now;
            state.ammo--;

            const spreadAngle = this.computeBotShotSpread(
              config,
              state.archetype.skill,
              state.burstShotIndex,
              moveRes.speed,
              state.isCrouching
            );
            state.burstShotIndex++;

            const spreadX = (Math.random() - 0.5) * 2 * spreadAngle;
            const spreadY = (Math.random() - 0.5) * 2 * spreadAngle;
            const rayYaw = meshYawToRaycastYaw(state.currentYaw);
            const rayDirVec = computeSpreadRayDirection(rayYaw, state.currentPitch, spreadX, spreadY);

            const sharedRay: Ray = {
              origin: { x: _botEye.x, y: _botEye.y, z: _botEye.z },
              direction: rayDirVec,
            };

            const targetCol: TargetCollider = {
              id: engagedBotTarget.id,
              name: engagedBotTarget.name,
              team: engagedBotTarget.team,
              center: {
                x: engagedBotTarget.mesh.position.x,
                y: engagedBotTarget.mesh.position.y,
                z: engagedBotTarget.mesh.position.z,
              },
              armor: engagedBotTarget.armor,
              hasHelmet: engagedBotTarget.hasHelmet,
              isDead: engagedBotTarget.isDead,
              yaw: engagedBotTarget.mesh.rotation.y,
              hitboxes: engagedBotTarget.rig?.getWorldHitboxes(),
            };

            const hits = executeTacticalRaycast(
              sharedRay,
              botWeapon.damage,
              botWeapon.armorPenetration,
              botWeapon.penetrationPower,
              180,
              blocks,
              [targetCol],
              botWeapon.damageDropoffPer10m,
              spatialGrid,
              botWeapon.headDamageMultiplier
            );

            _terminalPoint.set(
              _botEye.x + rayDirVec.x * 70,
              _botEye.y + rayDirVec.y * 70,
              _botEye.z + rayDirVec.z * 70
            );

            for (const hit of hits) {
              _hitPoint.set(hit.point.x, hit.point.y, hit.point.z);
              _terminalPoint.copy(_hitPoint);
              if (hit.targetId === engagedBotTarget.id) {
                engagedBotTarget.rig?.triggerFlinch();
                this.callbacks.onBotShootBot(
                  bot,
                  engagedBotTarget,
                  hit.awardedDamage,
                  hit.hitZone || 'CHEST',
                  hit.isHeadshot || false,
                  hit.penetratedWalls,
                  hit.armorDamage
                );
                break;
              }
            }

            bot.rig?.triggerMuzzleFlash();
            this.callbacks.onBotSpawnTracer?.(_botEye, _terminalPoint, state.weaponId);
          }
        }

        bot.rig?.update(clampedDt, {
          isMoving: moveRes.isMoving,
          speed: moveRes.speed,
          isDead: false,
          healthRatio: Math.max(0, bot.health / bot.maxHealth),
          team: bot.team,
          name: bot.name,
          isCrouching: state.isCrouching,
          isReloading: state.isReloading,
          pitch: state.currentPitch,
          yawOffset: normalizeAngleRad(desiredYaw - state.currentYaw),
          cameraDistance: camDist,
          isBehindCamera,
          velocity: { x: bot.vx, z: bot.vz },
        });
        continue;
      }

      // Not currently in an active duel: smoothly level pitch and stand up (unless planting/defusing)
      state.isCrouching = false;
      state.trackedBotId = null;
      state.currentPitch += (0 - state.currentPitch) * Math.min(1, 8 * clampedDt);

      // --- 3. Complete CS2 C4 Bomb & Defusal Lifecycle + Active Chasing / Trade-Fragging ---
      const astarOpts = { blockedEdges: state.blockedEdges, simTimeSec: roundElapsed };

      if (roundManager && roundManager.objectiveType === 'bomb') {
        const c4State = roundManager.c4State;

        // 3A. DROPPED C4: nearest alive Syndicate bot paths to retrieve C4; CTs hold watch angles
        if (c4State === 'DROPPED' && roundManager.droppedBombPosition) {
          const dropPos: Vec3 = {
            x: roundManager.droppedBombPosition.x,
            y: roundManager.droppedBombPosition.y,
            z: roundManager.droppedBombPosition.z,
          };
          if (bot.team === 'Syndicate' && designatedRetrieverId === bot.id) {
            state.holdAngleTimer = 0;
            const pathEnd = state.path[state.path.length - 1];
            if (!pathEnd || dist3D(pathEnd, dropPos) > 1.8) {
              state.path = findPathAStar(
                { x: botPos.x, y: botPos.y, z: botPos.z },
                dropPos,
                undefined,
                blocks,
                this.mapConfig.navGraph,
                astarOpts
              );
              state.pathIndex = 0;
            }
          } else if (bot.team === 'Vanguard' && dist3D({ x: botPos.x, y: botPos.y, z: botPos.z }, dropPos) <= 18.0) {
            const hasBombLos = hasLineOfSight(
              { x: _botEye.x, y: _botEye.y, z: _botEye.z },
              { x: dropPos.x, y: dropPos.y + 0.35, z: dropPos.z },
              blocks,
              smokeOccluders,
              spatialGrid
            );
            if (hasBombLos) {
              state.holdAngleTimer = Math.max(state.holdAngleTimer, 1.5);
              state.holdWatchYaw = Math.atan2(dropPos.x - botPos.x, dropPos.z - botPos.z);
            }
          }
        }

        // 3B. CARRIED / PLANTING C4: Syndicate carrier paths to target site (A or B) and plants for 3.2s
        if ((c4State === 'CARRIED' || c4State === 'PLANTING') && bot.team === 'Syndicate' && roundManager.bombCarrierId === bot.id) {
          const synPlan = this.currentStrategies.syndicate;
          const targetSiteKey: 'A' | 'B' =
            synPlan === 'FAST_B_RUSH' ||
            synPlan === 'RUSH_B_TUNNELS' ||
            synPlan === 'MID_TO_B_SPLIT' ||
            synPlan === 'FAKE_AND_ROTATE'
              ? 'B'
              : 'A';
          const siteInfo = this.mapConfig.bombsites[targetSiteKey];
          const dSite = Math.hypot(botPos.x - siteInfo.center.x, botPos.z - siteInfo.center.z);

          if (dSite <= siteInfo.radius * 0.92) {
            // Inside bombsite radius & not engaged in active combat -> commit 3.2s C4 plant!
            roundManager.botWantsPlantId = bot.id;
            state.isCrouching = true;
            state.holdAngleTimer = 0;
            const moveRes = this.applyHorizontalMovement(bot, state, 0, 0, 0, clampedDt, colliders);
            const lookDownPitch = -0.38;
            state.currentPitch += (lookDownPitch - state.currentPitch) * Math.min(1, 10 * clampedDt);
            bot.rig?.update(clampedDt, {
              isMoving: moveRes.isMoving,
              speed: moveRes.speed,
              isDead: false,
              healthRatio: Math.max(0, bot.health / bot.maxHealth),
              team: bot.team,
              name: bot.name,
              isCrouching: true,
              isReloading: state.isReloading,
              pitch: state.currentPitch,
              cameraDistance: camDist,
              isBehindCamera,
              velocity: { x: bot.vx, z: bot.vz },
            });
            continue;
          } else {
            // Ensure carrier progresses to the bombsite after initial choke clear (or immediately on rush)
            const shouldPushSite =
              roundElapsed > 12.0 ||
              synPlan === 'FAST_A_LONG' ||
              synPlan === 'FAST_B_RUSH' ||
              synPlan === 'RUSH_A_LONG' ||
              synPlan === 'RUSH_B_TUNNELS' ||
              dSite < 16.0;
            if (shouldPushSite) {
              state.holdAngleTimer = 0;
              const pathEnd = state.path[state.path.length - 1];
              if (!pathEnd || dist3D(pathEnd, siteInfo.center) > siteInfo.radius * 0.85) {
                state.path = findPathAStar(
                  { x: botPos.x, y: botPos.y, z: botPos.z },
                  siteInfo.center,
                  undefined,
                  blocks,
                  this.mapConfig.navGraph,
                  astarOpts
                );
                state.pathIndex = 0;
              }
            }
          }
        }

        // 3C. PLANTED / DEFUSING C4: Post-Plant Syndicate Defense & Vanguard Retake + Defuse
        if ((c4State === 'PLANTED' || c4State === 'DEFUSING') && roundManager.bombPosition) {
          const plantedPos: Vec3 = {
            x: roundManager.bombPosition.x,
            y: roundManager.bombPosition.y,
            z: roundManager.bombPosition.z,
          };

          if (bot.team === 'Vanguard') {
            state.holdAngleTimer = 0;
            const dBomb = Math.hypot(botPos.x - plantedPos.x, botPos.z - plantedPos.z);

            if (designatedDefuserId === bot.id && dBomb <= 2.6) {
              // Elite / Sovereign 1v1 Fake-Defuse Bait when > 14s remain on the C4 timer
              const canFakeDefuse =
                (this.difficulty === 'Elite' || this.difficulty === 'Sovereign') &&
                !state.hasFakeDefused &&
                aliveSyndicateCount === 1 &&
                roundManager.phaseTimer > 14.0 &&
                roundManager.defuseProgress >= 0.14;

              if (canFakeDefuse) {
                state.hasFakeDefused = true;
                state.fakeDefuseHoldTimer = 1.65;
                this.callbacks.onBotRadioCallout?.(bot, 'Faking defuse — holding angle!');
              }

              if (state.fakeDefuseHoldTimer > 0) {
                state.isCrouching = false;
                const watchYaw = this.computeThreatWatchYaw(
                  { x: botPos.x, y: botPos.y, z: botPos.z },
                  bot.team,
                  true,
                  roundManager.bombPlantSite,
                  blocks
                );
                const aimRes = BotBrain.stepHumanAim({
                  currentYaw: state.currentYaw,
                  currentPitch: state.currentPitch,
                  desiredYaw: watchYaw,
                  desiredPitch: 0,
                  dt: clampedDt,
                  slewRateDegPerSec: state.archetype.slewRateDegPerSec,
                });
                state.currentYaw = aimRes.nextYaw;
                state.currentPitch = aimRes.nextPitch;
                bot.mesh.rotation.y = state.currentYaw;
                const moveRes = this.applyHorizontalMovement(bot, state, 0, 0, 0, clampedDt, colliders);
                bot.rig?.update(clampedDt, {
                  isMoving: moveRes.isMoving,
                  speed: moveRes.speed,
                  isDead: false,
                  healthRatio: Math.max(0, bot.health / bot.maxHealth),
                  team: bot.team,
                  name: bot.name,
                  isCrouching: false,
                  isReloading: state.isReloading,
                  pitch: state.currentPitch,
                  cameraDistance: camDist,
                  isBehindCamera,
                  velocity: { x: bot.vx, z: bot.vz },
                });
                continue;
              }

              // Commit C4 Defuse!
              roundManager.botWantsDefuseId = bot.id;
              state.isCrouching = true;
              const yawToBomb = Math.atan2(plantedPos.x - botPos.x, plantedPos.z - botPos.z);
              const aimRes = BotBrain.stepHumanAim({
                currentYaw: state.currentYaw,
                currentPitch: state.currentPitch,
                desiredYaw: yawToBomb,
                desiredPitch: -0.42,
                dt: clampedDt,
                slewRateDegPerSec: state.archetype.slewRateDegPerSec,
              });
              state.currentYaw = aimRes.nextYaw;
              state.currentPitch = aimRes.nextPitch;
              bot.mesh.rotation.y = state.currentYaw;
              const moveRes = this.applyHorizontalMovement(bot, state, 0, 0, 0, clampedDt, colliders);
              bot.rig?.update(clampedDt, {
                isMoving: moveRes.isMoving,
                speed: moveRes.speed,
                isDead: false,
                healthRatio: Math.max(0, bot.health / bot.maxHealth),
                team: bot.team,
                name: bot.name,
                isCrouching: true,
                isReloading: state.isReloading,
                pitch: state.currentPitch,
                cameraDistance: camDist,
                isBehindCamera,
                velocity: { x: bot.vx, z: bot.vz },
              });
              continue;
            } else if (designatedDefuserId !== bot.id && dBomb <= 6.5) {
              // Teammate is defusing or arriving: hold PROTECT_DEFUSER crossfire angle >= 2.6m separated
              const bb = this.teamBlackboards.Vanguard;
              const guardSlot = bb
                ? bb.reserveTacticalSlot(bot.id, plantedPos, this.mapConfig.navGraph, 2.8, false)
                : plantedPos;
              if (dist3D({ x: botPos.x, y: botPos.y, z: botPos.z }, guardSlot) <= 1.8) {
                state.holdWatchYaw = this.computeThreatWatchYaw(
                  { x: botPos.x, y: botPos.y, z: botPos.z },
                  bot.team,
                  true,
                  roundManager.bombPlantSite,
                  blocks
                );
                state.holdAngleTimer = 0.8;
              } else {
                const pathEnd = state.path[state.path.length - 1];
                if (!pathEnd || dist3D(pathEnd, guardSlot) > 2.0) {
                  state.path = findPathAStar(
                    { x: botPos.x, y: botPos.y, z: botPos.z },
                    guardSlot,
                    undefined,
                    blocks,
                    this.mapConfig.navGraph,
                    astarOpts
                  );
                  state.pathIndex = 0;
                }
              }
            } else {
              // Path directly to planted C4 for site retake
              const pathEnd = state.path[state.path.length - 1];
              if (!pathEnd || dist3D(pathEnd, plantedPos) > 2.2) {
                state.path = findPathAStar(
                  { x: botPos.x, y: botPos.y, z: botPos.z },
                  plantedPos,
                  undefined,
                  blocks,
                  this.mapConfig.navGraph,
                  astarOpts
                );
                state.pathIndex = 0;
              }
            }
          } else if (bot.team === 'Syndicate') {
            if (c4State === 'DEFUSING') {
              // Hearing/knowing C4 is being defused: break post-plant hold immediately and swing the bomb!
              state.holdAngleTimer = 0;
              const pathEnd = state.path[state.path.length - 1];
              if (!pathEnd || dist3D(pathEnd, plantedPos) > 2.5) {
                state.path = findPathAStar(
                  { x: botPos.x, y: botPos.y, z: botPos.z },
                  plantedPos,
                  undefined,
                  blocks,
                  this.mapConfig.navGraph,
                  astarOpts
                );
                state.pathIndex = 0;
              }
            } else if (!state.hasCommittedPostPlant) {
              state.hasCommittedPostPlant = true;
              const defenseNodes = Object.values(this.mapConfig.navGraph).filter(
                (n) => dist3D(n.pos, plantedPos) >= 3.2 && dist3D(n.pos, plantedPos) < 16.5 && n.coverType !== 'NONE'
              );
              const rawChosen =
                defenseNodes[bIdx % Math.max(1, defenseNodes.length)]?.pos ||
                this.mapConfig.navGraph[this.mapConfig.postPlantFallbackNode]?.pos ||
                plantedPos;
              const chosenPos = this.teamBlackboards.Syndicate
                ? this.teamBlackboards.Syndicate.reserveTacticalSlot(bot.id, rawChosen, this.mapConfig.navGraph, 3.0, false)
                : rawChosen;
              state.path = findPathAStar(
                { x: botPos.x, y: botPos.y, z: botPos.z },
                chosenPos,
                undefined,
                blocks,
                this.mapConfig.navGraph,
                astarOpts
              );
              state.pathIndex = 0;
              state.holdAngleTimer = 0;
            }
          }
        } else {
          state.hasCommittedPostPlant = false;
        }
      } else if (isBombArmed) {
        const bombSitePos =
          bombTargetSite === 'A' ? this.mapConfig.bombsites.A.center : this.mapConfig.bombsites.B.center;
        if (bot.team === 'Vanguard') {
          if (state.path.length === 0 || dist3D(state.path[state.path.length - 1], bombSitePos) > 4.0) {
            state.path = findPathAStar(
              { x: botPos.x, y: botPos.y, z: botPos.z },
              bombSitePos,
              undefined,
              blocks,
              this.mapConfig.navGraph,
              astarOpts
            );
            state.pathIndex = 0;
            state.holdAngleTimer = 0;
          }
        } else if (bot.team === 'Syndicate' && !state.hasCommittedPostPlant) {
          state.hasCommittedPostPlant = true;
          const defenseNodes = Object.values(this.mapConfig.navGraph).filter(
            (n) => dist3D(n.pos, bombSitePos) < 16.5 && n.coverType === 'HIGH'
          );
          const chosen =
            defenseNodes[bIdx % Math.max(1, defenseNodes.length)] ||
            this.mapConfig.navGraph[this.mapConfig.postPlantFallbackNode] ||
            Object.values(this.mapConfig.navGraph)[0];
          state.path = findPathAStar(
            { x: botPos.x, y: botPos.y, z: botPos.z },
            chosen.pos,
            undefined,
            blocks,
            this.mapConfig.navGraph,
            astarOpts
          );
          state.pathIndex = 0;
          state.holdAngleTimer = 0;
        }
      } else {
        state.hasCommittedPostPlant = false;
      }

      // Active Chasing & Buddy Trade-Fragging: if bot recently lost visual on player (0.35s-3.2s) or heard nearby gunfire
      const isObjectiveLocked =
        roundManager &&
        ((roundManager.bombCarrierId === bot.id && !roundManager.isBombPlanted) ||
          (designatedDefuserId === bot.id && roundManager.isBombPlanted) ||
          (designatedRetrieverId === bot.id && roundManager.c4State === 'DROPPED'));

      if (
        !isObjectiveLocked &&
        !isBombArmed &&
        state.archetype.aggression >= 45 &&
        state.hasTrackedPlayer &&
        state.playerLostSec >= 0.35 &&
        state.playerLostSec <= 3.2 &&
        bot.health >= 40
      ) {
        const chasePos: Vec3 = {
          x: state.trackedPlayerPos.x,
          y: playerFeetPos.y,
          z: state.trackedPlayerPos.z,
        };
        const pathEnd = state.path[state.path.length - 1];
        if (!pathEnd || dist3D(pathEnd, chasePos) > 2.8) {
          state.holdAngleTimer = 0;
          state.path = findPathAStar(
            { x: botPos.x, y: botPos.y, z: botPos.z },
            chasePos,
            undefined,
            blocks,
            this.mapConfig.navGraph,
            astarOpts
          );
          state.pathIndex = 0;
        }
      } else if (
        !isObjectiveLocked &&
        !isBombArmed &&
        state.soundInvestigateTarget &&
        state.soundInvestigateTimer > 1.2 &&
        (state.role === 'entry' || state.role === 'rotator')
      ) {
        const soundDest: Vec3 = {
          x: state.soundInvestigateTarget.x,
          y: state.soundInvestigateTarget.y,
          z: state.soundInvestigateTarget.z,
        };
        if (dist3D({ x: botPos.x, y: botPos.y, z: botPos.z }, soundDest) <= 22.0) {
          const pathEnd = state.path[state.path.length - 1];
          if (!pathEnd || dist3D(pathEnd, soundDest) > 3.5) {
            state.holdAngleTimer = 0;
            state.path = findPathAStar(
              { x: botPos.x, y: botPos.y, z: botPos.z },
              soundDest,
              undefined,
              blocks,
              this.mapConfig.navGraph,
              astarOpts
            );
            state.pathIndex = 0;
          }
        }
      }

      // Authored CS2 Map Execute Lineups + Choke Smokes for support/entry roles
      if (
        config.canUseUtility &&
        !state.hasThrownSmoke &&
        roundElapsed > 6.5 &&
        roundElapsed < 34 &&
        (state.role === 'support' || state.role === 'entry')
      ) {
        const authored = findBestAuthoredLineup(
          settingsStore.settings.mapId,
          bot.team,
          { x: botPos.x, y: botPos.y, z: botPos.z },
          'smoke'
        );
        if (authored) {
          state.hasThrownSmoke = true;
          this.callbacks.onBotThrowUtility?.(
            bot,
            'smoke',
            new THREE.Vector3(authored.targetPos.x, authored.targetPos.y, authored.targetPos.z)
          );
          this.callbacks.onBotRadioCallout?.(bot, `Executing ${authored.callout} smoke!`);
        } else if (state.role === 'support') {
          const chokeKey = this.mapConfig.smokeChokes[bIdx % this.mapConfig.smokeChokes.length];
          const chokeNode = this.mapConfig.navGraph[chokeKey];
          if (chokeNode) {
            const distChoke = dist3D({ x: botPos.x, y: botPos.y, z: botPos.z }, chokeNode.pos);
            if (distChoke > 9 && distChoke < 24) {
              state.hasThrownSmoke = true;
              this.callbacks.onBotThrowUtility?.(
                bot,
                'smoke',
                new THREE.Vector3(chokeNode.pos.x, chokeNode.pos.y, chokeNode.pos.z)
              );
              this.callbacks.onBotRadioCallout?.(bot, `Smoking ${chokeNode.callout}!`);
            }
          }
        }
      }

      // CS 1.6 Radio Command obedience for friendly bots (Follow Me / Hold Position / Need Backup)
      if (radioComms && bot.team === playerTeam && playerHealth > 0) {
        if (radioComms.escortBotId === bot.id) {
          const distPlayer = Math.hypot(botPos.x - playerFeetPos.x, botPos.z - playerFeetPos.z);
          if (distPlayer <= 2.4) {
            state.holdAngleTimer = Math.max(state.holdAngleTimer, 0.35);
          } else {
            state.holdAngleTimer = 0;
            const pathEnd = state.path[state.path.length - 1];
            if (!pathEnd || dist3D(pathEnd, playerFeetPos) > 2.8) {
              state.path = findPathAStar(
                { x: botPos.x, y: botPos.y, z: botPos.z },
                { x: playerFeetPos.x, y: playerFeetPos.y, z: playerFeetPos.z },
                undefined,
                blocks,
                this.mapConfig.navGraph,
                astarOpts
              );
              state.pathIndex = 0;
            }
          }
        } else if (radioComms.holdBotIds.has(bot.id)) {
          state.holdAngleTimer = Math.max(state.holdAngleTimer, 1.5);
        } else if (
          radioComms.assistTargetPos &&
          now < radioComms.assistExpireAt &&
          (state.role === 'rotator' || state.role === 'support')
        ) {
          const assistPos = radioComms.assistTargetPos;
          const pathEnd = state.path[state.path.length - 1];
          if (!pathEnd || dist3D(pathEnd, assistPos) > 3.5) {
            state.path = findPathAStar(
              { x: botPos.x, y: botPos.y, z: botPos.z },
              { x: assistPos.x, y: assistPos.y, z: assistPos.z },
              undefined,
              blocks,
              this.mapConfig.navGraph,
              astarOpts
            );
            state.pathIndex = 0;
            state.holdAngleTimer = 0;
          }
        }
      }

      // If blinded out of combat, retreat carefully toward nearest cover instead of marching forward
      if (state.blindTimer > 0.15) {
        const cover = this.findNearbyCoverPos(
          { x: botPos.x, y: botPos.y, z: botPos.z },
          {
            x: botPos.x + Math.sin(state.currentYaw) * 10,
            y: botPos.y,
            z: botPos.z + Math.cos(state.currentYaw) * 10,
          }
        );
        const moveX = cover ? cover.x - botPos.x : -Math.sin(state.currentYaw);
        const moveZ = cover ? cover.z - botPos.z : -Math.cos(state.currentYaw);
        const len = Math.hypot(moveX, moveZ) || 1;
        const moveRes = this.applyHorizontalMovement(bot, state, moveX / len, moveZ / len, 2.4, clampedDt, colliders);
        bot.rig?.update(clampedDt, {
          isMoving: moveRes.isMoving,
          speed: moveRes.speed,
          isDead: false,
          healthRatio: Math.max(0, bot.health / bot.maxHealth),
          team: bot.team,
          name: bot.name,
          isReloading: state.isReloading,
          cameraDistance: camDist,
          isBehindCamera,
          velocity: { x: bot.vx, z: bot.vz },
        });
        continue;
      }

      // Tactical angle-holding at arrived choke/site position (with personal-space anti-clump & micro-jiggle peek)
      if (state.holdAngleTimer > 0) {
        state.holdAngleTimer -= clampedDt;
        _otherPositionsScratch.length = 0;
        let tooClose = false;
        for (let j = 0; j < bots.length; j++) {
          if (j === bIdx || bots[j].isDead) continue;
          const op = bots[j].mesh.position;
          const d = Math.hypot(botPos.x - op.x, botPos.z - op.z);
          if (d < 2.2) tooClose = true;
          _otherPositionsScratch.push({ x: op.x, y: op.y, z: op.z });
        }
        let holdDirX = 0;
        let holdDirZ = 0;
        let holdSpeed = 0;
        if (tooClose) {
          const sep = BotBrain.computeCorridorSeparation(
            { x: botPos.x, y: botPos.y, z: botPos.z },
            0,
            0,
            bIdx,
            _otherPositionsScratch
          );
          holdDirX = sep.dirX;
          holdDirZ = sep.dirZ;
          holdSpeed = 1.8;
        } else if (state.archetype.skill >= 70) {
          // Subtle CS2 micro-jiggle peek lateral oscillation so bots don't freeze like statues
          const jigglePhase = Math.sin(state.swayPhase * 3.6 + bIdx * 1.3);
          if (Math.abs(jigglePhase) > 0.65) {
            const sign = jigglePhase > 0 ? 1 : -1;
            holdDirX = Math.cos(state.currentYaw) * sign;
            holdDirZ = -Math.sin(state.currentYaw) * sign;
            holdSpeed = 1.15;
          }
        }
        const moveRes = this.applyHorizontalMovement(
          bot,
          state,
          holdDirX,
          holdDirZ,
          holdSpeed,
          clampedDt,
          colliders
        );

        let watchYaw = state.holdWatchYaw;
        if (state.soundInvestigateTarget) {
          watchYaw = Math.atan2(
            state.soundInvestigateTarget.x - botPos.x,
            state.soundInvestigateTarget.z - botPos.z
          );
        } else {
          // Subtle human angle check (±10° gentle sweep watching the threat lane)
          watchYaw = normalizeAngleRad(state.holdWatchYaw + Math.sin(state.swayPhase * 0.75) * 0.18);
        }

        const aimRes = BotBrain.stepHumanAim({
          currentYaw: state.currentYaw,
          currentPitch: state.currentPitch,
          desiredYaw: watchYaw,
          desiredPitch: 0,
          dt: clampedDt,
          slewRateDegPerSec: state.archetype.slewRateDegPerSec * 0.65,
        });
        state.currentYaw = aimRes.nextYaw;
        state.currentPitch = aimRes.nextPitch;
        bot.mesh.rotation.y = state.currentYaw;

        bot.rig?.update(clampedDt, {
          isMoving: moveRes.isMoving,
          speed: moveRes.speed,
          isDead: false,
          healthRatio: Math.max(0, bot.health / bot.maxHealth),
          team: bot.team,
          name: bot.name,
          isReloading: state.isReloading,
          cameraDistance: camDist,
          isBehindCamera,
          velocity: { x: bot.vx, z: bot.vz },
        });
        continue;
      }

      let targetWaypoint = state.path[state.pathIndex] || bot.patrolTarget;

      _toTarget.subVectors(targetWaypoint, botPos);
      _toTarget.y = 0;
      let distToWaypoint = _toTarget.length();

      if (distToWaypoint < 1.55) {
        if (state.pathIndex < state.path.length - 1) {
          state.pathIndex++;
          state.consecutiveStuckCount = 0;
          targetWaypoint = state.path[state.pathIndex];
          _toTarget.subVectors(targetWaypoint, botPos);
          _toTarget.y = 0;
          distToWaypoint = _toTarget.length();
        } else {
          // Arrived at tactical destination! Hold the threat angle before rotating or executing.
          state.holdWatchYaw = this.computeThreatWatchYaw(
            { x: botPos.x, y: botPos.y, z: botPos.z },
            bot.team,
            isBombArmed,
            bombTargetSite,
            blocks
          );

          if (isBombArmed && bot.team === 'Syndicate') {
            // Post-plant Syndicate defenders hold their crossfire angle watching the planted bomb
            state.holdAngleTimer = 2.5;
          } else {
            // Vanguard CT defenders hold their assigned zone angles until contact/plant; T entries rotate faster
            const holdBase = state.archetype.tacticalPatienceSec;
            const roleMul = state.role === 'anchor' ? 1.05 : state.role === 'lurker' ? 0.9 : 0.45;
            state.holdAngleTimer =
              bot.team === 'Vanguard' && !isBombArmed
                ? Math.max(5.5, holdBase * roleMul * 1.8)
                : Math.max(1.1, holdBase * roleMul);

            // Pre-plan next meaningful tactical rotation node strictly >= 3.0m away from all friendly bots' holds & positions
            const pool =
              bot.team === 'Vanguard' ? this.mapConfig.vanguardHolds : this.mapConfig.syndicateExecutes;
            const friendlyAnchors: Vec3[] = [];
            for (let j = 0; j < bots.length; j++) {
              const mate = bots[j];
              if (j === bIdx || mate.isDead || mate.team !== bot.team) continue;
              friendlyAnchors.push({ x: mate.mesh.position.x, y: mate.mesh.position.y, z: mate.mesh.position.z });
              const mateState = this.botStates.get(mate.id);
              if (mateState?.assignedHoldPos) {
                friendlyAnchors.push(mateState.assignedHoldPos);
              }
            }
            const baseIdx = (bIdx + Math.floor(roundElapsed / 6) + bot.waypointIndex) % pool.length;
            let chosenDest: Vec3 | null = null;
            for (let offset = 0; offset < pool.length; offset++) {
              const candKey = pool[(baseIdx + offset) % pool.length];
              const candPos = this.mapConfig.navGraph[candKey]?.pos;
              if (!candPos) continue;
              const separated = friendlyAnchors.every(
                (other) => Math.hypot(candPos.x - other.x, candPos.z - other.z) >= MIN_FRIENDLY_HOLD_SEPARATION_M
              );
              if (separated) {
                chosenDest = candPos;
                break;
              }
            }
            const rawNextDest =
              chosenDest ??
              this.mapConfig.navGraph[pool[baseIdx]]?.pos ??
              bot.patrolTarget;
            const bb = this.teamBlackboards[bot.team];
            const nextDest = bb
              ? bb.reserveTacticalSlot(bot.id, rawNextDest, this.mapConfig.navGraph, 2.6, false)
              : rawNextDest;
            bot.waypointIndex = (bot.waypointIndex + 1) % pool.length;
            state.assignedHoldPos = { ...nextDest };
            state.path = findPathAStar(
              { x: botPos.x, y: botPos.y, z: botPos.z },
              nextDest,
              undefined,
              blocks,
              this.mapConfig.navGraph,
              astarOpts
            );
            state.pathIndex = 0;
            state.consecutiveStuckCount = 0;
          }

          const moveRes = this.applyHorizontalMovement(bot, state, 0, 0, 0, clampedDt, colliders);
          bot.rig?.update(clampedDt, {
            isMoving: moveRes.isMoving,
            speed: moveRes.speed,
            isDead: false,
            healthRatio: Math.max(0, bot.health / bot.maxHealth),
            team: bot.team,
            name: bot.name,
            isReloading: state.isReloading,
            cameraDistance: camDist,
            isBehindCamera,
            velocity: { x: bot.vx, z: bot.vz },
          });
          continue;
        }
      } else if (state.pathIndex < state.path.length - 1) {
        // Smooth corner-cutting when both shoulder rays clear solid geometry + active smoke
        const nextNext = state.path[state.pathIndex + 1];
        if (nextNext && Math.abs(nextNext.y - botPos.y) < 0.5) {
          const eyeA = { x: botPos.x, y: botPos.y + 1.2, z: botPos.z };
          const eyeB = { x: nextNext.x, y: nextNext.y + 1.2, z: nextNext.z };
          const losCenter = hasLineOfSight(eyeA, eyeB, blocks, smokeOccluders, spatialGrid);
          if (losCenter) {
            const dirX = nextNext.x - botPos.x;
            const dirZ = nextNext.z - botPos.z;
            const len = Math.hypot(dirX, dirZ);
            let canCutCorner = true;
            if (len > 0.001) {
              const perpX = (-dirZ / len) * 0.42;
              const perpZ = (dirX / len) * 0.42;
              const losLeft = hasLineOfSight(
                { x: eyeA.x + perpX, y: eyeA.y, z: eyeA.z + perpZ },
                { x: eyeB.x + perpX, y: eyeB.y, z: eyeB.z + perpZ },
                blocks,
                smokeOccluders,
                spatialGrid
              );
              const losRight = hasLineOfSight(
                { x: eyeA.x - perpX, y: eyeA.y, z: eyeA.z - perpZ },
                { x: eyeB.x - perpX, y: eyeB.y, z: eyeB.z - perpZ },
                blocks,
                smokeOccluders,
                spatialGrid
              );
              canCutCorner = losLeft && losRight;
            }
            if (canCutCorner) {
              state.pathIndex++;
              targetWaypoint = nextNext;
              _toTarget.subVectors(targetWaypoint, botPos);
              _toTarget.y = 0;
              distToWaypoint = _toTarget.length();
            }
          }
        }
      }

      let isMoving = false;
      let actualSpeed = 0;

      if (distToWaypoint >= 0.35) {
        _toTarget.normalize();

        // Shift-Walk Discipline: lurkers or bots within 16m of known threat/sound walk silently (<= 2.2 m/s)
        const nearKnownThreat =
          (state.soundInvestigateTarget && botPos.distanceTo(state.soundInvestigateTarget) <= 16.0) ||
          (state.hasTrackedPlayer && botPos.distanceTo(state.trackedPlayerPos) <= 16.0);
        const isSilentWalk =
          state.isLurking && !isBombArmed && (roundElapsed > 14 || Boolean(nearKnownThreat));
        let currentSpeed = isSilentWalk ? 2.15 : config.patrolSpeed;

        // 3-Stage Organic Stuck Recovery (ZERO teleports):
        // Stage 1 (0.45s): 6-angle probe (±35°, ±70°, ±110°) + wall-tangent slide
        // Stage 2 (1.1s): jump/crouch clearance + reciprocal right-hand teammate passing
        // Stage 3 (1.8s): record edge in state.blockedEdges for 8s + immediate A* replan
        state.stuckTimer += clampedDt;
        if (state.stuckTimer >= 0.45) {
          const displacement = botPos.distanceTo(state.lastDisplacementPos);
          if (displacement < 0.16) {
            state.consecutiveStuckCount++;

            // Stage 1: Probe 6 clearance angles (±35°, ±70°, ±110°) for longest unobstructed corridor ray
            const baseYaw = Math.atan2(_toTarget.x, _toTarget.z);
            const probeAnglesDeg = [35, -35, 70, -70, 110, -110];
            let bestProbeDirX = -_toTarget.z;
            let bestProbeDirZ = _toTarget.x;
            let bestProbeScore = -1;
            const eyeOrigin: Vec3 = { x: botPos.x, y: botPos.y + 1.1, z: botPos.z };

            for (const deg of probeAnglesDeg) {
              const rad = baseYaw + (deg * Math.PI) / 180;
              const dx = Math.sin(rad);
              const dz = Math.cos(rad);
              let clearDist = 0;
              for (const d of [1.2, 2.4, 3.6]) {
                const pt: Vec3 = { x: eyeOrigin.x + dx * d, y: eyeOrigin.y, z: eyeOrigin.z + dz * d };
                if (hasLineOfSight(eyeOrigin, pt, blocks, smokeOccluders, spatialGrid)) {
                  clearDist = d;
                } else {
                  break;
                }
              }
              const forwardAlign = dx * _toTarget.x + dz * _toTarget.z;
              const score = clearDist + forwardAlign * 0.5;
              if (score > bestProbeScore) {
                bestProbeScore = score;
                bestProbeDirX = dx;
                bestProbeDirZ = dz;
              }
            }

            let nearestCollider: AABBCollider | null = null;
            let minDistToWall = Infinity;
            for (const col of colliders) {
              const cx = Math.max(col.minX, Math.min(botPos.x, col.maxX));
              const cz = Math.max(col.minZ, Math.min(botPos.z, col.maxZ));
              const d = Math.hypot(botPos.x - cx, botPos.z - cz);
              if (d < minDistToWall) {
                minDistToWall = d;
                nearestCollider = col;
              }
            }

            if (nearestCollider && minDistToWall < KINEMATICS.CAPSULE_RADIUS + 0.35) {
              const cx = Math.max(nearestCollider.minX, Math.min(botPos.x, nearestCollider.maxX));
              const cz = Math.max(nearestCollider.minZ, Math.min(botPos.z, nearestCollider.maxZ));
              let nx = botPos.x - cx;
              let nz = botPos.z - cz;
              const len = Math.hypot(nx, nz);
              if (len > 0.001) {
                nx /= len;
                nz /= len;
              } else {
                nx = bestProbeDirX;
                nz = bestProbeDirZ;
              }

              const tan1X = -nz;
              const tan1Z = nx;
              const tan2X = nz;
              const tan2Z = -nx;
              const dot1 = tan1X * _toTarget.x + tan1Z * _toTarget.z;
              const chosenTanX = dot1 >= 0 ? tan1X : tan2X;
              const chosenTanZ = dot1 >= 0 ? tan1Z : tan2Z;

              state.unstuckDir
                .set(
                  chosenTanX * 0.55 + bestProbeDirX * 0.3 + nx * 0.35,
                  0,
                  chosenTanZ * 0.55 + bestProbeDirZ * 0.3 + nz * 0.35
                )
                .normalize();
              state.unstuckDuration = 0.75;
            } else {
              _stepNormal.set(bestProbeDirX, 0, bestProbeDirZ);
              state.unstuckDir.copy(_stepNormal).normalize();
              state.unstuckDuration = 0.65;
            }

            // Stage 2 (~1.1s stuck): Jump/crouch clearance & reciprocal right-hand passing
            if (state.consecutiveStuckCount >= 2) {
              if (state.vy === 0) {
                state.vy = KINEMATICS.JUMP_VELOCITY * 0.88;
              }
              const rightX = -_toTarget.z;
              const rightZ = _toTarget.x;
              state.unstuckDir.lerp(new THREE.Vector3(rightX, 0, rightZ), 0.45).normalize();
            }

            // Stage 3 (~1.8s stuck): Record blocked edge for 8s and immediately replan via A*
            if (state.consecutiveStuckCount >= 3 && state.path.length > 0) {
              const curNode = findNearestNavNode(
                { x: botPos.x, y: botPos.y, z: botPos.z },
                undefined,
                blocks,
                this.mapConfig.navGraph
              );
              const wpNode = findNearestNavNode(targetWaypoint, undefined, blocks, this.mapConfig.navGraph);
              if (curNode && wpNode && curNode.id !== wpNode.id) {
                state.blockedEdges.set(`${curNode.id}->${wpNode.id}`, roundElapsed + 8.0);
              }
              const goal = state.path[state.path.length - 1];
              state.path = findPathAStar(
                { x: botPos.x, y: botPos.y, z: botPos.z },
                goal,
                undefined,
                blocks,
                this.mapConfig.navGraph,
                astarOpts
              );
              state.pathIndex = 0;
              state.consecutiveStuckCount = 0;
            }
          } else {
            state.consecutiveStuckCount = 0;
          }
          state.lastDisplacementPos.copy(botPos);
          state.stuckTimer = 0;
        }

        if (state.unstuckDuration > 0) {
          const probeDist = Math.min(distToWaypoint, 2.4);
          const probeTargetX = botPos.x + _toTarget.x * probeDist;
          const probeTargetZ = botPos.z + _toTarget.z * probeDist;
          const eyeA = { x: botPos.x, y: botPos.y + 1.2, z: botPos.z };
          const perpX = -_toTarget.z * 0.35;
          const perpZ = _toTarget.x * 0.35;
          const clearL = hasLineOfSight(
            { x: eyeA.x + perpX, y: eyeA.y, z: eyeA.z + perpZ },
            { x: probeTargetX + perpX, y: eyeA.y, z: probeTargetZ + perpZ },
            blocks,
            smokeOccluders,
            spatialGrid
          );
          const clearR = hasLineOfSight(
            { x: eyeA.x - perpX, y: eyeA.y, z: eyeA.z - perpZ },
            { x: probeTargetX - perpX, y: eyeA.y, z: probeTargetZ - perpZ },
            blocks,
            smokeOccluders,
            spatialGrid
          );
          if (clearL && clearR) {
            state.unstuckDuration = 0;
          } else {
            state.unstuckDuration -= clampedDt;
            _toTarget.lerp(state.unstuckDir, 0.72).normalize();
          }
        }

        // Smooth non-deadlocking lateral corridor separation (never stalls to speed 0)
        _otherPositionsScratch.length = 0;
        for (let j = 0; j < bots.length; j++) {
          if (j === bIdx || bots[j].isDead) continue;
          const op = bots[j].mesh.position;
          _otherPositionsScratch.push({ x: op.x, y: op.y, z: op.z });
        }
        const sep = BotBrain.computeCorridorSeparation(
          { x: botPos.x, y: botPos.y, z: botPos.z },
          _toTarget.x,
          _toTarget.z,
          bIdx,
          _otherPositionsScratch
        );
        currentSpeed *= sep.speedMultiplier;

        const moveRes = this.applyHorizontalMovement(
          bot,
          state,
          sep.dirX,
          sep.dirZ,
          currentSpeed,
          clampedDt,
          colliders
        );
        isMoving = moveRes.isMoving;
        actualSpeed = moveRes.speed;

        // Tactical crosshair placement while moving:
        // 1. If investigating a sound cue, look smoothly toward the sound.
        // 2. Otherwise slice the upcoming corner (pre-aim next corridor node when approaching a turn).
        let lookYaw: number;
        if (state.soundInvestigateTarget) {
          lookYaw = Math.atan2(
            state.soundInvestigateTarget.x - botPos.x,
            state.soundInvestigateTarget.z - botPos.z
          );
        } else if (distToWaypoint < 3.8 && state.pathIndex < state.path.length - 1) {
          const nextCorner = state.path[state.pathIndex + 1];
          lookYaw = Math.atan2(nextCorner.x - botPos.x, nextCorner.z - botPos.z);
        } else {
          lookYaw = Math.atan2(targetWaypoint.x - botPos.x, targetWaypoint.z - botPos.z);
        }

        if (state.antiFlashTurnTimer <= 0) {
          const aimRes = BotBrain.stepHumanAim({
            currentYaw: state.currentYaw,
            currentPitch: state.currentPitch,
            desiredYaw: lookYaw,
            desiredPitch: 0,
            dt: clampedDt,
            slewRateDegPerSec: Math.max(260, state.archetype.slewRateDegPerSec * 0.72),
          });
          state.currentYaw = aimRes.nextYaw;
          state.currentPitch = aimRes.nextPitch;
          state.targetYaw = lookYaw;
          bot.mesh.rotation.y = state.currentYaw;
        }
      }

      bot.rig?.update(clampedDt, {
        isMoving,
        speed: actualSpeed,
        isDead: false,
        healthRatio: Math.max(0, bot.health / bot.maxHealth),
        team: bot.team,
        name: bot.name,
        isCrouching: state.isCrouching,
        isReloading: state.isReloading,
        pitch: state.currentPitch,
        cameraDistance: camDist,
        isBehindCamera,
        velocity: { x: bot.vx, z: bot.vz },
      });
    }
  }
}

function dist3D(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
