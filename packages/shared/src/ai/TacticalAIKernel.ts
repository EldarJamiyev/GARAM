import type { MapBlockCollider, Vec3 } from '../maps/DeCitadelData.js';
import type { MapBounds } from '../physics/KinematicPlayerController.js';
import type { NavNode } from '../maps/TacticalNavGraph.js';
import { findNearestNavNode } from '../maps/TacticalNavGraph.js';
import type { SmokeOccluder } from '../physics/RaycastEngine.js';
import { hasLineOfSight } from '../physics/RaycastEngine.js';
import type { SpatialGrid } from '../physics/SpatialGrid.js';
import { WEAPONS } from '../constants/weapons.js';
import { ECONOMY } from '../constants/economy.js';
import { KINEMATICS } from '../constants/kinematics.js';
import {
  BotBrain,
  createAimState,
  type AimState,
  type CombatFootworkPhase,
  type PerceptionConfig,
  type TacticalFSMState,
} from '../simulation/BotBrain.js';
import type { BotStrategyRoutes } from '../simulation/BotRoundStrategy.js';
import {
  getDifficultyProfile,
  getDifficultySettings,
  type BotDifficulty,
  type BotFiringPolicy,
  type BotProfile,
} from './BotProfiles.js';
import {
  computeLookAheadSteer,
  createStuckMonitor,
  findTacticalPath,
  updateStuckMonitor,
  type ActiveFireHazard,
  type StuckMonitorState,
  type TeamSide,
} from './NavigationEngine.js';
import {
  evaluateAcousticPerception,
  evaluateMultiPointVisibility,
  TargetMemoryStore,
  type AcousticEvent,
} from './SensoryMemory.js';
import {
  computeCounterStrafeInput,
  computeWeaponRecoilCompensation,
  evaluateWeaponFiringDiscipline,
  scoreTargetThreat,
  type ThreatCandidate,
} from './CombatController.js';
import {
  planGrenadeTrajectory,
  type TacticalGrenadeType,
} from './UtilityPlanner.js';
import { TacticalBlackboard, type BlackboardBombState } from './TacticalBlackboard.js';
import {
  createTacticalBehaviorTree,
  type BTNode,
  type TacticalBTContext,
} from './TacticalBehaviorTree.js';
import type { YapbWasmRuntime } from './YapbWasmRuntime.js';

/**
 * Deterministic mulberry32 PRNG for reproducible AI simulations.
 */
export class SeededRng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0 || 0x6d2b79f5;
  }

  public next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  public range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }
}

export interface BotInventoryState {
  cash: number;
  primaryWeaponId: string | null;
  secondaryWeaponId: string;
  activeWeaponId: string;
  armor: number;
  hasHelmet: boolean;
  hasDefuseKit: boolean;
  utilities: Record<TacticalGrenadeType, number>;
  ammoByWeapon: Record<string, { clip: number; reserve: number }>;
}

export function createInitialBotInventory(team: TeamSide, startingCash = ECONOMY.startingCash): BotInventoryState {
  const secondary = team === 'Vanguard' ? 'usp-s' : 'glock-18';
  const secDef = WEAPONS[secondary];
  return {
    cash: Math.max(0, Math.min(ECONOMY.maxCash, startingCash)),
    primaryWeaponId: null,
    secondaryWeaponId: secondary,
    activeWeaponId: secondary,
    armor: 0,
    hasHelmet: false,
    hasDefuseKit: false,
    utilities: { smoke: 0, flash: 0, he: 0, molotov: 0 },
    ammoByWeapon: {
      [secondary]: {
        clip: secDef?.magCapacity ?? 12,
        reserve: secDef?.reserveAmmo ?? 24,
      },
    },
  };
}

/**
 * Authoritative affordability-enforced bot buy logic driven strictly by WEAPONS and ECONOMY prices.
 * Never grants unpaid weapons or armor; coordinates eco/force/full buys with team average cash.
 */
export function purchaseBotLoadout(params: {
  inventory: BotInventoryState;
  team: TeamSide;
  teamAverageCash: number;
  roundNumber: number;
  lossStreak: number;
  rolePreference: 'entry' | 'support' | 'lurk' | 'anchor' | 'rotate' | 'sniper';
  utilityIntelligence: number;
}): BotInventoryState {
  const { inventory, team, teamAverageCash, roundNumber, lossStreak, rolePreference, utilityIntelligence } = params;

  // Ensure secondary weapon always has valid ammo entry
  const secId = inventory.secondaryWeaponId || (team === 'Vanguard' ? 'usp-s' : 'glock-18');
  const secDef = WEAPONS[secId];
  if (secDef && !inventory.ammoByWeapon[secId]) {
    inventory.ammoByWeapon[secId] = { clip: secDef.magCapacity, reserve: secDef.reserveAmmo };
  }

  // Refill owned weapons cleanly on round reset
  if (inventory.primaryWeaponId && WEAPONS[inventory.primaryWeaponId]) {
    const pDef = WEAPONS[inventory.primaryWeaponId];
    inventory.ammoByWeapon[inventory.primaryWeaponId] = {
      clip: pDef.magCapacity,
      reserve: pDef.reserveAmmo,
    };
  }
  if (secDef) {
    inventory.ammoByWeapon[secId] = { clip: secDef.magCapacity, reserve: secDef.reserveAmmo };
  }

  // Pistol round (Round 1 or Halftime Round 13): buy Kevlar or Defuse Kit + utility, never primary
  const isPistolRound = roundNumber === 1 || roundNumber === ECONOMY.halfTimeRound + 1;
  if (isPistolRound) {
    if (inventory.armor < 50 && inventory.cash >= ECONOMY.prices.kevlar) {
      inventory.cash -= ECONOMY.prices.kevlar;
      inventory.armor = 100;
    } else if (team === 'Vanguard' && !inventory.hasDefuseKit && inventory.cash >= ECONOMY.prices.defuseKit) {
      inventory.cash -= ECONOMY.prices.defuseKit;
      inventory.hasDefuseKit = true;
    }
    if (inventory.utilities.smoke === 0 && inventory.cash >= ECONOMY.prices.smokeGrenade) {
      inventory.cash -= ECONOMY.prices.smokeGrenade;
      inventory.utilities.smoke = 1;
    }
    if (inventory.utilities.flash === 0 && inventory.cash >= ECONOMY.prices.flashbang) {
      inventory.cash -= ECONOMY.prices.flashbang;
      inventory.utilities.flash = 1;
    }
    inventory.activeWeaponId = inventory.primaryWeaponId ?? secId;
    return inventory;
  }

  const ecoDecisions = BotBrain.evaluateTeamEconomy(
    [inventory.cash, teamAverageCash],
    lossStreak,
    roundNumber,
    team === 'Vanguard'
  );
  const eco = ecoDecisions[0] ?? {
    ecoState: 'FORCE_BUY' as const,
    primaryWeaponId: secId,
    buyArmor: inventory.cash >= ECONOMY.prices.kevlar,
    buyHelmet: inventory.cash >= ECONOMY.prices.kevlarHelmetCombo,
    buyDefuseKit: team === 'Vanguard' && inventory.cash >= 1350,
  };

  // 1. Armor / Helmet (strictly charged against cash)
  if (eco.buyHelmet && !inventory.hasHelmet) {
    if (inventory.armor >= 85 && inventory.cash >= ECONOMY.prices.helmet) {
      inventory.cash -= ECONOMY.prices.helmet;
      inventory.hasHelmet = true;
      inventory.armor = 100;
    } else if (inventory.cash >= ECONOMY.prices.kevlarHelmetCombo) {
      inventory.cash -= ECONOMY.prices.kevlarHelmetCombo;
      inventory.armor = 100;
      inventory.hasHelmet = true;
    } else if (inventory.armor < 65 && inventory.cash >= ECONOMY.prices.kevlar) {
      inventory.cash -= ECONOMY.prices.kevlar;
      inventory.armor = 100;
    }
  } else if (eco.buyArmor && inventory.armor < 65 && inventory.cash >= ECONOMY.prices.kevlar) {
    inventory.cash -= ECONOMY.prices.kevlar;
    inventory.armor = 100;
  }

  // 2. Primary weapon upgrade if unowned
  if (!inventory.primaryWeaponId && eco.ecoState !== 'ECO_SAVE') {
    const candidates: string[] = [];
    if (rolePreference === 'sniper' && eco.ecoState === 'FULL_BUY') {
      candidates.push('sovereign-awp');
    }
    if (eco.ecoState === 'FULL_BUY') {
      if (team === 'Syndicate') {
        candidates.push('garam-47', 'defender-galil', 'mp9');
      } else {
        candidates.push('vanguard-m4', 'm4a4', 'clarion-famas', 'mp9');
      }
    } else {
      // FORCE_BUY
      candidates.push(team === 'Syndicate' ? 'defender-galil' : 'clarion-famas', 'mp9', 'mp5-navy');
    }

    for (const candidateId of candidates) {
      const def = WEAPONS[candidateId];
      if (!def || def.price <= 0) continue;
      if (inventory.cash >= def.price) {
        inventory.cash -= def.price;
        inventory.primaryWeaponId = candidateId;
        inventory.ammoByWeapon[candidateId] = {
          clip: def.magCapacity,
          reserve: def.reserveAmmo,
        };
        break;
      }
    }
  } else if (!inventory.primaryWeaponId && eco.ecoState === 'ECO_SAVE') {
    // Eco pistol upgrade if comfortably above $1900 save floor
    const deagle = WEAPONS['desert-eagle'];
    if (deagle && inventory.cash >= 2600 && inventory.secondaryWeaponId !== 'desert-eagle') {
      inventory.cash -= deagle.price;
      inventory.secondaryWeaponId = 'desert-eagle';
      inventory.ammoByWeapon['desert-eagle'] = {
        clip: deagle.magCapacity,
        reserve: deagle.reserveAmmo,
      };
    }
  }

  // 3. Defuse kit for Vanguard defenders
  if (
    team === 'Vanguard' &&
    !inventory.hasDefuseKit &&
    (eco.buyDefuseKit || rolePreference === 'anchor' || rolePreference === 'rotate') &&
    inventory.cash >= ECONOMY.prices.defuseKit
  ) {
    inventory.cash -= ECONOMY.prices.defuseKit;
    inventory.hasDefuseKit = true;
  }

  // 4. Utility purchases scaled by utilityIntelligence & remaining budget
  const reserveFloor = eco.ecoState === 'ECO_SAVE' ? 1900 : 0;
  const maxNades = utilityIntelligence >= 70 ? 3 : utilityIntelligence >= 45 ? 2 : 1;
  let currentNades =
    inventory.utilities.smoke +
    inventory.utilities.flash +
    inventory.utilities.he +
    inventory.utilities.molotov;

  const tryBuyNade = (type: TacticalGrenadeType, price: number): void => {
    if (currentNades >= maxNades) return;
    if (inventory.utilities[type] >= (type === 'flash' ? 2 : 1)) return;
    if (inventory.cash - price < reserveFloor) return;
    inventory.cash -= price;
    inventory.utilities[type]++;
    currentNades++;
  };

  tryBuyNade('smoke', ECONOMY.prices.smokeGrenade);
  tryBuyNade('flash', ECONOMY.prices.flashbang);
  tryBuyNade('he', ECONOMY.prices.heGrenade);
  tryBuyNade('molotov', team === 'Vanguard' ? ECONOMY.prices.incendiary : ECONOMY.prices.molotov);

  inventory.activeWeaponId = inventory.primaryWeaponId ?? inventory.secondaryWeaponId;
  return inventory;
}

export interface BotEntitySnapshot {
  id: string;
  team: TeamSide;
  position: Vec3;
  velocity: Vec3;
  yaw: number;
  pitch: number;
  health: number;
  armor: number;
  isAlive: boolean;
  isCrouching: boolean;
  activeWeaponId: string;
  ammoInMag: number;
  reserveAmmo: number;
  isReloading: boolean;
  isScoped: boolean;
  blindTimerSec: number;
  hasDefuseKit: boolean;
  isPlanting?: boolean;
  isDefusing?: boolean;
  isCarryingBomb?: boolean;
  isCarryingHostage?: boolean;
  profileName?: string;
  difficulty?: BotDifficulty;
  firingPolicy?: BotFiringPolicy;
}

export interface TacticalKernelWorldInput {
  dt: number;
  simTimeSec: number;
  remainingRoundSec: number;
  isFreezeTime: boolean;
  objectiveType: 'bomb' | 'hostage' | 'elimination';
  entities: readonly BotEntitySnapshot[];
  blocks: MapBlockCollider[];
  spatialGrid?: SpatialGrid;
  bounds?: MapBounds;
  activeSmokes: readonly SmokeOccluder[];
  activeFires: readonly ActiveFireHazard[];
  bomb: BlackboardBombState;
  hostagePositions?: readonly Vec3[];
  rescueZoneCenter?: Vec3;
  acousticEvents?: readonly AcousticEvent[];
  recentDamageByVictim?: ReadonlyMap<string, { attackerId: string; timestampSec: number }>;
  botInventories?: ReadonlyMap<string, BotInventoryState>;
}

export interface BotTickCommand {
  botId: string;
  forward: number;
  right: number;
  jump: boolean;
  crouch: boolean;
  walk: boolean;
  yaw: number;
  pitch: number;
  aimDir: Vec3;
  fire: boolean;
  reload: boolean;
  scope: boolean;
  selectWeaponId: string;
  plantBomb: boolean;
  defuseBomb: boolean;
  throwGrenade?: {
    type: TacticalGrenadeType;
    origin: Vec3;
    velocity: Vec3;
    targetPos: Vec3;
  };
  fsmState: TacticalFSMState;
  btAction: TacticalBTContext['selectedAction'];
  activeTargetId: string | null;
  goalPos: Vec3 | null;
}

export interface TacticalAIMetrics {
  totalTicks: number;
  totalStepCpuMs: number;
  maxTickCpuMs: number;
  lastTickCpuMs: number;
  totalRaycasts: number;
  totalAStarExpansions: number;
  totalReplans: number;
  totalStuckRecoveries: number;
  stateTimeSec: Partial<Record<TacticalFSMState, number>>;
}

interface InternalBotAgent {
  botId: string;
  ordinal: number;
  team: TeamSide;
  profile: BotProfile;
  difficulty: BotDifficulty;
  firingPolicy: BotFiringPolicy;
  aimState: AimState;
  memory: TargetMemoryStore;
  stuckMonitor: StuckMonitorState;
  fsmState: TacticalFSMState;
  btAction: TacticalBTContext['selectedAction'];
  footworkPhase: CombatFootworkPhase;
  footworkTimer: number;
  strafeSign: number;
  activePath: Vec3[];
  waypointIndex: number;
  goalPos: Vec3 | null;
  lastReplanSec: number;
  activeTargetId: string | null;
  activeTargetPoint: Vec3 | null;
  activeTargetVisible: boolean;
  activeTargetReactionReady: boolean;
  consecutiveShots: number;
  lastShotTimeSec: number;
  lastGrenadeThrowSec: number;
  nextVisionCheckSec: number;
  nextDecisionSec: number;
  cachedWatchYaw: number;
  flankTimerSec: number;
}

function getHighResMs(): number {
  const perf = (globalThis as { performance?: { now(): number } }).performance;
  return perf ? perf.now() : Date.now();
}

function computeYawPitchToPoint(fromEye: Vec3, target: Vec3): { yaw: number; pitch: number } {
  const dx = target.x - fromEye.x;
  const dy = target.y - fromEye.y;
  const dz = target.z - fromEye.z;
  const horiz = Math.hypot(dx, dz) || 1e-4;
  return {
    yaw: Math.atan2(-dx, -dz),
    pitch: Math.max(-1.15, Math.min(1.15, Math.atan2(dy, horiz))),
  };
}

/**
 * Pure deterministic multi-frequency Tactical AI Kernel for GARAM.
 * Runs identically in headless Node.js simulations, authoritative `@garam/server` 64 Hz rooms,
 * and offline `@garam/client` practice matches.
 */
export class TacticalAIKernel {
  public readonly navGraph: Record<string, NavNode>;
  public readonly routes: BotStrategyRoutes;
  public readonly rng: SeededRng;
  public readonly blackboards: Record<TeamSide, TacticalBlackboard>;
  public readonly metrics: TacticalAIMetrics;

  private readonly agents = new Map<string, InternalBotAgent>();
  private readonly btRoot: BTNode<TacticalBTContext>;
  private readonly bombsites: { A: Vec3; B: Vec3 };
  private lastStrategyTickSec = -999;
  private processedAcousticIds = new Set<string>();
  private tickCounter = 0;
  private yapbRuntime: YapbWasmRuntime | null = null;
  private yapbMapName = 'de_dust2';
  private readonly yapbEntityToSlot = new Map<string, number>();
  private readonly yapbSlotToEntity = new Map<number, string>();

  constructor(params: {
    navGraph: Record<string, NavNode>;
    routes: BotStrategyRoutes;
    bombsites: { A: Vec3; B: Vec3 };
    seed: number;
    roundId: number;
    vanguardBotIds: readonly string[];
    syndicateBotIds: readonly string[];
  }) {
    this.navGraph = params.navGraph;
    this.routes = params.routes;
    this.bombsites = {
      A: { ...params.bombsites.A },
      B: { ...params.bombsites.B },
    };
    this.rng = new SeededRng(params.seed);
    this.btRoot = createTacticalBehaviorTree();
    this.blackboards = {
      Vanguard: new TacticalBlackboard({
        teamId: 'Vanguard',
        roundId: params.roundId,
        seed: params.seed ^ 0x9e3779b9,
        memberIds: params.vanguardBotIds,
        routes: params.routes,
      }),
      Syndicate: new TacticalBlackboard({
        teamId: 'Syndicate',
        roundId: params.roundId,
        seed: params.seed ^ 0x85ebca6b,
        memberIds: params.syndicateBotIds,
        routes: params.routes,
      }),
    };
    this.metrics = {
      totalTicks: 0,
      totalStepCpuMs: 0,
      maxTickCpuMs: 0,
      lastTickCpuMs: 0,
      totalRaycasts: 0,
      totalAStarExpansions: 0,
      totalReplans: 0,
      totalStuckRecoveries: 0,
      stateTimeSec: {},
    };
  }

  public attachYapbRuntime(runtime: YapbWasmRuntime | null, mapName = 'de_dust2'): void {
    this.yapbRuntime = runtime;
    this.yapbMapName = mapName;
    this.yapbEntityToSlot.clear();
    this.yapbSlotToEntity.clear();
    if (runtime) {
      runtime.syncNavGraph(this.navGraph, mapName);
    }
  }

  public getYapbRuntime(): YapbWasmRuntime | null {
    return this.yapbRuntime;
  }

  public resetForRound(
    roundId: number,
    seed: number,
    vanguardBotIds: readonly string[],
    syndicateBotIds: readonly string[]
  ): void {
    this.blackboards.Vanguard.resetForRound(roundId, seed ^ 0x9e3779b9, vanguardBotIds);
    this.blackboards.Syndicate.resetForRound(roundId, seed ^ 0x85ebca6b, syndicateBotIds);
    this.agents.clear();
    this.processedAcousticIds.clear();
    this.lastStrategyTickSec = -999;
    this.yapbEntityToSlot.clear();
    this.yapbSlotToEntity.clear();
    if (this.yapbRuntime) {
      this.yapbRuntime.syncNavGraph(this.navGraph, this.yapbMapName);
    }
  }

  private getOrCreateAgent(entity: BotEntitySnapshot, ordinal: number): InternalBotAgent {
    let agent = this.agents.get(entity.id);
    if (agent) {
      if (entity.difficulty && entity.difficulty !== agent.difficulty) {
        agent.difficulty = entity.difficulty;
        agent.profile = getDifficultyProfile(entity.profileName ?? entity.id, entity.difficulty);
      }
      if (entity.firingPolicy) {
        agent.firingPolicy = entity.firingPolicy;
      }
      return agent;
    }

    const diff: BotDifficulty = entity.difficulty ?? 'VETERAN';
    const profile = getDifficultyProfile(entity.profileName ?? entity.id, diff);
    agent = {
      botId: entity.id,
      ordinal,
      team: entity.team,
      profile,
      difficulty: diff,
      firingPolicy: entity.firingPolicy ?? 'combat',
      aimState: createAimState(entity.yaw, entity.pitch),
      memory: new TargetMemoryStore(),
      stuckMonitor: createStuckMonitor(entity.position),
      fsmState: 'IDLE',
      btAction: 'PATROL',
      footworkPhase: 'HOLD_FIRE',
      footworkTimer: 0.35,
      strafeSign: ordinal % 2 === 0 ? 1 : -1,
      activePath: [],
      waypointIndex: 0,
      goalPos: null,
      lastReplanSec: -10,
      activeTargetId: null,
      activeTargetPoint: null,
      activeTargetVisible: false,
      activeTargetReactionReady: false,
      consecutiveShots: 0,
      lastShotTimeSec: -10,
      lastGrenadeThrowSec: -10,
      // Stagger perception checks across 3 slots so 10 bots never spike raycasts on the same tick
      nextVisionCheckSec: (ordinal % 3) * (1 / 64),
      nextDecisionSec: (ordinal % 4) * (1 / 64),
      cachedWatchYaw: entity.yaw,
      flankTimerSec: 0,
    };
    this.agents.set(entity.id, agent);
    return agent;
  }

  public getAgentState(botId: string): {
    fsmState: TacticalFSMState;
    activeTargetId: string | null;
    goalPos: Vec3 | null;
    aimState: AimState;
  } | null {
    const a = this.agents.get(botId);
    if (!a) return null;
    return {
      fsmState: a.fsmState,
      activeTargetId: a.activeTargetId,
      goalPos: a.goalPos ? { ...a.goalPos } : null,
      aimState: { ...a.aimState },
    };
  }

  /**
   * Executes one deterministic AI kernel step for all specified bot IDs.
   */
  public step(
    botIds: readonly string[],
    world: TacticalKernelWorldInput
  ): Map<string, BotTickCommand> {
    const t0 = getHighResMs();
    this.tickCounter++;
    const commands = new Map<string, BotTickCommand>();

    const entityById = new Map<string, BotEntitySnapshot>();
    const byTeam: Record<TeamSide, BotEntitySnapshot[]> = { Vanguard: [], Syndicate: [] };
    for (let i = 0; i < world.entities.length; i++) {
      const e = world.entities[i];
      entityById.set(e.id, e);
      byTeam[e.team].push(e);
    }

    const botIdSet = new Set<string>(botIds);
    if (this.yapbRuntime) {
      this.syncYapbWorldState(botIds, botIdSet, world, entityById);
    }

    // 1. 10 Hz Team Strategy / Blackboard Coordinator
    if (world.simTimeSec - this.lastStrategyTickSec >= 0.10 || this.lastStrategyTickSec < 0) {
      const stratDt = this.lastStrategyTickSec < 0 ? world.dt : world.simTimeSec - this.lastStrategyTickSec;
      this.lastStrategyTickSec = world.simTimeSec;

      for (const team of ['Vanguard', 'Syndicate'] as const) {
        this.blackboards[team].update({
          dt: stratDt,
          simTimeSec: world.simTimeSec,
          remainingSec: world.remainingRoundSec,
          isFreezeTime: world.isFreezeTime,
          allies: byTeam[team].map((e) => ({ id: e.id, position: e.position, alive: e.isAlive })),
          bomb: world.bomb,
        });
      }
    }

    // Filter newly arrived acoustic events
    const newAcoustics: AcousticEvent[] = [];
    if (world.acousticEvents && world.acousticEvents.length > 0) {
      for (let i = 0; i < world.acousticEvents.length; i++) {
        const ev = world.acousticEvents[i];
        if (this.processedAcousticIds.has(ev.id)) continue;
        this.processedAcousticIds.add(ev.id);
        newAcoustics.push(ev);
      }
      if (this.processedAcousticIds.size > 400) {
        this.processedAcousticIds.clear();
      }
    }

    // 2. Step each bot (with per-tick replan caps to eliminate tick-0 and plant-transition spikes)
    let nonUrgentReplansThisTick = 0;
    let totalReplansThisTick = 0;
    const maxNonUrgentReplansPerTick = 3;
    const maxTotalReplansPerTick = 4;
    for (let bIdx = 0; bIdx < botIds.length; bIdx++) {
      const botId = botIds[bIdx];
      const bot = entityById.get(botId);
      if (!bot) continue;

      const agent = this.getOrCreateAgent(bot, bIdx);
      const blackboard = this.blackboards[bot.team];
      const enemyTeam: TeamSide = bot.team === 'Vanguard' ? 'Syndicate' : 'Vanguard';
      const enemies = byTeam[enemyTeam];
      const allies = byTeam[bot.team];
      const inv = world.botInventories?.get(botId);

      if (!bot.isAlive) {
        agent.fsmState = 'DEAD';
        agent.btAction = 'DEAD';
        blackboard.claimTarget(botId, null);
        commands.set(botId, {
          botId,
          forward: 0,
          right: 0,
          jump: false,
          crouch: false,
          walk: false,
          yaw: bot.yaw,
          pitch: bot.pitch,
          aimDir: { x: -Math.sin(bot.yaw), y: 0, z: -Math.cos(bot.yaw) },
          fire: false,
          reload: false,
          scope: false,
          selectWeaponId: bot.activeWeaponId,
          plantBomb: false,
          defuseBomb: false,
          fsmState: 'DEAD',
          btAction: 'DEAD',
          activeTargetId: null,
          goalPos: null,
        });
        continue;
      }

      const eyeY = bot.position.y + (bot.isCrouching ? KINEMATICS.EYE_HEIGHT_CROUCH : KINEMATICS.EYE_HEIGHT_STAND);
      const botEye: Vec3 = { x: bot.position.x, y: eyeY, z: bot.position.z };
      const horizSpeed = Math.hypot(bot.velocity.x, bot.velocity.z);
      const diffSettings = getDifficultySettings(agent.difficulty);

      // Process acoustic cues into uncertain hypotheses (never exact coordinates)
      for (let ai = 0; ai < newAcoustics.length; ai++) {
        const hyp = evaluateAcousticPerception(
          bot.position,
          bot.team,
          agent.profile.spatialAwareness,
          newAcoustics[ai],
          world.blocks,
          world.spatialGrid
        );
        if (hyp) {
          agent.memory.recordAcousticHypothesis(hyp);
          if (hyp.confidence >= 0.55) {
            blackboard.reportEnemy(
              {
                enemyId: hyp.sourceId,
                position: hyp.estimatedPosition,
                timestampSec: hyp.timestampSec,
                confidence: hyp.confidence,
                source: 'acoustic',
                reportedById: botId,
              },
              this.navGraph,
              world.blocks
            );
          }
        }
      }

      // 3. Staggered 20 Hz Visual Perception + Threat Scoring
      const perceptionConfig: PerceptionConfig = {
        halfFovDeg: 52,
        fovealHalfFovDeg: 30,
        baseReactionMs: Math.round(diffSettings.reactionDelaySec * 1000),
        peripheralPenaltyMs: 110,
        distancePenaltyMsPer10m: 24,
        surprisePenaltyMs: 75,
        exposureConfirmMs: 65,
      };

      if (world.simTimeSec >= agent.nextVisionCheckSec) {
        const visionDtMs = 50;
        agent.nextVisionCheckSec = world.simTimeSec + 0.05;
        agent.memory.tick(world.simTimeSec, agent.profile.attentionRetention);

        const recentDmg = world.recentDamageByVictim?.get(botId);
        const candidates: ThreatCandidate[] = [];

        for (let ei = 0; ei < enemies.length; ei++) {
          const en = enemies[ei];
          if (!en.isAlive) {
            agent.memory.remove(en.id);
            continue;
          }

          const enEye: Vec3 = {
            x: en.position.x,
            y: en.position.y + (en.isCrouching ? KINEMATICS.EYE_HEIGHT_CROUCH : KINEMATICS.EYE_HEIGHT_STAND),
            z: en.position.z,
          };

          const vis = evaluateMultiPointVisibility({
            botEye,
            botYaw: agent.aimState.currentYaw,
            targetFeet: en.position,
            targetEye: enEye,
            targetCrouched: en.isCrouching,
            targetVel: en.velocity,
            blocks: world.blocks,
            activeSmokes: world.activeSmokes,
            spatialGrid: world.spatialGrid,
            perceptionConfig,
            isBotMovingOrTurning: horizSpeed > 1.8 || Math.abs(agent.aimState.yawVelocity) > 2.0,
            isBlinded: bot.blindTimerSec > 0.35,
            flashAlpha: Math.min(1, bot.blindTimerSec / 2.5),
          });
          this.metrics.totalRaycasts += vis.raycastsExecuted;

          if (vis.visible && vis.bestPoint) {
            const mem = agent.memory.recordSighting({
              targetId: en.id,
              position: en.position,
              velocity: en.velocity,
              simTimeSec: world.simTimeSec,
              dtMs: visionDtMs,
              reactionThresholdMs: vis.perception.effectiveReactionMs,
              weaponThreatId: en.activeWeaponId,
              isObjectiveThreat: Boolean(en.isPlanting || en.isDefusing || en.isCarryingBomb || en.isCarryingHostage),
            });

            // Share confirmed sighting to team blackboard
            blackboard.reportEnemy(
              {
                enemyId: en.id,
                position: en.position,
                timestampSec: world.simTimeSec,
                confidence: 1.0,
                source: 'visual',
                reportedById: botId,
              },
              this.navGraph,
              world.blocks
            );

            // Compute whether enemy is aiming toward us
            const toUsX = bot.position.x - en.position.x;
            const toUsZ = bot.position.z - en.position.z;
            const toUsLen = Math.hypot(toUsX, toUsZ) || 1;
            const enFwdX = -Math.sin(en.yaw);
            const enFwdZ = -Math.cos(en.yaw);
            const enemyFacingDot = (enFwdX * toUsX + enFwdZ * toUsZ) / toUsLen;

            candidates.push({
              targetId: en.id,
              position: en.position,
              health: en.health,
              weaponId: en.activeWeaponId,
              isVisible: true,
              reactionReady: mem.visibleExposureMs >= mem.reactionThresholdMs,
              enemyFacingDot,
              recentDamageAgeSec:
                recentDmg && recentDmg.attackerId === en.id
                  ? Math.max(0, world.simTimeSec - recentDmg.timestampSec)
                  : Infinity,
              isObjectiveActor: Boolean(en.isPlanting || en.isDefusing || en.isCarryingBomb || en.isCarryingHostage),
              teammateClaimCount: blackboard.getTeammateClaimCount(en.id, botId),
              memory: mem,
            });
          } else {
            agent.memory.markNotVisible(en.id);
          }
        }

        if (candidates.length > 0) {
          let bestScored = scoreTargetThreat(bot.position, candidates[0], agent.activeTargetId);
          for (let ci = 1; ci < candidates.length; ci++) {
            const sc = scoreTargetThreat(bot.position, candidates[ci], agent.activeTargetId);
            if (sc.score > bestScored.score) bestScored = sc;
          }
          agent.activeTargetId = bestScored.candidate.targetId;
          agent.activeTargetVisible = true;
          agent.activeTargetReactionReady = bestScored.candidate.reactionReady;
          blackboard.claimTarget(botId, agent.activeTargetId);
        } else {
          agent.activeTargetVisible = false;
          agent.activeTargetReactionReady = false;
          agent.activeTargetId = null;
          blackboard.claimTarget(botId, null);
        }
      }

      // Refresh live aim target point for currently visible enemy
      const activeEnemy = agent.activeTargetId ? entityById.get(agent.activeTargetId) : undefined;
      if (activeEnemy && activeEnemy.isAlive && agent.activeTargetVisible) {
        const enEye: Vec3 = {
          x: activeEnemy.position.x,
          y: activeEnemy.position.y + (activeEnemy.isCrouching ? KINEMATICS.EYE_HEIGHT_CROUCH : KINEMATICS.EYE_HEIGHT_STAND),
          z: activeEnemy.position.z,
        };
        agent.activeTargetPoint = BotBrain.selectAimTargetPoint(
          activeEnemy.position,
          enEye,
          activeEnemy.isCrouching,
          agent.profile.skill,
          agent.consecutiveShots,
          this.rng.next()
        );
      } else {
        agent.activeTargetPoint = null;
        agent.activeTargetVisible = false;
      }

      // 4. 15 Hz Tactical FSM + Behavior Tree Decision & Route Planning
      const order = blackboard.getOrder(botId);
      const inFire = world.activeFires.some(
        (f) =>
          f.expiresAtSec > world.simTimeSec &&
          Math.hypot(bot.position.x - f.center.x, bot.position.z - f.center.z) <= f.radius + 0.65 &&
          Math.abs(bot.position.y - f.center.y) <= 1.8
      );

      const bombPos = world.bomb.position;
      const droppedBombPos =
        world.bomb.droppedPosition ??
        (!world.bomb.planted && world.bomb.carrierIndex === -1 ? world.bomb.position : null);
      const distToBomb = bombPos ? Math.hypot(bot.position.x - bombPos.x, bot.position.z - bombPos.z) : Infinity;
      const distToDroppedBomb = droppedBombPos
        ? Math.hypot(bot.position.x - droppedBombPos.x, bot.position.z - droppedBombPos.z)
        : Infinity;
      const defuseNeededSec = bot.hasDefuseKit ? ECONOMY.defuseTimeSecKit : ECONOMY.defuseTimeSecNormal;
      const remainingBombSec = world.bomb.remainingBombSec ?? ECONOMY.bombTimerSec;

      const shouldEscapeBomb =
        world.bomb.planted &&
        bombPos !== null &&
        ((bot.team === 'Vanguard' && remainingBombSec < defuseNeededSec - 0.5 && distToBomb < 28) ||
          (bot.team === 'Syndicate' && remainingBombSec < 5.5 && distToBomb < 24));

      // Designate closest alive CT (preferring defuse kit holder when within 4m) as primary defuser
      let designatedDefuserId: string | null = null;
      let isDesignatedDefuser = false;
      if (
        world.objectiveType === 'bomb' &&
        bot.team === 'Vanguard' &&
        world.bomb.planted &&
        bombPos &&
        remainingBombSec >= defuseNeededSec - 0.4
      ) {
        let bestId = botId;
        let bestScore = distToBomb - (bot.hasDefuseKit ? 3.0 : 0);
        for (let ai = 0; ai < allies.length; ai++) {
          const mate = allies[ai];
          if (!mate.isAlive) continue;
          const d = Math.hypot(mate.position.x - bombPos.x, mate.position.z - bombPos.z);
          const score = d - (mate.hasDefuseKit ? 3.0 : 0);
          if (score < bestScore - 0.25) {
            bestScore = score;
            bestId = mate.id;
          }
        }
        designatedDefuserId = bestId;
        // Elite/Sovereign fake-defuse: if a nearby enemy T was spotted/heard within 16m in last 2.2s and fuse > 12s, pause defuse for 1.6s to pre-aim peek
        let shouldFakeDefusePeek = false;
        if (
          bestId === botId &&
          distToBomb <= 2.4 &&
          remainingBombSec > 12.0 &&
          (agent.difficulty === 'ELITE' || agent.difficulty === 'SOVEREIGN')
        ) {
          for (const rep of blackboard.knownEnemyReports.values()) {
            const age = world.simTimeSec - rep.timestampSec;
            const dEn = Math.hypot(rep.position.x - bot.position.x, rep.position.z - bot.position.z);
            if (age <= 2.4 && dEn <= 16.0 && Math.floor(world.simTimeSec * 2) % 3 === 0) {
              shouldFakeDefusePeek = true;
              break;
            }
          }
        }
        isDesignatedDefuser =
          bestId === botId &&
          !shouldFakeDefusePeek &&
          (!agent.activeTargetVisible || (distToBomb < 2.5 && remainingBombSec <= defuseNeededSec + 1.8));
      }

      const shouldProtectDefuser =
        world.objectiveType === 'bomb' &&
        bot.team === 'Vanguard' &&
        world.bomb.planted &&
        !shouldEscapeBomb &&
        !isDesignatedDefuser &&
        designatedDefuserId !== null &&
        distToBomb <= 18.0;

      // Dropped C4 retrieval for T-side (nearest 2 alive T bots retrieve + escort)
      let shouldRetrieveBomb = false;
      if (
        world.objectiveType === 'bomb' &&
        bot.team === 'Syndicate' &&
        !world.bomb.planted &&
        droppedBombPos !== null &&
        !bot.isCarryingBomb
      ) {
        let closerTeammates = 0;
        for (let ai = 0; ai < allies.length; ai++) {
          const mate = allies[ai];
          if (!mate.isAlive || mate.id === botId) continue;
          const d = Math.hypot(mate.position.x - droppedBombPos.x, mate.position.z - droppedBombPos.z);
          if (d < distToDroppedBomb - 0.1) closerTeammates++;
        }
        shouldRetrieveBomb = closerTeammates < 2;
      }

      const distSiteA = Math.hypot(bot.position.x - this.bombsites.A.x, bot.position.z - this.bombsites.A.z);
      const distSiteB = Math.hypot(bot.position.x - this.bombsites.B.x, bot.position.z - this.bombsites.B.z);
      const inPlantZone = distSiteA <= 6.2 || distSiteB <= 6.2;
      const isBombCarrier = Boolean(bot.isCarryingBomb || world.bomb.carrierId === botId);
      const shouldPlantBomb =
        world.objectiveType === 'bomb' &&
        bot.team === 'Syndicate' &&
        !world.bomb.planted &&
        isBombCarrier &&
        (inPlantZone || world.remainingRoundSec < 45) &&
        !agent.activeTargetVisible;

      const shouldDefendBomb =
        world.objectiveType === 'bomb' &&
        bot.team === 'Syndicate' &&
        world.bomb.planted &&
        bombPos !== null &&
        !shouldEscapeBomb;

      const shouldRetakeSite =
        world.objectiveType === 'bomb' &&
        bot.team === 'Vanguard' &&
        world.bomb.planted &&
        !shouldEscapeBomb &&
        !isDesignatedDefuser &&
        !shouldProtectDefuser;

      const shouldRescueHostage =
        world.objectiveType === 'hostage' &&
        bot.team === 'Vanguard' &&
        Boolean(world.hostagePositions && world.hostagePositions.length > 0);

      const invTarget = agent.memory.getHighestConfidenceInvestigation();

      // Active chasing & buddy trade-fragging: swing out within 0.4s-2.5s of teammate death/damage or fresh LKP
      let tradeOrChaseTarget: Vec3 | null = null;
      for (const rep of blackboard.knownEnemyReports.values()) {
        const age = world.simTimeSec - rep.timestampSec;
        const dRep = Math.hypot(rep.position.x - bot.position.x, rep.position.z - bot.position.z);
        if (rep.source === 'teammate_death' && age >= 0.35 && age <= 3.2 && dRep <= 22.0) {
          tradeOrChaseTarget = rep.position;
          break;
        }
        if (rep.source === 'visual' && age >= 0.25 && age <= 2.8 && dRep <= 18.0 && agent.profile.aggression >= 48) {
          tradeOrChaseTarget = rep.position;
        }
      }
      const shouldChaseTarget =
        !agent.activeTargetVisible &&
        !world.bomb.planted &&
        (tradeOrChaseTarget !== null ||
          (invTarget !== null &&
            world.simTimeSec - invTarget.lastSeenTimestampSec <= 3.0 &&
            agent.profile.aggression >= 52));

      const canThrowUtility =
        !world.isFreezeTime &&
        world.simTimeSec - agent.lastGrenadeThrowSec > 7.5 &&
        !agent.activeTargetVisible &&
        Boolean(order?.utility && order.utilityTarget) &&
        Boolean(inv && order?.utility && (inv.utilities[order.utility] ?? 0) > 0);

      const btCtx: TacticalBTContext = {
        isDead: !bot.isAlive,
        isFreezeTime: world.isFreezeTime,
        shouldEscapeBomb,
        shouldDefuseBomb: isDesignatedDefuser,
        shouldProtectDefuser,
        shouldPlantBomb,
        shouldRetrieveBomb,
        shouldDefendBomb,
        shouldRetakeSite,
        shouldRescueHostage,
        inActiveFireHazard: inFire,
        isBlindedOrReloadingCritical: bot.blindTimerSec > 0.35 || (bot.isReloading && agent.activeTargetVisible),
        isLowHealthNeedCover: bot.health < 32 && agent.activeTargetVisible && agent.profile.riskTolerance < 72,
        hasVisibleEnemy: agent.activeTargetVisible && agent.activeTargetPoint !== null,
        shouldChaseTarget,
        shouldThrowUtility: canThrowUtility,
        shouldExecuteFlank: order?.role === 'lurk' && !world.bomb.planted && world.remainingRoundSec > 35,
        hasSquadOrder: order !== null,
        hasInvestigationTarget: invTarget !== null,
        isDefensiveAnchor: bot.team === 'Vanguard' && order?.role === 'anchor',
        selectedState: 'PATROL',
        selectedAction: 'PATROL',
      };

      const prevBtAction = agent.btAction;
      let ranDecisionTick = false;
      if (world.simTimeSec >= agent.nextDecisionSec) {
        agent.nextDecisionSec = world.simTimeSec + 1 / 15;
        this.btRoot.tick(btCtx);
        agent.fsmState = btCtx.selectedState;
        agent.btAction = btCtx.selectedAction;
        ranDecisionTick = true;
      }

      // Accumulate state residency metrics
      this.metrics.stateTimeSec[agent.fsmState] =
        (this.metrics.stateTimeSec[agent.fsmState] ?? 0) + world.dt;

      // Determine tactical navigation destination at 15Hz decision ticks (or immediately on action change / missing goal)
      let desiredGoal: Vec3 | null = agent.goalPos;
      let objectiveUrgent = false;
      const shouldRecomputeGoal =
        agent.fsmState === 'FREEZE_TIME' ||
        ranDecisionTick ||
        agent.goalPos === null ||
        agent.btAction !== prevBtAction;

      if (!shouldRecomputeGoal) {
        // Keep current goalPos between 15Hz decision ticks
      } else if (agent.fsmState === 'FREEZE_TIME') {
        desiredGoal = null;
      } else if (agent.btAction === 'ESCAPE_BOMB' && bombPos) {
        const awayX = bot.position.x - bombPos.x;
        const awayZ = bot.position.z - bombPos.z;
        const len = Math.hypot(awayX, awayZ) || 1;
        const rawEscape: Vec3 = {
          x: bot.position.x + (awayX / len) * 24,
          y: bot.position.y,
          z: bot.position.z + (awayZ / len) * 24,
        };
        desiredGoal = blackboard.reserveTacticalSlot(botId, rawEscape, this.navGraph, 2.6);
        objectiveUrgent = true;
      } else if (agent.btAction === 'DEFUSE_BOMB' && bombPos) {
        desiredGoal = bombPos;
        objectiveUrgent = true;
      } else if (agent.btAction === 'PROTECT_DEFUSER' && bombPos) {
        desiredGoal = blackboard.reserveTacticalSlot(botId, bombPos, this.navGraph, 2.8);
        objectiveUrgent = true;
      } else if (agent.btAction === 'RETRIEVE_BOMB' && droppedBombPos) {
        // Nearest retriever runs straight to dropped bomb; escort holds a 2.6m separated guard slot
        let isPrimaryRetriever = true;
        for (let ai = 0; ai < allies.length; ai++) {
          const mate = allies[ai];
          if (!mate.isAlive || mate.id === botId) continue;
          const d = Math.hypot(mate.position.x - droppedBombPos.x, mate.position.z - droppedBombPos.z);
          if (d < distToDroppedBomb - 0.1) {
            isPrimaryRetriever = false;
            break;
          }
        }
        desiredGoal = isPrimaryRetriever
          ? droppedBombPos
          : blackboard.reserveTacticalSlot(botId, droppedBombPos, this.navGraph, 2.8);
        objectiveUrgent = true;
      } else if (agent.btAction === 'PLANT_BOMB') {
        const targetSiteCenter =
          order?.site === 'b'
            ? this.bombsites.B
            : order?.site === 'a'
              ? this.bombsites.A
              : distSiteA <= distSiteB
                ? this.bombsites.A
                : this.bombsites.B;
        desiredGoal = targetSiteCenter;
        objectiveUrgent = true;
      } else if (agent.btAction === 'DEFEND_BOMB' && bombPos) {
        // Post-plant T defense: if bomb is actively being defused, nearest T swings immediately onto bombPos
        if (world.bomb.isBeingDefused) {
          desiredGoal = bombPos;
          objectiveUrgent = true;
        } else {
          desiredGoal = blackboard.reserveTacticalSlot(botId, bombPos, this.navGraph, 3.0);
        }
      } else if (agent.btAction === 'RETAKE_SITE' && bombPos) {
        // Multi-lane CT retake pinch with >= 2.6m separated slots converging on planted site
        const retakeSeedPos = order?.goal ?? bombPos;
        desiredGoal = blackboard.reserveTacticalSlot(
          botId,
          distToBomb <= 14.0 ? bombPos : retakeSeedPos,
          this.navGraph,
          2.6,
          true
        );
        objectiveUrgent = true;
      } else if (agent.btAction === 'RESCUE_HOSTAGE') {
        if (bot.isCarryingHostage && world.rescueZoneCenter) {
          desiredGoal = world.rescueZoneCenter;
        } else if (world.hostagePositions && world.hostagePositions.length > 0) {
          desiredGoal = world.hostagePositions[agent.ordinal % world.hostagePositions.length];
        }
        objectiveUrgent = true;
      } else if (agent.btAction === 'EVADE_FIRE' || agent.btAction === 'SEEK_COVER') {
        const nearestNode = findNearestNavNode(bot.position, undefined, world.blocks, this.navGraph, world.spatialGrid);
        const retreatId = nearestNode.retreatNodeIds?.[0];
        if (retreatId && this.navGraph[retreatId]) {
          desiredGoal = blackboard.reserveTacticalSlot(botId, this.navGraph[retreatId].pos, this.navGraph, 2.6);
        } else {
          let coverNode: NavNode | null = null;
          for (const nid of nearestNode.neighbors) {
            const candidate = this.navGraph[nid];
            if (candidate && candidate.coverType === 'HIGH') {
              coverNode = candidate;
              break;
            }
          }
          const rawCover = coverNode ? coverNode.pos : order?.goal ?? bot.position;
          desiredGoal = blackboard.reserveTacticalSlot(botId, rawCover, this.navGraph, 2.6);
        }
      } else if (agent.btAction === 'CHASE_TARGET') {
        const chasePos = tradeOrChaseTarget ?? invTarget?.predictedPosition ?? order?.goal ?? null;
        desiredGoal = chasePos ? blackboard.reserveTacticalSlot(botId, chasePos, this.navGraph, 2.6, true) : null;
        objectiveUrgent = true;
      } else if (agent.btAction === 'INVESTIGATE_THREAT' && invTarget) {
        desiredGoal = blackboard.reserveTacticalSlot(botId, invTarget.predictedPosition, this.navGraph, 2.6);
      } else if (order) {
        // If CT spots dropped bomb, 1-2 nearby CTs hold sightlines over the dropped C4
        if (
          bot.team === 'Vanguard' &&
          droppedBombPos &&
          distToDroppedBomb <= 22.0 &&
          (blackboard.bombState.droppedBombSpottedByCt || distToDroppedBomb <= 12.0)
        ) {
          desiredGoal = blackboard.reserveTacticalSlot(botId, droppedBombPos, this.navGraph, 3.2);
        } else {
          desiredGoal = isBombCarrier && inPlantZone
            ? (distSiteA <= distSiteB ? this.bombsites.A : this.bombsites.B)
            : blackboard.reserveTacticalSlot(
                botId,
                order.goal,
                this.navGraph,
                2.6,
                blackboard.currentPhase === 'EXECUTE'
              );
        }
        objectiveUrgent = order.urgent;
      }

      // Replan path via NavigationEngine when goal changes significantly or replan requested
      const goalMoved =
        desiredGoal &&
        (!agent.goalPos ||
          Math.hypot(desiredGoal.x - agent.goalPos.x, desiredGoal.z - agent.goalPos.z) > 2.4);
      const isUrgentReplan = objectiveUrgent || agent.stuckMonitor.shouldReplan;
      const shouldReplan =
        desiredGoal !== null &&
        (goalMoved ||
           agent.activePath.length === 0 ||
          agent.stuckMonitor.shouldReplan ||
          world.simTimeSec - agent.lastReplanSec > 4.5);

      if (
        shouldReplan &&
        desiredGoal &&
        agent.fsmState !== 'FREEZE_TIME' &&
        totalReplansThisTick < maxTotalReplansPerTick &&
        (isUrgentReplan || nonUrgentReplansThisTick < maxNonUrgentReplansPerTick)
      ) {
        totalReplansThisTick++;
        if (!isUrgentReplan) nonUrgentReplansThisTick++;
        const wDef = WEAPONS[bot.activeWeaponId];
        const pathRes = findTacticalPath({
          start: bot.position,
          goal: desiredGoal,
          navGraph: this.navGraph,
          simTimeSec: world.simTimeSec,
          blocks: world.blocks,
          spatialGrid: world.spatialGrid,
          dangerMap: blackboard.dangerMap,
          activeFires: world.activeFires,
          activeSmokes: world.activeSmokes,
          teammatePositions: blackboard.getTeammatePositionsExcluding(botId),
          blockedEdges: agent.stuckMonitor.blockedEdges,
          riskTolerance: agent.profile.riskTolerance,
          objectiveUrgent,
          baseSpeedMps: wDef?.movementSpeed ?? KINEMATICS.SPEED_RIFLE,
          smoothPath: true,
        });
        this.metrics.totalAStarExpansions += pathRes.expandedNodes;
        this.metrics.totalReplans++;
        agent.lastReplanSec = world.simTimeSec;
        agent.goalPos = { ...desiredGoal };
        if (pathRes.reachable && pathRes.path.length > 0) {
          agent.activePath = pathRes.path;
          agent.waypointIndex = Math.min(1, pathRes.path.length - 1);
        } else {
          agent.activePath = [];
          agent.waypointIndex = 0;
        }
      }

      // 5. Utility throw evaluation via shared UtilityPlanner
      let throwGrenade: BotTickCommand['throwGrenade'];
      if (agent.btAction === 'DEPLOY_UTILITY' && order?.utility && order.utilityTarget && inv) {
        const gType: TacticalGrenadeType = order.utility;
        if ((inv.utilities[gType] ?? 0) > 0) {
          const plan = planGrenadeTrajectory({
            grenadeType: gType,
            throwerEye: botEye,
            targetPos: order.utilityTarget,
            blocks: world.blocks,
            spatialGrid: world.spatialGrid,
            bounds: world.bounds,
            teammatePositions: blackboard.getTeammatePositionsExcluding(botId),
            enemyPositions: Array.from(blackboard.knownEnemyReports.values()).map((r) => r.position),
          });
          if (plan.valid) {
            throwGrenade = {
              type: gType,
              origin: { ...botEye },
              velocity: plan.velocity,
              targetPos: plan.predictedLanding,
            };
            agent.lastGrenadeThrowSec = world.simTimeSec;
          }
        }
      }

      // 6. 64 Hz Combat Controller, Spring-Damper Aim & Locomotion Intent
      let desiredDirX = 0;
      let desiredDirZ = 0;
      let shouldCrouch = false;
      let shouldJump = false;
      let shouldWalk = false;
      let shouldBrake = false;
      let shouldFire = false;
      let shouldScope = false;
      let shouldReload = false;
      let plantBomb = false;
      let defuseBomb = false;

      // Weapon selection: switch to pistol if primary empty mid-fight
      let selectWeaponId = bot.activeWeaponId;
      if (inv) {
        if (
          inv.primaryWeaponId &&
          bot.activeWeaponId === inv.primaryWeaponId &&
          bot.ammoInMag === 0 &&
          agent.activeTargetVisible &&
          inv.ammoByWeapon[inv.secondaryWeaponId]?.clip > 0
        ) {
          selectWeaponId = inv.secondaryWeaponId;
        } else if (
          inv.primaryWeaponId &&
          bot.activeWeaponId !== inv.primaryWeaponId &&
          !agent.activeTargetVisible &&
          (inv.ammoByWeapon[inv.primaryWeaponId]?.clip ?? 0) > 0
        ) {
          selectWeaponId = inv.primaryWeaponId;
        }
      }

      // Determine desired aim yaw/pitch
      let desiredYaw = agent.aimState.currentYaw;
      let desiredPitch = 0;

      if (agent.fsmState === 'FREEZE_TIME') {
        if (ranDecisionTick || agent.cachedWatchYaw === bot.yaw) {
          const nearest = findNearestNavNode(bot.position, undefined, world.blocks, this.navGraph, world.spatialGrid);
          agent.cachedWatchYaw = nearest.watchAngles?.[0] ?? bot.yaw;
        }
        desiredYaw = agent.cachedWatchYaw;
        desiredPitch = 0;
      } else if (agent.btAction === 'PLANT_BOMB' && inPlantZone) {
        plantBomb = true;
        shouldCrouch = true;
        shouldBrake = true;
      } else if (agent.btAction === 'DEFUSE_BOMB' && bombPos && distToBomb <= 2.4) {
        defuseBomb = true;
        shouldCrouch = true;
        shouldBrake = true;
        const look = computeYawPitchToPoint(botEye, bombPos);
        desiredYaw = look.yaw;
        desiredPitch = look.pitch;
      } else if (agent.activeTargetVisible && agent.activeTargetPoint && activeEnemy) {
        // Active gunfight
        const targetDist = Math.hypot(
          activeEnemy.position.x - bot.position.x,
          activeEnemy.position.z - bot.position.z
        );
        const rawAim = computeYawPitchToPoint(botEye, agent.activeTargetPoint);
        const recoilComp = computeWeaponRecoilCompensation(
          bot.activeWeaponId,
          agent.consecutiveShots,
          agent.profile.aimStability,
          bot.isCrouching
        );

        desiredYaw = rawAim.yaw + recoilComp.yawCompRad;
        desiredPitch = Math.max(-1.15, Math.min(1.15, rawAim.pitch + recoilComp.pitchCompRad));

        // Footwork counter-strafe rhythm
        const nearbyCover = agent.goalPos;
        const footwork = BotBrain.evaluateCombatFootwork({
          botPos: bot.position,
          enemyPos: activeEnemy.position,
          healthRatio: bot.health / 100,
          isReloading: bot.isReloading,
          isBlinded: bot.blindTimerSec > 0.35,
          skill: agent.profile.skill,
          aggression: agent.profile.aggression,
          nearbyCoverPos: nearbyCover,
          currentPhase: agent.footworkPhase,
          phaseTimer: agent.footworkTimer,
          strafeSign: agent.strafeSign,
          dt: world.dt,
        });
        agent.footworkPhase = footwork.nextPhase;
        agent.footworkTimer = footwork.nextPhaseTimer;
        agent.strafeSign = footwork.nextStrafeSign;
        desiredDirX = footwork.moveDirX;
        desiredDirZ = footwork.moveDirZ;
        shouldCrouch = footwork.shouldCrouch;
        shouldBrake = footwork.desiredSpeed <= 0.1;

        // Friendly fire check before pulling trigger
        let hasFriendlyInLine = false;
        const toEnX = activeEnemy.position.x - bot.position.x;
        const toEnZ = activeEnemy.position.z - bot.position.z;
        const toEnLen = Math.hypot(toEnX, toEnZ) || 1;
        for (let ai = 0; ai < allies.length; ai++) {
          const mate = allies[ai];
          if (!mate.isAlive || mate.id === botId) continue;
          const mx = mate.position.x - bot.position.x;
          const mz = mate.position.z - bot.position.z;
          const proj = (mx * toEnX + mz * toEnZ) / toEnLen;
          if (proj > 0.3 && proj < toEnLen - 0.5) {
            const perp = Math.abs(mx * (-toEnZ / toEnLen) + mz * (toEnX / toEnLen));
            if (perp < 0.72) {
              hasFriendlyInLine = true;
              break;
            }
          }
        }

        // Step spring-damper aim
        const spring = BotBrain.getDifficultySpringParams(agent.difficulty);
        const swayAmp = ((100 - agent.profile.aimStability) / 100) * 0.012;
        const aimRes = BotBrain.stepSpringDamperAim(agent.aimState, {
          desiredYaw,
          desiredPitch,
          dt: world.dt,
          omegaN: spring.omegaN,
          zeta: spring.zeta,
          maxSpeedRadPerSec: spring.maxSpeedRadPerSec,
          maxAccelRadPerSec2: spring.maxAccelRadPerSec2,
          swayYawRad: Math.sin(world.simTimeSec * 2.7 + agent.ordinal) * swayAmp,
          swayPitchRad: Math.cos(world.simTimeSec * 2.1 + agent.ordinal) * swayAmp * 0.6,
        });

        const timeSinceLastShot = world.simTimeSec - agent.lastShotTimeSec;
        if (timeSinceLastShot > (WEAPONS[bot.activeWeaponId]?.recoveryTimeStand ?? 0.38)) {
          agent.consecutiveShots = 0;
        }

        const discipline = evaluateWeaponFiringDiscipline({
          weaponId: bot.activeWeaponId,
          distance: targetDist,
          horizontalSpeedMps: horizSpeed,
          aimErrorDeg: aimRes.totalErrorDeg,
          consecutiveShots: agent.consecutiveShots,
          timeSinceLastShotSec: timeSinceLastShot,
          isBlinded: bot.blindTimerSec > 0.35,
          reactionReady: agent.activeTargetReactionReady,
          hasFriendlyInLine,
          ammoInMag: bot.ammoInMag,
          isReloading: bot.isReloading,
          isScoped: bot.isScoped,
          skill: agent.profile.skill,
          firingPolicy: agent.firingPolicy,
        });

        shouldScope = discipline.shouldScope;
        if (discipline.shouldCounterStrafe) shouldBrake = true;
        if (discipline.shouldCrouch) shouldCrouch = true;
        if (discipline.shouldFire) {
          shouldFire = true;
          agent.consecutiveShots++;
          agent.lastShotTimeSec = world.simTimeSec;
        } else if (bot.ammoInMag <= 0 && bot.reserveAmmo > 0 && !bot.isReloading) {
          shouldReload = true;
        }
      } else {
        // Non-combat tactical navigation + proactive angle clearing
        if (agent.activePath.length > 0) {
          const steer = computeLookAheadSteer(
            bot.position,
            bot.velocity.x,
            bot.velocity.z,
            agent.activePath,
            agent.waypointIndex
          );
          agent.waypointIndex = steer.nextWaypointIndex;

          if (!steer.reachedGoal) {
            const sep = BotBrain.computeCorridorSeparation(
              bot.position,
              steer.dirX,
              steer.dirZ,
              agent.ordinal,
              blackboard.getTeammatePositionsExcluding(botId)
            );
            desiredDirX = sep.dirX;
            desiredDirZ = sep.dirZ;
            shouldJump = steer.needsJump;
            shouldCrouch = steer.needsCrouch;
            // Shift-walk discipline for lurkers & stealth investigations within 16m of known threat
            let nearKnownEnemy = false;
            for (const rep of blackboard.knownEnemyReports.values()) {
              if (Math.hypot(rep.position.x - bot.position.x, rep.position.z - bot.position.z) <= 16.0) {
                nearKnownEnemy = true;
                break;
              }
            }
            shouldWalk =
              (agent.btAction === 'EXECUTE_FLANK' && nearKnownEnemy) ||
              (agent.btAction === 'INVESTIGATE_THREAT' && !objectiveUrgent && nearKnownEnemy);

            // 3-Stage Stuck Recovery monitoring (resolve nav nodes only when stuck >= 0.35s to avoid 64Hz graph scans)
            let stuckNavCtx:
              | {
                  blocks: MapBlockCollider[];
                  spatialGrid?: SpatialGrid;
                  activeFromNodeId: string;
                  activeToNodeId: string;
                  simTimeSec: number;
                }
              | undefined;
            if (agent.stuckMonitor.accumSec >= 0.35) {
              const curNode = findNearestNavNode(bot.position, undefined, world.blocks, this.navGraph, world.spatialGrid);
              const targetWp = agent.activePath[Math.min(agent.waypointIndex, agent.activePath.length - 1)];
              const nextNode = targetWp
                ? findNearestNavNode(targetWp, undefined, world.blocks, this.navGraph, world.spatialGrid)
                : curNode;
              stuckNavCtx = {
                blocks: world.blocks,
                spatialGrid: world.spatialGrid,
                activeFromNodeId: curNode.id,
                activeToNodeId: nextNode.id,
                simTimeSec: world.simTimeSec,
              };
            }
            const stuckActive = updateStuckMonitor(
              agent.stuckMonitor,
              bot.position,
              desiredDirX,
              desiredDirZ,
              true,
              world.dt,
              agent.ordinal,
              stuckNavCtx
            );
            if (stuckActive) {
              desiredDirX = agent.stuckMonitor.recoveryDirX;
              desiredDirZ = agent.stuckMonitor.recoveryDirZ;
              if (agent.stuckMonitor.needsJump) shouldJump = true;
              if (agent.stuckMonitor.needsCrouch) shouldCrouch = true;
              if (agent.stuckMonitor.shouldReplan) {
                this.metrics.totalStuckRecoveries++;
              }
            }

            // Pre-aim upcoming corner / next waypoint ahead rather than staring at the floor
            const lookWp =
              agent.activePath[Math.min(agent.waypointIndex + 1, agent.activePath.length - 1)] ??
              steer.targetPoint;
            const cornerLook = computeYawPitchToPoint(botEye, {
              x: lookWp.x,
              y: botEye.y,
              z: lookWp.z,
            });
            desiredYaw = cornerLook.yaw;
            desiredPitch = 0;
          } else {
            // Reached tactical anchor/hold position: watch incoming threat angle + micro-jiggle peek
            updateStuckMonitor(agent.stuckMonitor, bot.position, 0, 0, false, world.dt, agent.ordinal);
            if (agent.btAction === 'DEFEND_BOMB' && bombPos) {
              const bLook = computeYawPitchToPoint(botEye, {
                x: bombPos.x,
                y: bombPos.y + 1.2,
                z: bombPos.z,
              });
              desiredYaw = bLook.yaw;
              desiredPitch = bLook.pitch * 0.3;
            } else if (order?.watch) {
              const wLook = computeYawPitchToPoint(botEye, {
                x: order.watch.x,
                y: order.watch.y + 1.4,
                z: order.watch.z,
              });
              desiredYaw = wLook.yaw;
              desiredPitch = wLook.pitch * 0.3;
            } else {
              if (ranDecisionTick) {
                const nearest = findNearestNavNode(bot.position, undefined, world.blocks, this.navGraph, world.spatialGrid);
                const angles = nearest.watchAngles;
                if (angles && angles.length > 0) {
                  const idx = Math.floor((world.simTimeSec + agent.ordinal) / 2.6) % angles.length;
                  agent.cachedWatchYaw = angles[idx];
                }
              }
              desiredYaw = agent.cachedWatchYaw;
            }
            // Subtle micro-jiggle peek every ~3.5s so anchors never freeze like statues
            const jigglePhase = (world.simTimeSec + agent.ordinal * 0.9) % 3.6;
            if (jigglePhase < 0.28) {
              const jiggleSign = Math.floor((world.simTimeSec + agent.ordinal) / 3.6) % 2 === 0 ? 1 : -1;
              desiredDirX = Math.cos(desiredYaw) * jiggleSign * 0.45;
              desiredDirZ = -Math.sin(desiredYaw) * jiggleSign * 0.45;
            } else {
              shouldBrake = true;
            }
          }
        }

        // Safe reload out of combat when magazine is low
        const wDef = WEAPONS[bot.activeWeaponId];
        if (
          wDef &&
          !bot.isReloading &&
          bot.reserveAmmo > 0 &&
          bot.ammoInMag < Math.ceil(wDef.magCapacity * 0.35)
        ) {
          shouldReload = true;
        }

        const spring = BotBrain.getDifficultySpringParams(agent.difficulty);
        BotBrain.stepSpringDamperAim(agent.aimState, {
          desiredYaw,
          desiredPitch,
          dt: world.dt,
          omegaN: spring.omegaN * 0.78,
          zeta: Math.max(0.92, spring.zeta),
          maxSpeedRadPerSec: spring.maxSpeedRadPerSec * 0.75,
          maxAccelRadPerSec2: spring.maxAccelRadPerSec2 * 0.75,
        });
      }

      // Convert desired world-space vector / counter-strafe brake to local forward/right inputs
      const moveInput = computeCounterStrafeInput(
        bot.velocity.x,
        bot.velocity.z,
        agent.aimState.currentYaw,
        desiredDirX,
        desiredDirZ,
        shouldBrake
      );

      // Optional YaPB WASM tactical decision consultation with strict live SmokeOccluder[] gating
      if (this.yapbRuntime) {
        const botSlot = this.yapbEntityToSlot.get(botId);
        if (botSlot !== undefined) {
          this.yapbRuntime.stepBot(botSlot, world.dt, world.simTimeSec);
          const wasmCmd = this.yapbRuntime.getBotCommand(botSlot);
          if (wasmCmd) {
            const targetIdFromWasm =
              wasmCmd.targetSlot > 0 ? this.yapbSlotToEntity.get(wasmCmd.targetSlot) ?? null : null;
            const wasmTarget = targetIdFromWasm ? entityById.get(targetIdFromWasm) : undefined;
            let wasmTargetClearLos = false;
            if (
              wasmCmd.hasLosToTarget === 1 &&
              wasmTarget &&
              wasmTarget.isAlive &&
              wasmTarget.team !== bot.team
            ) {
              const targetEye: Vec3 = {
                x: wasmTarget.position.x,
                y:
                  wasmTarget.position.y +
                  (wasmTarget.isCrouching ? KINEMATICS.EYE_HEIGHT_CROUCH : KINEMATICS.EYE_HEIGHT_STAND),
                z: wasmTarget.position.z,
              };
              wasmTargetClearLos = hasLineOfSight(
                botEye,
                targetEye,
                world.blocks,
                world.activeSmokes as SmokeOccluder[],
                world.spatialGrid
              );
            }

            if (wasmTargetClearLos && wasmTarget) {
              agent.activeTargetId = wasmTarget.id;
              agent.activeTargetVisible = true;
              if (
                !world.isFreezeTime &&
                !plantBomb &&
                !defuseBomb &&
                agent.firingPolicy !== 'harmless' &&
                bot.blindTimerSec <= 0.35 &&
                bot.ammoInMag > 0 &&
                !bot.isReloading &&
                wasmCmd.isShooting === 1
              ) {
                shouldFire = true;
                agent.aimState.currentYaw = wasmCmd.aimYawRad;
                agent.aimState.currentPitch = Math.max(-1.15, Math.min(1.15, wasmCmd.aimPitchRad));
              }
            } else if (shouldFire && agent.activeTargetPoint) {
              // Strictly gate any cached TS firing decision against live smoke/wall LOS
              const liveClear = hasLineOfSight(
                botEye,
                agent.activeTargetPoint,
                world.blocks,
                world.activeSmokes as SmokeOccluder[],
                world.spatialGrid
              );
              if (!liveClear) {
                shouldFire = false;
                agent.activeTargetVisible = false;
              }
            }

            if (!world.isFreezeTime && !plantBomb && !defuseBomb) {
              if (wasmCmd.isDucking === 1 && agent.activeTargetVisible) {
                shouldCrouch = true;
              }
              if (wasmCmd.isJumping === 1 && agent.stuckMonitor.accumSec < 0.35) {
                shouldJump = true;
              }
              if (wasmCmd.isReloading === 1 && !agent.activeTargetVisible && bot.reserveAmmo > 0) {
                shouldReload = true;
              }
            }
          }
        }
      }

      const cosP = Math.cos(agent.aimState.currentPitch);
      const aimDir: Vec3 = {
        x: -Math.sin(agent.aimState.currentYaw) * cosP,
        y: Math.sin(agent.aimState.currentPitch),
        z: -Math.cos(agent.aimState.currentYaw) * cosP,
      };

      commands.set(botId, {
        botId,
        forward: moveInput.forward,
        right: moveInput.right,
        jump: shouldJump,
        crouch: shouldCrouch,
        walk: shouldWalk,
        yaw: agent.aimState.currentYaw,
        pitch: agent.aimState.currentPitch,
        aimDir,
        fire: shouldFire,
        reload: shouldReload,
        scope: shouldScope,
        selectWeaponId,
        plantBomb,
        defuseBomb,
        ...(throwGrenade ? { throwGrenade } : {}),
        fsmState: agent.fsmState,
        btAction: agent.btAction,
        activeTargetId: agent.activeTargetId,
        goalPos: agent.goalPos ? { ...agent.goalPos } : null,
      });
    }

    const elapsedMs = Math.max(0, getHighResMs() - t0);
    this.metrics.totalTicks++;
    this.metrics.totalStepCpuMs += elapsedMs;
    this.metrics.lastTickCpuMs = elapsedMs;
    if (elapsedMs > this.metrics.maxTickCpuMs) {
      this.metrics.maxTickCpuMs = elapsedMs;
    }

    return commands;
  }

  private syncYapbWorldState(
    botIds: readonly string[],
    botIdSet: ReadonlySet<string>,
    world: TacticalKernelWorldInput,
    entityById: ReadonlyMap<string, BotEntitySnapshot>
  ): void {
    const runtime = this.yapbRuntime;
    if (!runtime) return;

    runtime.setWorldEnvironment({
      blocks: world.blocks,
      spatialGrid: world.spatialGrid,
      activeSmokes: world.activeSmokes,
    });
    runtime.syncSmokes(world.activeSmokes);

    // Prune stale slots for entities no longer present
    for (const [eid, slot] of this.yapbEntityToSlot) {
      if (!entityById.has(eid)) {
        this.yapbEntityToSlot.delete(eid);
        this.yapbSlotToEntity.delete(slot);
      }
    }

    const assignSlot = (entityId: string): number | undefined => {
      const existing = this.yapbEntityToSlot.get(entityId);
      if (existing !== undefined) return existing;
      for (let slot = 1; slot <= 32; slot++) {
        if (!this.yapbSlotToEntity.has(slot)) {
          this.yapbEntityToSlot.set(entityId, slot);
          this.yapbSlotToEntity.set(slot, entityId);
          return slot;
        }
      }
      return undefined;
    };

    for (let i = 0; i < botIds.length; i++) {
      if (entityById.has(botIds[i])) assignSlot(botIds[i]);
    }
    for (let i = 0; i < world.entities.length; i++) {
      assignSlot(world.entities[i].id);
    }

    for (let i = 0; i < world.entities.length; i++) {
      const ent = world.entities[i];
      const slot = this.yapbEntityToSlot.get(ent.id);
      if (slot === undefined) continue;
      const inv = world.botInventories?.get(ent.id);
      runtime.syncPlayerState(slot, {
        alive: ent.isAlive,
        team: ent.team,
        position: ent.position,
        velocity: ent.velocity,
        yawRad: ent.yaw,
        pitchRad: ent.pitch,
        health: ent.health,
        armor: ent.armor,
        activeWeaponId: ent.activeWeaponId,
        clip: ent.ammoInMag,
        reserve: ent.reserveAmmo,
        cash: inv?.cash ?? 4000,
        isBot: botIdSet.has(ent.id),
        difficulty: ent.difficulty ?? 'VETERAN',
        isCrouching: ent.isCrouching,
      });
    }
  }
}
