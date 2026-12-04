import { randomBytes } from 'crypto';
import { WebSocket } from 'ws';
import {
  DEFAULT_MAP_ID,
  getMapDescriptor,
  MapDescriptor,
  MapId,
  WEAPONS,
  ECONOMY,
  KINEMATICS,
  KinematicPlayerController,
  PlayerInput,
  stepSubtickKinematics,
  type SubtickEvent,
  AABBCollider,
  executeTacticalRaycast,
  executeShotgunRaycast,
  isBlockedByTacticalShield,
  computeAutoBuySequence,
  computeRebuySequence,
  RebuySnapshot,
  hasLineOfSight,
  computeDeterministicShotDirection,
  stepGrenadePhysics,
  computeHEDamage,
  computeMolotovTickDamage,
  buildVolumetricSmokeVoxels,
  carveSmokeBulletTunnel,
  disperseSmokeWithHE,
  SMOKE_CELL_RADIUS,
  type SmokeCarveWeaponKind,
  Ray,
  SmokeOccluder,
  SpatialGrid,
  BinaryCodec,
  BINARY_MAGIC,
  BINARY_TYPE_INPUT,
  BINARY_TYPE_INPUT_BATCH,
  ClientPacket,
  ServerPacket,
  NetOperatorState,
  NetRosterEntry,
  NetBombState,
  validateClientPacket,
  BotBrain,
  MatchSimulation,
  type MatchMode,
  RoundEndResult,
  Vec3,
  TacticalAIKernel,
  createInitialBotInventory,
  purchaseBotLoadout,
  type BotInventoryState,
  type BotEntitySnapshot,
  type AcousticEvent,
  type ActiveFireHazard,
  type BotDifficulty,
  type BotFiringPolicy,
  type TacticalGrenadeType,
  VoteSessionManager,
  isValidMapId,
  MatchZyController,
  buildValveGsiPayload,
  type ValveGsiPayload,
} from '@garam/shared';
import { LagCompensation, SnapshotTarget } from './LagCompensation.js';

interface QueuedInput {
  seq: number;
  input: PlayerInput;
  weaponId: string;
  subtickEvents?: SubtickEvent[];
}

interface WeaponAmmoState {
  current: number;
  reserve: number;
}

interface ServerSmokeVolume extends SmokeOccluder {
  id: string;
  expiresAt: number;
  cells: Vec3[];
  holesUntilSec: Float32Array;
  clearedUntilSec: number;
}

interface ServerMolotovZone {
  id: string;
  center: Vec3;
  radius: number;
  expiresAt: number;
  ownerId: string;
  ownerName: string;
  ownerTeam: 'Vanguard' | 'Syndicate';
}

interface ServerProjectile {
  id: string;
  utilityType: string;
  ownerId: string;
  ownerName: string;
  ownerTeam: 'Vanguard' | 'Syndicate';
  pos: Vec3;
  vel: Vec3;
  fuseRemaining: number;
  detonateOnGround: boolean;
}

interface HumanSession {
  id: string;
  entitySlot: number;
  ws: WebSocket;
  name: string;
  team: 'Vanguard' | 'Syndicate';
  controller: KinematicPlayerController;
  lastInputSeq: number;
  lastShotTime: number;
  lastShotTimeByWeapon: Map<string, number>;
  deployCompleteAt: number;
  consecutiveShots: number;
  health: number;
  armor: number;
  hasHelmet: boolean;
  hasDefuseKit: boolean;
  cash: number;
  activeWeaponId: string;
  ownedWeapons: Set<string>;
  weaponAmmo: Map<string, WeaponAmmoState>;
  ownedUtilities: Map<string, number>;
  currentAmmo: number;
  reserveAmmo: number;
  isScoped: boolean;
  isReloading: boolean;
  reloadCompleteAt: number;
  isDead: boolean;
  kills: number;
  deaths: number;
  ping: number; // Full server-measured RTT in ms (used directly by LagCompensation)
  pendingPingNonce: number;
  pendingPingSentAt: number;
  lastPingSentAt: number;
  plantDefuseAction: 'none' | 'plant' | 'defuse';
  inputQueue: QueuedInput[];
  framesProcessedThisSecond: number;
  currentSecondBucket: number;
  useBinary: boolean;
  recentlyVisibleEnemies: Map<string, number>;
  stalledTicks: number;
  burnDamageAccum: number;
  detachedSilencers: Set<string>;
  burstModeWeapons: Set<string>;
  isShieldRaised: boolean;
  hasNightVision: boolean;
  shellReloadTimer: number;
  rebuySnapshot: RebuySnapshot;
  lastSprayMs: number;
  lastTeamChatMs: number;
}

interface ServerBot {
  id: string;
  entitySlot: number;
  name: string;
  team: 'Vanguard' | 'Syndicate';
  active: boolean; // Deactivated when a human player takes over a 5v5 team slot
  controller: KinematicPlayerController;
  inventory: BotInventoryState;
  difficulty: BotDifficulty;
  firingPolicy: BotFiringPolicy;
  health: number;
  armor: number;
  hasHelmet: boolean;
  hasDefuseKit: boolean;
  isReloading: boolean;
  reloadCompleteAt: number;
  isScoped: boolean;
  consecutiveShots: number;
  lastShotTime: number;
  blindTimerSec: number;
  isCarryingBomb: boolean;
  isDead: boolean;
  kills: number;
  deaths: number;
  waypointIndex: number;
  waypoints: Array<{ x: number; y: number; z: number }>;
  burnDamageAccum: number;
}

export interface GameRoomOptions {
  autoStartLoop?: boolean;
  aiSeed?: number;
  botDifficulty?: BotDifficulty;
  botFiringPolicy?: BotFiringPolicy;
}

function freezeColliders( descriptor: MapDescriptor ): readonly AABBCollider[] {
  return Object.freeze(
    descriptor.blocks.map((b) =>
      Object.freeze({
        minX: b.minX,
        maxX: b.maxX,
        minY: b.minY,
        maxY: b.maxY,
        minZ: b.minZ,
        maxZ: b.maxZ,
      })
    )
  );
}

const MELEE_MAX_RANGE = 2.4;
const MAX_BACKPRESSURE_BYTES = 65536;
const SNAPSHOT_BACKPRESSURE_BYTES = 32768;
const MAX_STALLED_TICKS = 128; // ~2s consecutive backpressure stall disconnects slow consumer
const WEAPON_DEPLOY_MS = 180;

const UTILITY_PRICES: Record<string, number> = {
  'smoke-grenade': ECONOMY.prices.smokeGrenade,
  'flashbang': 200,
  'he-grenade': 300,
  'molotov': 400,
};

function generateSecureId(prefix: string): string {
  return `${prefix}_${randomBytes(6).toString('hex')}`;
}

export class GameRoom {
  private sessions = new Map<string, HumanSession>();
  private bots: ServerBot[] = [];
  private lagComp = new LagCompensation();
  private activeSmokes: ServerSmokeVolume[] = [];
  private activeProjectiles: ServerProjectile[] = [];
  private activeMolotovs: ServerMolotovZone[] = [];

  // Bomb Plant / Defuse Ownership Mutexes & Dropped C4 State
  private activePlanterId: string | null = null;
  private activeDefuserId: string | null = null;
  private droppedBombPos: Vec3 | null = null;

  // 64-Tick Authoritative Loop
  private tick = 0;
  private readonly TICK_RATE = 64;
  private readonly TICK_DT = 1 / 64;
  private isRunning = false;
  private loopTimeoutHandle: NodeJS.Timeout | null = null;
  private pingNonceCounter = 1;

  // Single Source of Truth: Unified MatchSimulation
  public matchSim = new MatchSimulation();
  private voteSession = new VoteSessionManager();
  public matchZy = new MatchZyController();

  // Mirrored public getters/state for external inspection & snapshots
  public get round(): number {
    return this.matchSim.round;
  }
  public get phase(): 'FREEZE_TIME' | 'ROUND_LIVE' | 'ROUND_END' {
    return this.matchSim.phase === 'MATCH_OVER' ? 'ROUND_END' : this.matchSim.phase;
  }
  public set phase(value: 'FREEZE_TIME' | 'ROUND_LIVE' | 'ROUND_END') {
    this.matchSim.phase = value;
  }
  public get phaseTimer(): number {
    return this.matchSim.phaseTimer;
  }
  public set phaseTimer(value: number) {
    this.matchSim.phaseTimer = value;
  }
  public get ctScore(): number {
    return this.matchSim.ctScore;
  }
  public get tScore(): number {
    return this.matchSim.tScore;
  }
  public get ctLossStreak(): number {
    return this.matchSim.ctLossStreak;
  }
  public get tLossStreak(): number {
    return this.matchSim.tLossStreak;
  }

  public get bomb(): NetBombState {
    return {
      isPlanted: this.matchSim.isBombPlanted,
      site: this.matchSim.bombSite,
      x: this.matchSim.bombPos?.x ?? 0,
      y: this.matchSim.bombPos?.y ?? 0,
      z: this.matchSim.bombPos?.z ?? 0,
      plantProgress: this.matchSim.plantProgress,
      defuseProgress: this.matchSim.defuseProgress,
      timeRemaining: this.matchSim.bombTimer,
    };
  }

  public getMode(): MatchMode {
    return this.matchSim.mode;
  }

  public getPhase(): string {
    return this.phase;
  }

  public getBotCount(): number {
    return this.bots.filter((b) => b.active).length;
  }

  public getMaxPlayers(): number {
    return this.matchSim.rules.maxPlayers;
  }

  public getTeamCounts(): { Vanguard: number; Syndicate: number } {
    let Vanguard = 0;
    let Syndicate = 0;
    this.sessions.forEach((s) => {
      if (s.team === 'Vanguard') Vanguard++;
      else Syndicate++;
    });
    return { Vanguard, Syndicate };
  }

  public setMode(nextMode: MatchMode): void {
    if (this.matchSim.mode === nextMode) return;
    this.matchSim = new MatchSimulation({ mode: nextMode });
    this.rebalanceTeamBots();
  }

  private mapId: MapId;
  private mapDescriptor: MapDescriptor;
  private staticColliders: readonly AABBCollider[];
  private serverColliders: AABBCollider[] = [];
  private breakableHp = new Map<string, number>();
  private breakableColliderMap = new Map<string, AABBCollider>();
  private spatialGrid: SpatialGrid;

  // Authoritative Tactical AI Kernel (sole multiplayer bot execution owner)
  private aiKernel!: TacticalAIKernel;
  private aiSeed: number;
  private botDifficulty: BotDifficulty;
  private botFiringPolicy: BotFiringPolicy;
  private simTimeSec = 0;
  private acousticSeq = 0;
  private botAcousticQueue: AcousticEvent[] = [];
  private recentDamageByVictim = new Map<string, { attackerId: string; timestampSec: number }>();

  constructor(initialMapId: MapId = DEFAULT_MAP_ID, options?: GameRoomOptions) {
    this.mapId = initialMapId;
    this.aiSeed = options?.aiSeed ?? 1337;
    this.botDifficulty = options?.botDifficulty ?? 'VETERAN';
    this.botFiringPolicy = options?.botFiringPolicy ?? 'combat';
    this.mapDescriptor = getMapDescriptor(initialMapId);
    this.staticColliders = freezeColliders(this.mapDescriptor);
    this.spatialGrid = new SpatialGrid(this.mapDescriptor.blocks, 10);
    this.initBreakablesForMap();
    this.initDefaultBots();
    this.initAIKernel();
    if (options?.autoStartLoop !== false) {
      this.startLoop();
    }
  }

  public getAIKernel(): TacticalAIKernel {
    return this.aiKernel;
  }

  public setBotDifficulty(difficulty: BotDifficulty): void {
    this.botDifficulty = difficulty;
    for (const b of this.bots) b.difficulty = difficulty;
  }

  public setBotFiringPolicy(policy: BotFiringPolicy): void {
    this.botFiringPolicy = policy;
    for (const b of this.bots) b.firingPolicy = policy;
  }

  public getServerBotsSnapshot(): Array<{
    id: string;
    team: 'Vanguard' | 'Syndicate';
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    health: number;
    armor: number;
    isDead: boolean;
    activeWeapon: string;
    currentAmmo: number;
    reserveAmmo: number;
    hasDefuseKit: boolean;
    cash: number;
    kills: number;
    deaths: number;
  }> {
    return this.bots
      .filter((b) => b.active)
      .map((b) => {
        const ammo = b.inventory.ammoByWeapon[b.inventory.activeWeaponId] ?? { clip: 0, reserve: 0 };
        return {
          id: b.id,
          team: b.team,
          x: b.controller.state.x,
          y: b.controller.state.y,
          z: b.controller.state.z,
          yaw: b.controller.state.yaw,
          pitch: b.controller.state.pitch,
          health: b.health,
          armor: b.armor,
          isDead: b.isDead,
          activeWeapon: b.inventory.activeWeaponId,
          currentAmmo: ammo.clip,
          reserveAmmo: ammo.reserve,
          hasDefuseKit: b.hasDefuseKit,
          cash: b.inventory.cash,
          kills: b.kills,
          deaths: b.deaths,
        };
      });
  }

  /**
   * Public deterministic single-tick entry point for headless testing & server verification.
   */
  public stepAuthoritativeTick(simNowMs?: number): void {
    this.tickAuthoritative(simNowMs);
  }

  private initAIKernel(): void {
    const vgIds = this.bots.filter((b) => b.team === 'Vanguard').map((b) => b.id);
    const synIds = this.bots.filter((b) => b.team === 'Syndicate').map((b) => b.id);
    this.aiKernel = new TacticalAIKernel({
      navGraph: this.mapDescriptor.aiConfig.navGraph,
      routes: this.mapDescriptor.aiConfig.strategyRoutes,
      bombsites: {
        A: this.mapDescriptor.bombsites.A.center,
        B: this.mapDescriptor.bombsites.B.center,
      },
      seed: this.aiSeed + this.matchSim.round * 97,
      roundId: this.matchSim.round,
      vanguardBotIds: vgIds,
      syndicateBotIds: synIds,
    });
  }

  private emitAcousticEvent(
    kind: AcousticEvent['kind'],
    sourceId: string,
    sourceTeam: 'Vanguard' | 'Syndicate' | 'Neutral',
    position: Vec3
  ): void {
    this.botAcousticQueue.push({
      id: `ac_${++this.acousticSeq}`,
      kind,
      sourceId,
      sourceTeam,
      position: { ...position },
      timestampSec: this.simTimeSec,
    });
    if (this.botAcousticQueue.length > 64) {
      this.botAcousticQueue.shift();
    }
  }

  private initBreakablesForMap(): void {
    this.breakableHp.clear();
    this.breakableColliderMap.clear();
    this.serverColliders = this.staticColliders.map((c) => ({ ...c }));
    for (const brk of this.mapDescriptor.breakables) {
      this.breakableHp.set(brk.id, brk.health);
      const col: AABBCollider = {
        minX: brk.minX,
        maxX: brk.maxX,
        minY: brk.minY,
        maxY: brk.maxY,
        minZ: brk.minZ,
        maxZ: brk.maxZ,
      };
      this.breakableColliderMap.set(brk.id, col);
      this.serverColliders.push(col);
    }
  }

  public getMapId(): MapId {
    return this.mapId;
  }

  public getMapDescriptor(): MapDescriptor {
    return this.mapDescriptor;
  }

  public setMap(nextMapId: MapId): void {
    const nextDesc = getMapDescriptor(nextMapId);
    if (this.mapId === nextDesc.id && this.bots.length > 0) return;
    this.mapId = nextDesc.id;
    this.mapDescriptor = nextDesc;
    this.staticColliders = freezeColliders(nextDesc);
    this.spatialGrid = new SpatialGrid(nextDesc.blocks, 10);
    this.initBreakablesForMap();
    this.bots = [];
    this.initDefaultBots();
    this.initAIKernel();
    this.rebalanceTeamBots();
  }

  private initDefaultBots(): void {
    const vanguardNames = ['Steel', 'Hawk', 'Aegis', 'Sentinel', 'Atlas'];
    const syndicateNames = ['Razor', 'Ghost', 'Viper', 'Titan', 'Nomad'];
    const spawns = this.mapDescriptor.spawnPoints;
    const vgConfigs = this.mapDescriptor.tacticalBots.filter((b) => b.team === 'Vanguard');
    const synConfigs = this.mapDescriptor.tacticalBots.filter((b) => b.team === 'Syndicate');
    const vgRoles: Array<'anchor' | 'rotate' | 'sniper'> = ['anchor', 'rotate', 'anchor', 'sniper', 'rotate'];
    const synRoles: Array<'entry' | 'support' | 'lurk' | 'sniper'> = ['entry', 'support', 'entry', 'sniper', 'lurk'];

    for (let i = 0; i < 5; i++) {
      const vCtrl = new KinematicPlayerController(
        spawns.VANGUARD_CT.x + (i - 2) * 2,
        spawns.VANGUARD_CT.y,
        spawns.VANGUARD_CT.z
      );
      vCtrl.state.yaw = this.mapDescriptor.initialYaw.Vanguard;
      const vgWp = vgConfigs[i % Math.max(1, vgConfigs.length)]?.waypoints ?? [
        { x: spawns.VANGUARD_CT.x, y: spawns.VANGUARD_CT.y, z: spawns.VANGUARD_CT.z },
      ];
      const vgInv = createInitialBotInventory('Vanguard', ECONOMY.startingCash);
      purchaseBotLoadout({
        inventory: vgInv,
        team: 'Vanguard',
        teamAverageCash: ECONOMY.startingCash,
        roundNumber: this.matchSim.round,
        lossStreak: this.matchSim.ctLossStreak,
        rolePreference: vgRoles[i],
        utilityIntelligence: 65,
      });
      this.bots.push({
        id: `bot_ct_${i}`,
        entitySlot: i,
        name: `Vanguard ${vanguardNames[i]}`,
        team: 'Vanguard',
        active: true,
        controller: vCtrl,
        inventory: vgInv,
        difficulty: this.botDifficulty,
        firingPolicy: this.botFiringPolicy,
        health: 100,
        armor: vgInv.armor,
        hasHelmet: vgInv.hasHelmet,
        hasDefuseKit: vgInv.hasDefuseKit,
        isReloading: false,
        reloadCompleteAt: 0,
        isScoped: false,
        consecutiveShots: 0,
        lastShotTime: 0,
        blindTimerSec: 0,
        isCarryingBomb: false,
        isDead: false,
        kills: 0,
        deaths: 0,
        waypointIndex: 0,
        waypoints: vgWp.map((w) => ({ ...w })),
        burnDamageAccum: 0,
      });

      const sCtrl = new KinematicPlayerController(
        spawns.OBSIDIAN_T.x + (i - 2) * 2,
        spawns.OBSIDIAN_T.y,
        spawns.OBSIDIAN_T.z
      );
      sCtrl.state.yaw = this.mapDescriptor.initialYaw.Syndicate;
      const synWp = synConfigs[i % Math.max(1, synConfigs.length)]?.waypoints ?? [
        { x: spawns.OBSIDIAN_T.x, y: spawns.OBSIDIAN_T.y, z: spawns.OBSIDIAN_T.z },
      ];
      const synInv = createInitialBotInventory('Syndicate', ECONOMY.startingCash);
      purchaseBotLoadout({
        inventory: synInv,
        team: 'Syndicate',
        teamAverageCash: ECONOMY.startingCash,
        roundNumber: this.matchSim.round,
        lossStreak: this.matchSim.tLossStreak,
        rolePreference: synRoles[i],
        utilityIntelligence: 65,
      });
      this.bots.push({
        id: `bot_t_${i}`,
        entitySlot: 5 + i,
        name: `Syndicate ${syndicateNames[i]}`,
        team: 'Syndicate',
        active: true,
        controller: sCtrl,
        inventory: synInv,
        difficulty: this.botDifficulty,
        firingPolicy: this.botFiringPolicy,
        health: 100,
        armor: synInv.armor,
        hasHelmet: synInv.hasHelmet,
        hasDefuseKit: false,
        isReloading: false,
        reloadCompleteAt: 0,
        isScoped: false,
        consecutiveShots: 0,
        lastShotTime: 0,
        blindTimerSec: 0,
        isCarryingBomb: i === 0,
        isDead: false,
        kills: 0,
        deaths: 0,
        waypointIndex: 0,
        waypoints: synWp.map((w) => ({ ...w })),
        burnDamageAccum: 0,
      });
    }
  }

  private rebalanceTeamBots(): void {
    for (const team of ['Vanguard', 'Syndicate'] as const) {
      let humanCount = 0;
      this.sessions.forEach((s) => {
        if (s.team === team) humanCount++;
      });
      const desiredBots = Math.max(0, 5 - humanCount);
      let enabled = 0;
      for (const b of this.bots) {
        if (b.team !== team) continue;
        if (enabled < desiredBots) {
          b.active = true;
          enabled++;
        } else {
          b.active = false;
        }
      }
    }
  }

  private allocateEntitySlot(): number {
    const used = new Set<number>();
    for (const b of this.bots) used.add(b.entitySlot);
    this.sessions.forEach((s) => used.add(s.entitySlot));
    for (let slot = 10; slot < 255; slot++) {
      if (!used.has(slot)) return slot;
    }
    return 15;
  }

  private buildRosterEntries(): NetRosterEntry[] {
    const entries: NetRosterEntry[] = [];
    for (const b of this.bots) {
      if (!b.active) continue;
      entries.push({ slot: b.entitySlot, id: b.id, name: b.name, team: b.team });
    }
    this.sessions.forEach((s) => {
      entries.push({ slot: s.entitySlot, id: s.id, name: s.name, team: s.team });
    });
    return entries;
  }

  private broadcastRoster(): void {
    this.broadcast({
      type: 'roster_sync',
      entries: this.buildRosterEntries(),
    });
  }

  public getPlayerCount(): number {
    return this.sessions.size;
  }

  public handleConnection(
    ws: WebSocket,
    rateLimitCheck?: () => boolean,
    onJoined?: () => void,
    initialJoinPacket?: Extract<ClientPacket, { type: 'join' }>
  ): void {
    const sessionId = generateSecureId('player');

    if (initialJoinPacket) {
      this.processClientPacket(sessionId, initialJoinPacket, ws);
    }

    ws.on('message', (data) => {
      if (rateLimitCheck && !rateLimitCheck()) {
        return;
      }

      // Fast-path binary user input decoding (0x02 single frame OR 0x03 batched 64Hz frames)
      if (Buffer.isBuffer(data) && data.length >= 3 && data[0] === BINARY_MAGIC) {
        if (data[1] === BINARY_TYPE_INPUT && data.length === 22) {
          const ab = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
          const decodedInput = BinaryCodec.decodeInput(ab);
          if (decodedInput) {
            const session = this.sessions.get(sessionId);
            if (session) {
              session.useBinary = true;
              if (session.inputQueue.length < 16) {
                session.inputQueue.push({
                  seq: decodedInput.seq,
                  input: decodedInput.input,
                  weaponId: decodedInput.weaponId,
                });
              }
            }
            return;
          }
        } else if (data[1] === BINARY_TYPE_INPUT_BATCH) {
          const ab = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
          const decodedBatch = BinaryCodec.decodeInputBatch(ab);
          if (decodedBatch) {
            const session = this.sessions.get(sessionId);
            if (session) {
              session.useBinary = true;
              for (let i = 0; i < decodedBatch.length; i++) {
                if (session.inputQueue.length >= 16) break;
                const frame = decodedBatch[i];
                session.inputQueue.push({
                  seq: frame.seq,
                  input: frame.input,
                  weaponId: frame.weaponId,
                });
              }
            }
            return;
          }
        }
      }

      try {
        const raw = JSON.parse(data.toString());
        const packet = validateClientPacket(raw);
        if (!packet) {
          return;
        }
        if (packet.type === 'join' && !this.sessions.has(sessionId) && onJoined) {
          onJoined();
        }
        this.processClientPacket(sessionId, packet, ws);
      } catch {
        // Discard malformed packet
      }
    });

    ws.on('close', () => {
      this.handleDisconnection(sessionId);
    });
  }

  private handleDisconnection(sessionId: string): void {
    const s = this.sessions.get(sessionId);
    if (s) {
      if (this.activePlanterId === sessionId) {
        this.activePlanterId = null;
        this.matchSim.plantProgress = 0;
      }
      if (this.activeDefuserId === sessionId) {
        this.activeDefuserId = null;
        this.matchSim.defuseProgress = 0;
      }
      this.sessions.delete(sessionId);
      // Prune departed player ID from all remaining PVS hysteresis maps
      this.sessions.forEach((other) => {
        other.recentlyVisibleEnemies.delete(sessionId);
      });
      this.rebalanceTeamBots();
      this.broadcastRoster();
    }
  }

  private createDefaultAmmoMap(): Map<string, WeaponAmmoState> {
    const map = new Map<string, WeaponAmmoState>();
    for (const [id, def] of Object.entries(WEAPONS)) {
      map.set(id, { current: def.magCapacity, reserve: def.reserveAmmo });
    }
    return map;
  }

  private syncSessionActiveAmmo(session: HumanSession): void {
    const ammo = session.weaponAmmo.get(session.activeWeaponId);
    if (ammo) {
      session.currentAmmo = ammo.current;
      session.reserveAmmo = ammo.reserve;
    }
  }

  private isInBuyWindowAndZone(session: HumanSession): boolean {
    const phaseOk =
      this.matchSim.phase === 'FREEZE_TIME' ||
      (this.matchSim.phase === 'ROUND_LIVE' &&
        this.matchSim.phaseTimer >= this.matchSim.roundLiveDuration - ECONOMY.buyWindowSec);
    if (!phaseOk) return false;
    const spawns = this.mapDescriptor.spawnPoints;
    const spawn = session.team === 'Syndicate' ? spawns.OBSIDIAN_T : spawns.VANGUARD_CT;
    const bz =
      session.team === 'Syndicate'
        ? this.mapDescriptor.spawnZones.SYNDICATE_BUY_ZONE
        : this.mapDescriptor.spawnZones.VANGUARD_BUY_ZONE;
    const x = session.controller.state.x;
    const z = session.controller.state.z;
    if (x >= bz.minX && x <= bz.maxX && z >= bz.minZ && z <= bz.maxZ) {
      return true;
    }
    const dx = x - spawn.x;
    const dz = z - spawn.z;
    return dx * dx + dz * dz <= 16 * 16;
  }

  private processClientPacket(sessionId: string, packet: ClientPacket, ws: WebSocket): void {
    const now = Date.now();

    if (packet.type === 'join') {
      if (this.sessions.has(sessionId)) return;
      if (packet.mapId && this.sessions.size === 0 && packet.mapId !== this.mapId) {
        this.setMap(packet.mapId);
      }
      const team = packet.faction || 'Vanguard';
      const spawns = this.mapDescriptor.spawnPoints;
      const spawn = team === 'Syndicate' ? spawns.OBSIDIAN_T : spawns.VANGUARD_CT;
      let teamIndex = 0;
      this.sessions.forEach((existing) => {
        if (existing.team === team) teamIndex++;
      });
      const spawnOffsetX = ((teamIndex % 5) - 2) * 2;
      const controller = new KinematicPlayerController(spawn.x + spawnOffsetX, spawn.y, spawn.z);
      const entitySlot = this.allocateEntitySlot();
      const startingWeapon = 'garam-47';
      const weaponAmmo = this.createDefaultAmmoMap();
      const startAmmo = weaponAmmo.get(startingWeapon)!;

      const session: HumanSession = {
        id: sessionId,
        entitySlot,
        ws,
        name: packet.callsign || 'Operator',
        team,
        controller,
        lastInputSeq: 0,
        lastShotTime: 0,
        lastShotTimeByWeapon: new Map(),
        deployCompleteAt: 0,
        consecutiveShots: 0,
        health: 100,
        armor: 100,
        hasHelmet: true,
        hasDefuseKit: team === 'Vanguard',
        cash: ECONOMY.startingCash,
        activeWeaponId: startingWeapon,
        ownedWeapons: new Set(['garam-47', 'desert-eagle', 'garam-karambit']),
        weaponAmmo,
        ownedUtilities: new Map([
          ['smoke-grenade', 1],
          ['flashbang', 1],
          ['he-grenade', 1],
          ['molotov', 1],
        ]),
        currentAmmo: startAmmo.current,
        reserveAmmo: startAmmo.reserve,
        isScoped: false,
        isReloading: false,
        reloadCompleteAt: 0,
        isDead: false,
        kills: 0,
        deaths: 0,
        ping: 30, // Initial RTT estimate (ms) until pong_challenge calibrates
        pendingPingNonce: 0,
        pendingPingSentAt: 0,
        lastPingSentAt: now,
        plantDefuseAction: 'none',
        inputQueue: [],
        framesProcessedThisSecond: 0,
        currentSecondBucket: Math.floor(now / 1000),
        useBinary: false,
        recentlyVisibleEnemies: new Map(),
        stalledTicks: 0,
        burnDamageAccum: 0,
        detachedSilencers: new Set(),
        burstModeWeapons: new Set(),
        isShieldRaised: false,
        hasNightVision: false,
        shellReloadTimer: 0,
        rebuySnapshot: {
          primaryWeaponId: startingWeapon,
          secondaryWeaponId: 'desert-eagle',
          armorTier: 'kevlar-helmet',
          hasDefuseKit: team === 'Vanguard',
          hasNightVision: false,
          utilities: ['smoke-grenade', 'flashbang', 'he-grenade', 'molotov'],
        },
        lastSprayMs: 0,
        lastTeamChatMs: 0,
      };

      this.sessions.set(sessionId, session);
      this.rebalanceTeamBots();

      this.sendToSession(sessionId, {
        type: 'welcome',
        playerId: sessionId,
        entitySlot,
        team,
        tickRate: this.TICK_RATE,
        cash: session.cash,
        mapId: this.mapId,
      });

      this.sendEconomySync(session);
      this.broadcastRoster();
      this.issuePingChallenge(session, now);
      return;
    }

    const session = this.sessions.get(sessionId);
    if (!session) return;

    if (packet.type === 'ping') {
      // Echo client timestamp for clock synchronization only — NEVER mutate session.ping from untrusted client timestamps!
      this.sendToSession(sessionId, {
        type: 'pong',
        clientTimestamp: packet.timestamp,
        serverTimestamp: now,
      });
      return;
    }

    if (packet.type === 'pong_challenge') {
      if (session.pendingPingNonce > 0 && packet.nonce === session.pendingPingNonce) {
        // Store full measured RTT (ms) so LagCompensation computes exact half-RTT (rtt * 0.5)
        const rtt = Math.max(2, now - session.pendingPingSentAt);
        session.ping = Math.max(2, Math.min(500, Math.round(rtt)));
        session.pendingPingNonce = 0;
      }
      return;
    }

    if (packet.type === 'input') {
      if (session.inputQueue.length < 16) {
        session.inputQueue.push({
          seq: packet.seq,
          input: packet.input,
          weaponId: packet.weaponId,
          subtickEvents: packet.subtickEvents,
        });
      }
      return;
    }

    if (packet.type === 'buy') {
      this.handleBuy(session, packet.item);
      return;
    }

    if (packet.type === 'reload') {
      this.handleReload(session, now);
      return;
    }

    if (packet.type === 'utility_throw') {
      this.handleUtilityThrow(session, packet, now);
      return;
    }

    if (packet.type === 'plant_defuse') {
      this.handlePlantDefuse(session, packet.action);
      return;
    }

    if (packet.type === 'fire') {
      this.handleFire(session, packet, now);
      return;
    }

    if (packet.type === 'secondary_toggle') {
      if (!session.ownedWeapons.has(packet.weaponId)) return;
      if (packet.mode === 'silencer') {
        if (session.detachedSilencers.has(packet.weaponId)) {
          session.detachedSilencers.delete(packet.weaponId);
        } else {
          session.detachedSilencers.add(packet.weaponId);
        }
      } else if (packet.mode === 'burst') {
        if (session.burstModeWeapons.has(packet.weaponId)) {
          session.burstModeWeapons.delete(packet.weaponId);
        } else {
          session.burstModeWeapons.add(packet.weaponId);
        }
      } else if (packet.mode === 'shield' && packet.weaponId === 'tactical-shield') {
        session.isShieldRaised = !session.isShieldRaised;
      }
      return;
    }

    if (packet.type === 'autobuy') {
      this.handleAutoBuy(session);
      return;
    }

    if (packet.type === 'rebuy') {
      this.handleRebuy(session);
      return;
    }

    if (packet.type === 'radio_cmd') {
      const radioTextMap: Record<string, string> = {
        cover_me: 'Cover me!',
        follow_me: 'Follow me!',
        hold_pos: 'Hold this position.',
        need_backup: 'Taking fire, need backup!',
        go_go: 'Go go go — storm the front!',
        regroup: 'Regroup team!',
        enemy_spotted: 'Enemy spotted!',
        sector_clear: 'Sector clear.',
        report_in: 'Team, report in!',
      };
      const text = radioTextMap[packet.commandId] ?? packet.commandId;
      this.sessions.forEach((target) => {
        if (target.team === session.team) {
          this.sendToSession(target.id, {
            type: 'radio_broadcast',
            senderName: session.name,
            team: session.team,
            text,
            callout: packet.callout,
          });
        }
      });
      return;
    }

    if (packet.type === 'team_chat') {
      if (now - session.lastTeamChatMs < 300) return;
      session.lastTeamChatMs = now;
      if (packet.text.trim().startsWith('.')) {
        const res = this.matchZy.handleChatCommand(session.id, session.team, packet.text);
        if (res.handled) {
          this.broadcast({
            type: 'radio_broadcast',
            senderName: 'MATCHZY',
            team: session.team,
            text: res.notice,
            callout: 'Tournament',
          });
          if (res.swapTeamsRequired) {
            this.sessions.forEach((s) => {
              s.team = s.team === 'Vanguard' ? 'Syndicate' : 'Vanguard';
            });
            this.resetRound();
          } else if (res.startKnifeRoundRequired || res.startLiveMatchRequired) {
            this.resetRound();
          } else if (res.restoreSnapshot) {
            this.matchSim.ctScore = res.restoreSnapshot.ctScore;
            this.matchSim.tScore = res.restoreSnapshot.tScore;
            this.matchSim.ctLossStreak = res.restoreSnapshot.ctLossStreak;
            this.matchSim.tLossStreak = res.restoreSnapshot.tLossStreak;
            this.resetRound();
          }
          return;
        }
      }
      this.sessions.forEach((target) => {
        if (target.team === session.team) {
          this.sendToSession(target.id, {
            type: 'team_chat_broadcast',
            senderId: session.id,
            senderName: session.name,
            team: session.team,
            text: packet.text,
          });
        }
      });
      return;
    }

    if (packet.type === 'spray_logo') {
      if (now - session.lastSprayMs < 20000) return;
      session.lastSprayMs = now;
      this.broadcast({
        type: 'spray_event',
        emblemId: packet.emblemId,
        pos: packet.pos,
        normal: packet.normal,
      });
      return;
    }

    if (packet.type === 'breakable_hit') {
      const curHp = this.breakableHp.get(packet.blockId);
      if (curHp === undefined || curHp <= 0) return;
      const nextHp = curHp - Math.max(1, packet.damage);
      this.breakableHp.set(packet.blockId, nextHp);
      if (nextHp <= 0) {
        const col = this.breakableColliderMap.get(packet.blockId);
        if (col) {
          col.minY = -999;
          col.maxY = -998;
        }
        this.broadcast({ type: 'breakable_broken', blockId: packet.blockId });
      }
      return;
    }

    if (packet.type === 'call_vote') {
      const voters = Array.from(this.sessions.values()).map((s) => s.id);
      const started = this.voteSession.startVote({
        callerId: session.id,
        callerName: session.name,
        team: session.team,
        issue: packet.issue,
        target: packet.target,
        eligibleVoterIds: voters,
      });
      if (started.ok && started.state) {
        this.broadcastVoteState(started.state);
        if (!started.state.active && started.state.result === 'passed') {
          this.applyPassedVote(started.state.issue, started.state.target);
        }
      }
      return;
    }

    if (packet.type === 'cast_vote') {
      const cast = this.voteSession.castVote(session.id, packet.vote);
      if (cast.accepted && cast.state) {
        this.broadcastVoteState(cast.state);
        if (!cast.state.active && cast.state.result === 'passed') {
          this.applyPassedVote(cast.state.issue, cast.state.target);
        }
      }
      return;
    }
  }

  private issuePingChallenge(session: HumanSession, now: number): void {
    const nonce = this.pingNonceCounter++;
    session.pendingPingNonce = nonce;
    session.pendingPingSentAt = now;
    session.lastPingSentAt = now;
    this.sendToSession(session.id, { type: 'ping_challenge', nonce });
  }

  private sendEconomySync(session: HumanSession): void {
    this.sendToSession(session.id, {
      type: 'economy_sync',
      cash: session.cash,
      ownedWeapons: Array.from(session.ownedWeapons),
      armor: session.armor,
      hasHelmet: session.hasHelmet,
      hasDefuseKit: session.hasDefuseKit,
    });
  }

  private buildBuyContext(session: HumanSession) {
    let currentPrimaryId: string | null = null;
    let currentSecondaryId: string | null = null;
    for (const wId of session.ownedWeapons) {
      const def = WEAPONS[wId];
      if (!def) continue;
      if (def.slot === 1) currentPrimaryId = def.id;
      else if (def.slot === 2) currentSecondaryId = def.id;
    }
    const ownedUtilities: Record<string, number> = {};
    session.ownedUtilities.forEach((cnt, key) => {
      ownedUtilities[key] = cnt;
    });
    return {
      faction: session.team,
      cash: session.cash,
      currentPrimaryId,
      currentSecondaryId,
      armor: session.armor,
      hasHelmet: session.hasHelmet,
      hasDefuseKit: session.hasDefuseKit,
      hasNightVision: session.hasNightVision,
      ownedUtilities,
    };
  }

  private captureSessionRebuy(session: HumanSession): void {
    const ctx = this.buildBuyContext(session);
    const utilities: string[] = [];
    session.ownedUtilities.forEach((cnt, key) => {
      for (let i = 0; i < cnt; i++) utilities.push(key);
    });
    session.rebuySnapshot = {
      primaryWeaponId: ctx.currentPrimaryId,
      secondaryWeaponId: ctx.currentSecondaryId,
      armorTier: session.armor > 0 ? (session.hasHelmet ? 'kevlar-helmet' : 'kevlar') : 'none',
      hasDefuseKit: session.hasDefuseKit,
      hasNightVision: session.hasNightVision,
      utilities,
    };
  }

  private handleAutoBuy(session: HumanSession): void {
    if (session.isDead || !this.isInBuyWindowAndZone(session)) return;
    const plan = computeAutoBuySequence(this.buildBuyContext(session));
    for (const item of plan) {
      this.handleBuy(session, item);
    }
  }

  private handleRebuy(session: HumanSession): void {
    if (session.isDead || !this.isInBuyWindowAndZone(session)) return;
    const plan = computeRebuySequence(this.buildBuyContext(session), session.rebuySnapshot);
    for (const item of plan) {
      this.handleBuy(session, item);
    }
  }

  private handleBuy(session: HumanSession, item: string): void {
    if (session.isDead || !this.isInBuyWindowAndZone(session)) return;

    if (item === 'kevlar') {
      if (session.armor >= 100 || session.cash < ECONOMY.prices.kevlar) return;
      session.cash -= ECONOMY.prices.kevlar;
      session.armor = 100;
      this.captureSessionRebuy(session);
      this.sendEconomySync(session);
      return;
    }

    if (item === 'kevlar_helmet' || item === 'kevlar-helmet' || item === 'helmet') {
      const cost = session.armor >= 100 ? ECONOMY.prices.helmet : ECONOMY.prices.kevlarHelmetCombo;
      if ((session.armor >= 100 && session.hasHelmet) || session.cash < cost) return;
      session.cash -= cost;
      session.armor = 100;
      session.hasHelmet = true;
      this.captureSessionRebuy(session);
      this.sendEconomySync(session);
      return;
    }

    if (item === 'defuse_kit' || item === 'defuse-kit') {
      if (session.team !== 'Vanguard' || session.hasDefuseKit || session.cash < ECONOMY.prices.defuseKit) return;
      session.cash -= ECONOMY.prices.defuseKit;
      session.hasDefuseKit = true;
      this.captureSessionRebuy(session);
      this.sendEconomySync(session);
      return;
    }

    if (item === 'nvg') {
      if (session.hasNightVision || session.cash < ECONOMY.prices.nightVision) return;
      session.cash -= ECONOMY.prices.nightVision;
      session.hasNightVision = true;
      this.captureSessionRebuy(session);
      this.sendEconomySync(session);
      return;
    }

    if (item === 'primammo' || item === 'secammo') {
      const targetSlot = item === 'primammo' ? 1 : 2;
      const clipCost =
        item === 'primammo' ? ECONOMY.prices.primaryAmmoClip : ECONOMY.prices.secondaryAmmoClip;
      if (session.cash < clipCost) return;
      let targetWeaponId: string | null = null;
      for (const wId of session.ownedWeapons) {
        if (WEAPONS[wId]?.slot === targetSlot) {
          targetWeaponId = wId;
          break;
        }
      }
      if (!targetWeaponId) return;
      const def = WEAPONS[targetWeaponId];
      const ammo = session.weaponAmmo.get(targetWeaponId);
      if (!def || !ammo || ammo.reserve >= def.reserveAmmo) return;
      session.cash -= clipCost;
      ammo.reserve = Math.min(def.reserveAmmo, ammo.reserve + def.magCapacity);
      this.syncSessionActiveAmmo(session);
      this.sendEconomySync(session);
      return;
    }

    if (item in UTILITY_PRICES) {
      const price = UTILITY_PRICES[item];
      const currentCount = session.ownedUtilities.get(item) ?? 0;
      const cap = item === 'flashbang' ? 2 : 1;
      if (currentCount >= cap || session.cash < price) return;
      session.cash -= price;
      session.ownedUtilities.set(item, currentCount + 1);
      this.captureSessionRebuy(session);
      this.sendEconomySync(session);
      return;
    }

    const weapon = WEAPONS[item];
    if (!weapon || weapon.price <= 0 || session.cash < weapon.price) return;
    if (weapon.id === 'tactical-shield' && session.team !== 'Vanguard') return;
    // Block duplicate purchase of already-owned weapon
    if (session.ownedWeapons.has(weapon.id)) return;

    // Enforce competitive 1-primary / 1-secondary slot replacement
    if (weapon.slot === 1 || weapon.slot === 2) {
      for (const existingId of Array.from(session.ownedWeapons)) {
        const existingDef = WEAPONS[existingId];
        if (existingDef && existingDef.slot === weapon.slot) {
          session.ownedWeapons.delete(existingId);
        }
      }
    }

    session.cash -= weapon.price;
    session.ownedWeapons.add(weapon.id);
    session.weaponAmmo.set(weapon.id, { current: weapon.magCapacity, reserve: weapon.reserveAmmo });
    session.activeWeaponId = weapon.id;
    session.isReloading = false;
    session.isShieldRaised = false;
    this.syncSessionActiveAmmo(session);
    this.captureSessionRebuy(session);
    this.sendEconomySync(session);
  }

  private handleReload(session: HumanSession, now: number): void {
    if (session.isDead || session.isReloading) return;
    const weapon = WEAPONS[session.activeWeaponId];
    if (!weapon || weapon.category === 'melee') return;
    const ammo = session.weaponAmmo.get(weapon.id);
    if (!ammo || ammo.current >= weapon.magCapacity || ammo.reserve <= 0) return;
    session.isReloading = true;
    session.reloadCompleteAt = now + Math.round(weapon.reloadTime * 1000);
  }

  private handleUtilityThrow(
    session: HumanSession,
    packet: Extract<ClientPacket, { type: 'utility_throw' }>,
    _now: number
  ): void {
    if (session.isDead || this.matchSim.phase !== 'ROUND_LIVE') return;
    const count = session.ownedUtilities.get(packet.utilityType) ?? 0;
    if (count <= 0) return;
    session.ownedUtilities.set(packet.utilityType, count - 1);

    // Clamp throw origin to authoritative player eye position (prevent remote teleport throws)
    const eyeHeight = session.controller.state.isCrouching
      ? KINEMATICS.EYE_HEIGHT_CROUCH
      : KINEMATICS.EYE_HEIGHT_STAND;
    const origin: Vec3 = {
      x: session.controller.state.x,
      y: session.controller.state.y + eyeHeight,
      z: session.controller.state.z,
    };

    const dirLen = Math.hypot(packet.direction.x, packet.direction.y, packet.direction.z);
    if (dirLen < 1e-4) return;
    const direction: Vec3 = {
      x: packet.direction.x / dirLen,
      y: packet.direction.y / dirLen,
      z: packet.direction.z / dirLen,
    };

    const speed = packet.mode === 'long' ? 18 : packet.mode === 'medium' ? 11 : 5;
    const velocity: Vec3 = {
      x: direction.x * speed,
      y: direction.y * speed + 2.5,
      z: direction.z * speed,
    };

    const utilId = generateSecureId('util');

    // Queue authoritative physics-simulated grenade projectile (bounces off DE_CITADEL_BLOCKS, never clips walls!)
    const fuseSec =
      packet.utilityType === 'smoke-grenade'
        ? 1.5
        : packet.utilityType === 'he-grenade'
          ? 1.6
          : packet.utilityType === 'molotov'
            ? 2.2
            : 1.4;

    this.activeProjectiles.push({
      id: utilId,
      utilityType: packet.utilityType,
      ownerId: session.id,
      ownerName: session.name,
      ownerTeam: session.team,
      pos: { ...origin },
      vel: { ...velocity },
      fuseRemaining: fuseSec,
      detonateOnGround: packet.utilityType === 'molotov',
    });

    this.broadcast({
      type: 'utility_event',
      id: utilId,
      utilityType: packet.utilityType,
      origin,
      direction,
      velocity,
    });
  }

  private handlePlantDefuse(session: HumanSession, action: 'plant' | 'defuse' | 'cancel'): void {
    if (session.isDead || this.matchSim.phase !== 'ROUND_LIVE') {
      this.releasePlantDefuseLock(session);
      return;
    }
    if (action === 'cancel') {
      // Only the owning planter or defuser may cancel progress (blocks cross-team cancel griefing)
      this.releasePlantDefuseLock(session);
      return;
    }
    if (action === 'plant' && session.team === 'Syndicate' && !this.matchSim.isBombPlanted && !this.droppedBombPos) {
      if (this.activePlanterId && this.activePlanterId !== session.id) return;
      this.activePlanterId = session.id;
      session.plantDefuseAction = 'plant';
    } else if (action === 'defuse' && session.team === 'Vanguard' && this.matchSim.isBombPlanted) {
      if (this.activeDefuserId && this.activeDefuserId !== session.id) return;
      this.activeDefuserId = session.id;
      session.plantDefuseAction = 'defuse';
    }
  }

  private releasePlantDefuseLock(session: HumanSession): void {
    session.plantDefuseAction = 'none';
    if (this.activePlanterId === session.id) {
      this.activePlanterId = null;
      if (!this.matchSim.isBombPlanted) {
        this.matchSim.plantProgress = 0;
      }
    }
    if (this.activeDefuserId === session.id) {
      this.activeDefuserId = null;
      this.matchSim.defuseProgress = 0;
    }
  }

  private getBombSiteAt(x: number, z: number): 'A' | 'B' | null {
    const sites = this.mapDescriptor.bombsites;
    const dA = Math.hypot(x - sites.A.center.x, z - sites.A.center.z);
    if (dA <= sites.A.radius) return 'A';
    const dB = Math.hypot(x - sites.B.center.x, z - sites.B.center.z);
    if (dB <= sites.B.radius) return 'B';
    return null;
  }

  private handleFire(
    session: HumanSession,
    packet: Extract<ClientPacket, { type: 'fire' }>,
    now: number
  ): void {
    if (session.isDead || this.matchSim.phase !== 'ROUND_LIVE') return;

    // Weapon ownership validation (prevents firing unowned AWP on round 1)
    if (!session.ownedWeapons.has(packet.weaponId)) {
      return;
    }

    const weapon = WEAPONS[packet.weaponId];
    if (!weapon || weapon.id === 'tactical-shield' || session.isShieldRaised) return;

    // Enforce weapon-switch deploy delay if player switched weapons via fire packet
    if (session.activeWeaponId !== weapon.id) {
      session.activeWeaponId = weapon.id;
      session.isReloading = false;
      session.consecutiveShots = 0;
      session.deployCompleteAt = now + WEAPON_DEPLOY_MS;
      this.syncSessionActiveAmmo(session);
      return;
    }
    if (now < session.deployCompleteAt) return;
    this.syncSessionActiveAmmo(session);

    // Silent-Aim Angle Guard: reject FireAction if yaw OR pitch diverges by > 15° (0.26 rad)
    const yawDelta = Math.abs(
      Math.atan2(
        Math.sin(packet.yaw - session.controller.state.yaw),
        Math.cos(packet.yaw - session.controller.state.yaw)
      )
    );
    const pitchDelta = Math.abs(packet.pitch - session.controller.state.pitch);
    if (yawDelta > 0.26 || pitchDelta > 0.26) {
      return;
    }

    if (session.isReloading) return;

    session.isScoped = !!packet.isScoped;
    const fireIntervalMs = (60 / weapon.fireRateRpm) * 1000;
    const lastWeaponShot = session.lastShotTimeByWeapon.get(weapon.id) ?? 0;
    if (now - lastWeaponShot < fireIntervalMs * 0.9) return;

    // Decay consecutive spray shot counter based on weapon recovery time
    const recoveryMs = (session.controller.state.isCrouching ? weapon.recoveryTimeCrouch : weapon.recoveryTimeStand) * 1000;
    const elapsedSinceLastShot = now - lastWeaponShot;
    if (lastWeaponShot === 0 || elapsedSinceLastShot >= recoveryMs * 1.15) {
      session.consecutiveShots = 0;
    } else if (elapsedSinceLastShot > fireIntervalMs * 1.25) {
      const decaySteps = Math.floor((elapsedSinceLastShot - fireIntervalMs) / Math.max(40, recoveryMs * 0.25));
      session.consecutiveShots = Math.max(0, session.consecutiveShots - decaySteps);
    }

    const ammo = session.weaponAmmo.get(weapon.id);
    if (weapon.category !== 'melee') {
      if (!ammo || ammo.current <= 0) return;
      ammo.current--;
      session.currentAmmo = ammo.current;
    }

    session.lastShotTime = now;
    session.lastShotTimeByWeapon.set(weapon.id, now);

    // Dynamically bounded lag-compensated hitbox rewind using server-measured full RTT + exact CS2 sub-tick fraction
    const subtickFraction = packet.subtickFraction;
    const subtickTimeOffsetMs =
      subtickFraction !== undefined ? (subtickFraction - 1.0) * (1000 / 128) : 0;
    const rewoundTargets = this.lagComp.getRewoundTargets(
      now,
      packet.targetServerTime + subtickTimeOffsetMs,
      session.ping
    );

    const interpOrigin =
      subtickFraction !== undefined
        ? session.controller.getInterpolatedPosition(subtickFraction)
        : null;
    const eyeHeight = session.controller.state.isCrouching
      ? KINEMATICS.EYE_HEIGHT_CROUCH
      : KINEMATICS.EYE_HEIGHT_STAND;
    const origin = interpOrigin
      ? { x: interpOrigin.x, y: interpOrigin.eyeY, z: interpOrigin.z }
      : {
          x: session.controller.state.x,
          y: session.controller.state.y + eyeHeight,
          z: session.controller.state.z,
        };

    // Deterministic server-authoritative spread + spray pattern calculation (untrusted packet.direction ignored!)
    const speed = session.controller.getHorizontalSpeed();
    const shotSeed = ((this.tick * 2654435761) ^ (packet.seq * 40503) ^ (session.entitySlot * 97)) >>> 0;
    const { direction } = computeDeterministicShotDirection(
      packet.yaw,
      packet.pitch,
      weapon,
      speed,
      session.controller.state.isGrounded,
      session.controller.state.isCrouching,
      session.isScoped,
      session.consecutiveShots,
      shotSeed
    );
    session.consecutiveShots++;

    const ray: Ray = { origin, direction };
    if (weapon.category !== 'melee') {
      this.carveServerSmokes(origin, direction, weapon.category);
    }
    const isSilencedDetached = session.detachedSilencers.has(weapon.id);
    const baseDmg =
      packet.isSecondaryMelee && weapon.id === 'garam-karambit'
        ? 90
        : isSilencedDetached && weapon.unsilencedDamageBonus
          ? weapon.damage + weapon.unsilencedDamageBonus
          : weapon.damage;
    const maxDistance = weapon.category === 'melee' ? MELEE_MAX_RANGE : 250;

    // CS 1.6 Multi-Pellet Shotgun Raycast (Leone M3 / XM1014)
    if (weapon.pelletCount && weapon.pelletCount > 1) {
      const pelletOutcomes = executeShotgunRaycast(
        origin,
        packet.yaw,
        packet.pitch,
        weapon.pelletCount,
        weapon.pelletSpreadRad ?? 0.062,
        baseDmg,
        weapon.armorPenetration,
        weapon.penetrationPower,
        this.mapDescriptor.blocks,
        rewoundTargets,
        weapon.damageDropoffPer10m,
        this.spatialGrid,
        weapon.headDamageMultiplier,
        shotSeed
      );

      const damageByTarget = new Map<
        string,
        { totalDamage: number; totalArmorDamage: number; anyHeadshot: boolean }
      >();
      for (const pellet of pelletOutcomes) {
        for (const hit of pellet.hits) {
          if (!hit.targetId) continue;
          const prev = damageByTarget.get(hit.targetId) ?? {
            totalDamage: 0,
            totalArmorDamage: 0,
            anyHeadshot: false,
          };
          prev.totalDamage += hit.awardedDamage;
          prev.totalArmorDamage += hit.armorDamage;
          if (hit.isHeadshot) prev.anyHeadshot = true;
          damageByTarget.set(hit.targetId, prev);
        }
      }

      for (const [targetId, agg] of damageByTarget.entries()) {
        const victimHuman = this.sessions.get(targetId);
        const victimBot = this.bots.find((b) => b.active && b.id === targetId);
        if (victimHuman && !victimHuman.isDead && victimHuman.team !== session.team) {
          if (
            isBlockedByTacticalShield(
              ray.direction,
              victimHuman.controller.state.yaw,
              victimHuman.isShieldRaised,
              agg.anyHeadshot ? 'HEAD' : 'CHEST'
            )
          ) {
            continue;
          }
          this.applyDamageToHuman(
            victimHuman,
            agg.totalDamage,
            agg.totalArmorDamage,
            weapon.taggingPower,
            session.id,
            session.name,
            weapon.name,
            weapon.killReward,
            agg.anyHeadshot
          );
        } else if (victimBot && !victimBot.isDead && victimBot.team !== session.team) {
          this.applyDamageToBot(
            victimBot,
            agg.totalDamage,
            agg.totalArmorDamage,
            weapon.taggingPower,
            session.id,
            session.name,
            weapon.name,
            weapon.killReward,
            agg.anyHeadshot
          );
        }
      }
      return;
    }

    const hits = executeTacticalRaycast(
      ray,
      baseDmg,
      weapon.armorPenetration,
      weapon.penetrationPower,
      maxDistance,
      this.mapDescriptor.blocks,
      rewoundTargets,
      weapon.damageDropoffPer10m,
      this.spatialGrid,
      weapon.headDamageMultiplier
    );

    const allowCollateral = weapon.penetrationPower >= 250;

    for (const hit of hits) {
      if (!hit.targetId) continue;

      const victimHuman = this.sessions.get(hit.targetId);
      const victimBot = this.bots.find((b) => b.active && b.id === hit.targetId);

      if (victimHuman && !victimHuman.isDead && victimHuman.team !== session.team) {
        if (
          isBlockedByTacticalShield(
            ray.direction,
            victimHuman.controller.state.yaw,
            victimHuman.isShieldRaised,
            hit.hitZone
          )
        ) {
          continue;
        }
        this.applyDamageToHuman(
          victimHuman,
          hit.awardedDamage,
          hit.armorDamage,
          weapon.taggingPower,
          session.id,
          session.name,
          weapon.name,
          weapon.killReward,
          !!hit.isHeadshot
        );
        if (!allowCollateral) break;
      } else if (victimBot && !victimBot.isDead && victimBot.team !== session.team) {
        this.applyDamageToBot(
          victimBot,
          hit.awardedDamage,
          hit.armorDamage,
          weapon.taggingPower,
          session.id,
          session.name,
          weapon.name,
          weapon.killReward,
          !!hit.isHeadshot
        );
        if (!allowCollateral) break;
      }
    }
  }

  private applyDamageToHuman(
    victim: HumanSession,
    healthDamage: number,
    armorDamage: number,
    taggingPower: number,
    attackerId: string,
    attackerName: string,
    weaponName: string,
    killReward: number,
    isHeadshot: boolean
  ): void {
    if (victim.isDead || healthDamage <= 0) return;
    victim.health = Math.max(0, victim.health - healthDamage);
    victim.armor = Math.max(0, victim.armor - armorDamage);
    if (taggingPower < 1.0) {
      victim.controller.applyTagging(taggingPower);
    }

    const attacker = this.sessions.get(attackerId);
    if (attacker) {
      this.sendToSession(attacker.id, {
        type: 'hit_confirm',
        targetId: victim.id,
        damage: healthDamage,
        isHeadshot,
        victimHealth: victim.health,
      });
    }

    if (victim.health <= 0) {
      victim.isDead = true;
      this.releasePlantDefuseLock(victim);
      victim.deaths++;
      if (attacker) {
        attacker.kills++;
        attacker.cash = Math.min(ECONOMY.maxCash, attacker.cash + killReward);
        this.sendEconomySync(attacker);
      } else {
        const botKiller = this.bots.find((b) => b.id === attackerId);
        if (botKiller) {
          botKiller.kills++;
          botKiller.inventory.cash = Math.min(ECONOMY.maxCash, botKiller.inventory.cash + killReward);
        }
      }
      this.aiKernel?.blackboards[victim.team].reportDanger(
        'teammate_death',
        victim.controller.state,
        this.simTimeSec,
        this.mapDescriptor.aiConfig.navGraph,
        this.mapDescriptor.blocks
      );
      this.broadcast({
        type: 'kill_event',
        killerId: attackerId,
        killerName: attackerName,
        victimId: victim.id,
        victimName: victim.name,
        weaponName,
        headshot: isHeadshot,
        reward: killReward,
      });
      this.checkTeamElimination();
    }
  }

  private applyDamageToBot(
    victim: ServerBot,
    healthDamage: number,
    armorDamage: number,
    taggingPower: number,
    attackerId: string,
    attackerName: string,
    weaponName: string,
    killReward: number,
    isHeadshot: boolean
  ): void {
    if (!victim.active || victim.isDead || healthDamage <= 0) return;
    victim.health = Math.max(0, victim.health - healthDamage);
    victim.armor = Math.max(0, victim.armor - armorDamage);
    victim.inventory.armor = victim.armor;
    this.recentDamageByVictim.set(victim.id, { attackerId, timestampSec: this.simTimeSec });
    if (taggingPower < 1.0) {
      victim.controller.applyTagging(taggingPower);
    }

    const attacker = this.sessions.get(attackerId);
    if (attacker) {
      this.sendToSession(attacker.id, {
        type: 'hit_confirm',
        targetId: victim.id,
        damage: healthDamage,
        isHeadshot,
        victimHealth: victim.health,
      });
    }

    if (victim.health <= 0) {
      victim.isDead = true;
      victim.deaths++;
      if (this.activePlanterId === victim.id) {
        this.activePlanterId = null;
        this.matchSim.plantProgress = 0;
      }
      if (this.activeDefuserId === victim.id) {
        this.activeDefuserId = null;
        this.matchSim.defuseProgress = 0;
      }
      if (victim.isCarryingBomb) {
        victim.isCarryingBomb = false;
        this.droppedBombPos = {
          x: victim.controller.state.x,
          y: victim.controller.state.y,
          z: victim.controller.state.z,
        };
      }
      // Drop primary weapon on death (classic CS economy)
      victim.inventory.primaryWeaponId = null;
      victim.inventory.armor = 0;
      victim.inventory.hasHelmet = false;
      victim.inventory.hasDefuseKit = false;
      victim.hasDefuseKit = false;

      if (attacker) {
        attacker.kills++;
        attacker.cash = Math.min(ECONOMY.maxCash, attacker.cash + killReward);
        this.sendEconomySync(attacker);
      } else {
        const botKiller = this.bots.find((b) => b.id === attackerId);
        if (botKiller) {
          botKiller.kills++;
          botKiller.inventory.cash = Math.min(ECONOMY.maxCash, botKiller.inventory.cash + killReward);
        }
      }
      this.aiKernel?.blackboards[victim.team].reportDanger(
        'teammate_death',
        victim.controller.state,
        this.simTimeSec,
        this.mapDescriptor.aiConfig.navGraph,
        this.mapDescriptor.blocks
      );
      this.broadcast({
        type: 'kill_event',
        killerId: attackerId,
        killerName: attackerName,
        victimId: victim.id,
        victimName: victim.name,
        weaponName,
        headshot: isHeadshot,
        reward: killReward,
      });
      this.checkTeamElimination();
    }
  }

  private checkTeamElimination(): void {
    if (this.matchSim.phase !== 'ROUND_LIVE') return;

    let vanguardAlive = 0;
    let syndicateAlive = 0;

    this.sessions.forEach((s) => {
      if (!s.isDead) {
        if (s.team === 'Vanguard') vanguardAlive++;
        else syndicateAlive++;
      }
    });
    for (const b of this.bots) {
      if (b.active && !b.isDead) {
        if (b.team === 'Vanguard') vanguardAlive++;
        else syndicateAlive++;
      }
    }

    if (vanguardAlive === 0) {
      const res = this.matchSim.endRound('Syndicate', 'Vanguard Team Eliminated');
      this.applyRoundEnd(res);
    } else if (syndicateAlive === 0 && !this.matchSim.isBombPlanted) {
      const res = this.matchSim.endRound('Vanguard', 'Syndicate Team Eliminated');
      this.applyRoundEnd(res);
    }
  }

  public stop(): void {
    this.isRunning = false;
    if (this.loopTimeoutHandle) {
      clearTimeout(this.loopTimeoutHandle);
      this.loopTimeoutHandle = null;
    }
  }

  private startLoop(): void {
    this.isRunning = true;
    const tickIntervalNs = BigInt(Math.round(1e9 / this.TICK_RATE));
    let nextTickNs = process.hrtime.bigint();

    const tickStep = () => {
      if (!this.isRunning) return;

      const nowNs = process.hrtime.bigint();
      if (nowNs >= nextTickNs) {
        this.tickAuthoritative();
        nextTickNs += tickIntervalNs;

        if (nowNs - nextTickNs > tickIntervalNs * 2n) {
          nextTickNs = nowNs + tickIntervalNs;
        }
      }

      const diffNs = nextTickNs - process.hrtime.bigint();
      const delayMs = diffNs > 1_000_000n ? Math.max(0, Number(diffNs / 1_000_000n)) : 0;
      this.loopTimeoutHandle = setTimeout(tickStep, delayMs);
    };

    tickStep();
  }

  private updateProjectilesAndZones(now: number): void {
    // 1. Step flying grenade projectiles against active map blocks
    for (let i = this.activeProjectiles.length - 1; i >= 0; i--) {
      const proj = this.activeProjectiles[i];
      const stepRes = stepGrenadePhysics(
        proj.pos,
        proj.vel,
        this.TICK_DT,
        this.mapDescriptor.blocks,
        0.08,
        0.45,
        15.5,
        this.spatialGrid,
        this.mapDescriptor.bounds
      );
      proj.fuseRemaining -= this.TICK_DT;

      const shouldDetonate = proj.fuseRemaining <= 0 || (proj.detonateOnGround && stepRes.hitGround);
      if (!shouldDetonate) continue;

      this.activeProjectiles.splice(i, 1);

      if (proj.utilityType === 'smoke-grenade') {
        const center = { x: proj.pos.x, y: Math.max(0.5, proj.pos.y + 1.2), z: proj.pos.z };
        const cells = buildVolumetricSmokeVoxels(
          proj.pos,
          this.mapDescriptor.blocks,
          this.spatialGrid,
          { maxCells: 52, voxelStep: 0.92 }
        );
        const holesUntilSec = new Float32Array(cells.length);
        const nowSec = now / 1000;
        this.activeSmokes.push({
          id: proj.id,
          center,
          radius: 4.6,
          cells,
          cellRadius: SMOKE_CELL_RADIUS,
          holesUntilSec,
          clearedUntilSec: -1,
          clearedDeltaSec: -1,
          clockSec: nowSec,
          expiresAt: now + 18000,
        });
      } else if (proj.utilityType === 'molotov') {
        this.activeMolotovs.push({
          id: proj.id,
          center: { x: proj.pos.x, y: proj.pos.y, z: proj.pos.z },
          radius: 3.2,
          expiresAt: now + 7000,
          ownerId: proj.ownerId,
          ownerName: proj.ownerName,
          ownerTeam: proj.ownerTeam,
        });
      } else if (proj.utilityType === 'he-grenade') {
        this.detonateHE(proj);
        this.emitAcousticEvent('grenade_impact', proj.ownerId, proj.ownerTeam, proj.pos);
      } else if (proj.utilityType === 'flashbang') {
        this.detonateFlashbang(proj);
        this.emitAcousticEvent('grenade_impact', proj.ownerId, proj.ownerTeam, proj.pos);
      }
    }

    // 2. Step active Molotov burn zones (40 DPS)
    for (let i = this.activeMolotovs.length - 1; i >= 0; i--) {
      const zone = this.activeMolotovs[i];
      if (zone.expiresAt <= now) {
        this.activeMolotovs.splice(i, 1);
        continue;
      }

      // Smoke extinguishes overlapping Molotov fire
      const extinguished = this.activeSmokes.some((sm) => {
        const d = Math.hypot(sm.center.x - zone.center.x, sm.center.z - zone.center.z);
        return d < sm.radius + zone.radius * 0.5;
      });
      if (extinguished) {
        this.activeMolotovs.splice(i, 1);
        continue;
      }

      this.sessions.forEach((s) => {
        if (s.isDead) return;
        const dmg = computeMolotovTickDamage(zone.center, zone.radius, s.controller.state, this.TICK_DT, s.armor);
        if (dmg.healthDamage > 0) {
          s.burnDamageAccum += dmg.healthDamage;
          if (s.burnDamageAccum >= 4) {
            const apply = Math.floor(s.burnDamageAccum);
            s.burnDamageAccum -= apply;
            this.applyDamageToHuman(
              s,
              apply,
              Math.round(dmg.armorDamage),
              1.0,
              zone.ownerId,
              zone.ownerName,
              'Incendiary Molotov',
              300,
              false
            );
          }
        }
      });

      for (const b of this.bots) {
        if (!b.active || b.isDead) continue;
        const dmg = computeMolotovTickDamage(zone.center, zone.radius, b.controller.state, this.TICK_DT, b.armor);
        if (dmg.healthDamage > 0) {
          b.burnDamageAccum += dmg.healthDamage;
          if (b.burnDamageAccum >= 4) {
            const apply = Math.floor(b.burnDamageAccum);
            b.burnDamageAccum -= apply;
            this.applyDamageToBot(
              b,
              apply,
              Math.round(dmg.armorDamage),
              1.0,
              zone.ownerId,
              zone.ownerName,
              'Incendiary Molotov',
              300,
              false
            );
          }
        }
      }
    }
  }

  private carveServerSmokes(origin: Vec3, dir: Vec3, category: string): void {
    if (this.activeSmokes.length === 0) return;
    const kind: SmokeCarveWeaponKind =
      category === 'sniper'
        ? 'sniper'
        : category === 'shotgun'
          ? 'shotgun'
          : category === 'smg'
            ? 'smg'
            : category === 'pistol'
              ? 'pistol'
              : 'rifle';
    const nowSec = Date.now() / 1000;
    for (const sm of this.activeSmokes) {
      carveSmokeBulletTunnel(origin, dir, sm.cells, sm.holesUntilSec, nowSec, kind, 65);
      sm.clockSec = nowSec;
    }
  }

  private detonateHE(proj: ServerProjectile): void {
    const nowSec = Date.now() / 1000;
    for (const sm of this.activeSmokes) {
      const disp = disperseSmokeWithHE(
        proj.pos,
        sm.center,
        sm.cells,
        sm.holesUntilSec,
        nowSec,
        this.mapDescriptor.blocks,
        this.spatialGrid
      );
      if (disp.fullCloudCleared) {
        sm.clearedUntilSec = nowSec + disp.clearDurationSec;
        sm.clearedDeltaSec = disp.clearDurationSec;
      }
      sm.clockSec = nowSec;
    }

    this.sessions.forEach((s) => {
      if (s.isDead) return;
      const dmg = computeHEDamage(proj.pos, s.controller.state, s.armor, this.mapDescriptor.blocks, this.spatialGrid);
      if (dmg.healthDamage > 0) {
        this.applyDamageToHuman(
          s,
          dmg.healthDamage,
          dmg.armorDamage,
          0.75,
          proj.ownerId,
          proj.ownerName,
          'High Explosive Grenade',
          300,
          false
        );
      }
    });

    for (const b of this.bots) {
      if (!b.active || b.isDead) continue;
      const dmg = computeHEDamage(proj.pos, b.controller.state, b.armor, this.mapDescriptor.blocks, this.spatialGrid);
      if (dmg.healthDamage > 0) {
        this.applyDamageToBot(
          b,
          dmg.healthDamage,
          dmg.armorDamage,
          0.75,
          proj.ownerId,
          proj.ownerName,
          'High Explosive Grenade',
          300,
          false
        );
      }
    }
  }

  private detonateFlashbang(proj: ServerProjectile): void {
    for (const b of this.bots) {
      if (!b.active || b.isDead) continue;
      const eye: Vec3 = {
        x: b.controller.state.x,
        y: b.controller.state.y + (b.controller.state.isCrouching ? KINEMATICS.EYE_HEIGHT_CROUCH : KINEMATICS.EYE_HEIGHT_STAND),
        z: b.controller.state.z,
      };
      const dx = proj.pos.x - eye.x;
      const dy = proj.pos.y - eye.y;
      const dz = proj.pos.z - eye.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 20) continue;
      if (!hasLineOfSight(eye, proj.pos, this.mapDescriptor.blocks, this.activeSmokes, this.spatialGrid)) continue;
      const fwdX = -Math.sin(b.controller.state.yaw);
      const fwdZ = -Math.cos(b.controller.state.yaw);
      const horiz = Math.hypot(dx, dz) || 1;
      const dot = (fwdX * dx + fwdZ * dz) / horiz;
      const duration = dot > 0.2 ? Math.max(0.8, 3.2 * (1 - dist / 22)) : Math.max(0.35, 1.1 * (1 - dist / 20));
      b.blindTimerSec = Math.max(b.blindTimerSec, duration);
    }
  }

  private executeServerBotShot(bot: ServerBot, aimDir: Vec3, now: number): void {
    const weapon = WEAPONS[bot.inventory.activeWeaponId] ?? WEAPONS['garam-47'];
    const ammo = bot.inventory.ammoByWeapon[weapon.id];
    if (weapon.category !== 'melee' && (!ammo || ammo.clip <= 0)) return;
    if (bot.isReloading) return;

    const minIntervalMs = (60 / Math.max(30, weapon.fireRateRpm)) * 1000;
    if (now - bot.lastShotTime < minIntervalMs * 0.92) return;

    const recoveryMs = (bot.controller.state.isCrouching ? weapon.recoveryTimeCrouch : weapon.recoveryTimeStand) * 1000;
    const elapsedSinceLastShot = now - bot.lastShotTime;
    if (bot.lastShotTime === 0 || elapsedSinceLastShot >= recoveryMs * 1.15) {
      bot.consecutiveShots = 0;
    } else if (elapsedSinceLastShot > minIntervalMs * 1.25) {
      const decaySteps = Math.floor((elapsedSinceLastShot - minIntervalMs) / Math.max(40, recoveryMs * 0.25));
      bot.consecutiveShots = Math.max(0, bot.consecutiveShots - decaySteps);
    }

    bot.lastShotTime = now;
    if (weapon.category !== 'melee' && ammo) {
      ammo.clip--;
    }

    const eyeY =
      bot.controller.state.y +
      (bot.controller.state.isCrouching ? KINEMATICS.EYE_HEIGHT_CROUCH : KINEMATICS.EYE_HEIGHT_STAND);
    const origin: Vec3 = { x: bot.controller.state.x, y: eyeY, z: bot.controller.state.z };
    const horizSpeed = Math.hypot(bot.controller.state.vx, bot.controller.state.vz);

    const aimLen = Math.hypot(aimDir.x, aimDir.y, aimDir.z) || 1;
    const aimYaw = Math.atan2(-aimDir.x / aimLen, -aimDir.z / aimLen);
    const aimPitch = Math.asin(Math.max(-1, Math.min(1, aimDir.y / aimLen)));
    const shotSeed = ((this.tick * 2654435761) ^ (bot.entitySlot * 97) ^ (bot.consecutiveShots * 31)) >>> 0;

    const { direction: shotDir } = computeDeterministicShotDirection(
      aimYaw,
      aimPitch,
      weapon,
      horizSpeed,
      bot.controller.state.isGrounded,
      bot.controller.state.isCrouching,
      bot.isScoped,
      bot.consecutiveShots,
      shotSeed
    );
    bot.consecutiveShots++;

    const isSuppressed = weapon.id === 'usp-s' || weapon.id === 'vanguard-m4' || weapon.id === 'tmp';
    this.emitAcousticEvent(isSuppressed ? 'suppressed_gunfire' : 'gunfire', bot.id, bot.team, origin);

    const targets: Array<{
      id: string;
      name: string;
      team: 'Vanguard' | 'Syndicate';
      center: Vec3;
      hasHelmet: boolean;
      armor: number;
      isDead: boolean;
      isCrouched: boolean;
      yaw: number;
    }> = [];

    this.sessions.forEach((s) => {
      if (s.isDead || s.team === bot.team) return;
      targets.push({
        id: s.id,
        name: s.name,
        team: s.team,
        center: { x: s.controller.state.x, y: s.controller.state.y, z: s.controller.state.z },
        hasHelmet: s.hasHelmet,
        armor: s.armor,
        isDead: false,
        isCrouched: s.controller.state.isCrouching,
        yaw: s.controller.state.yaw,
      });
    });

    for (const other of this.bots) {
      if (!other.active || other.isDead || other.team === bot.team || other.id === bot.id) continue;
      targets.push({
        id: other.id,
        name: other.name,
        team: other.team,
        center: { x: other.controller.state.x, y: other.controller.state.y, z: other.controller.state.z },
        hasHelmet: other.hasHelmet,
        armor: other.armor,
        isDead: false,
        isCrouched: other.controller.state.isCrouching,
        yaw: other.controller.state.yaw,
      });
    }

    const ray: Ray = { origin, direction: shotDir };
    if (weapon.category !== 'melee') {
      this.carveServerSmokes(origin, shotDir, weapon.category);
    }
    const maxDistance = weapon.category === 'melee' ? MELEE_MAX_RANGE : 250;

    if (weapon.pelletCount && weapon.pelletCount > 1) {
      const pelletOutcomes = executeShotgunRaycast(
        origin,
        aimYaw,
        aimPitch,
        weapon.pelletCount,
        weapon.pelletSpreadRad ?? 0.062,
        weapon.damage,
        weapon.armorPenetration,
        weapon.penetrationPower,
        this.mapDescriptor.blocks,
        targets,
        weapon.damageDropoffPer10m,
        this.spatialGrid,
        weapon.headDamageMultiplier,
        shotSeed
      );

      const damageByTarget = new Map<
        string,
        { totalDamage: number; totalArmorDamage: number; anyHeadshot: boolean }
      >();
      for (const pellet of pelletOutcomes) {
        for (const hit of pellet.hits) {
          if (!hit.targetId || hit.awardedDamage <= 0) continue;
          const prev = damageByTarget.get(hit.targetId) ?? {
            totalDamage: 0,
            totalArmorDamage: 0,
            anyHeadshot: false,
          };
          prev.totalDamage += hit.awardedDamage;
          prev.totalArmorDamage += hit.armorDamage;
          if (hit.isHeadshot) prev.anyHeadshot = true;
          damageByTarget.set(hit.targetId, prev);
        }
      }

      for (const [targetId, agg] of damageByTarget.entries()) {
        const humanVictim = this.sessions.get(targetId);
        if (humanVictim && !humanVictim.isDead && humanVictim.team !== bot.team) {
          if (
            isBlockedByTacticalShield(
              ray.direction,
              humanVictim.controller.state.yaw,
              humanVictim.isShieldRaised,
              agg.anyHeadshot ? 'HEAD' : 'CHEST'
            )
          ) {
            continue;
          }
          this.applyDamageToHuman(
            humanVictim,
            agg.totalDamage,
            agg.totalArmorDamage,
            weapon.taggingPower,
            bot.id,
            bot.name,
            weapon.name,
            weapon.killReward,
            agg.anyHeadshot
          );
          continue;
        }
        const botVictim = this.bots.find((b) => b.active && b.id === targetId);
        if (botVictim && !botVictim.isDead && botVictim.team !== bot.team) {
          this.applyDamageToBot(
            botVictim,
            agg.totalDamage,
            agg.totalArmorDamage,
            weapon.taggingPower,
            bot.id,
            bot.name,
            weapon.name,
            weapon.killReward,
            agg.anyHeadshot
          );
        }
      }
      return;
    }

    const hits = executeTacticalRaycast(
      ray,
      weapon.damage,
      weapon.armorPenetration,
      weapon.penetrationPower,
      maxDistance,
      this.mapDescriptor.blocks,
      targets,
      weapon.damageDropoffPer10m,
      this.spatialGrid,
      weapon.headDamageMultiplier
    );

    const allowCollateral = weapon.penetrationPower >= 250;
    for (const hit of hits) {
      if (!hit.hit || !hit.targetId || hit.awardedDamage <= 0) continue;
      const humanVictim = this.sessions.get(hit.targetId);
      if (humanVictim && !humanVictim.isDead && humanVictim.team !== bot.team) {
        if (
          isBlockedByTacticalShield(
            ray.direction,
            humanVictim.controller.state.yaw,
            humanVictim.isShieldRaised,
            hit.hitZone ?? (hit.isHeadshot ? 'HEAD' : 'CHEST')
          )
        ) {
          continue;
        }
        this.applyDamageToHuman(
          humanVictim,
          hit.awardedDamage,
          hit.armorDamage,
          weapon.taggingPower,
          bot.id,
          bot.name,
          weapon.name,
          weapon.killReward,
          Boolean(hit.isHeadshot)
        );
        if (!allowCollateral) break;
        continue;
      }
      const botVictim = this.bots.find((b) => b.active && b.id === hit.targetId);
      if (botVictim && !botVictim.isDead && botVictim.team !== bot.team) {
        this.applyDamageToBot(
          botVictim,
          hit.awardedDamage,
          hit.armorDamage,
          weapon.taggingPower,
          bot.id,
          bot.name,
          weapon.name,
          weapon.killReward,
          Boolean(hit.isHeadshot)
        );
        if (!allowCollateral) break;
      }
    }
  }

  private updateServerBots(now: number): void {
    const activeBots = this.bots.filter((b) => b.active);
    if (activeBots.length === 0) return;

    const isFreezeTime = this.matchSim.phase === 'FREEZE_TIME';
    const isLive = this.matchSim.phase === 'ROUND_LIVE';
    if (!isFreezeTime && !isLive) return;

    // 1. Update reloads & flash blind decay
    for (const b of activeBots) {
      if (b.blindTimerSec > 0) {
        b.blindTimerSec = Math.max(0, b.blindTimerSec - this.TICK_DT);
      }
      if (b.isReloading && now >= b.reloadCompleteAt) {
        const wDef = WEAPONS[b.inventory.activeWeaponId];
        const ammo = wDef ? b.inventory.ammoByWeapon[wDef.id] : undefined;
        if (wDef && ammo) {
          const needed = wDef.magCapacity - ammo.clip;
          const transfer = Math.min(needed, ammo.reserve);
          ammo.clip += transfer;
          ammo.reserve -= transfer;
        }
        b.isReloading = false;
      }
      if (now - b.lastShotTime > 420) {
        b.consecutiveShots = 0;
      }
    }

    // 1B. Check dropped C4 pickup by alive Syndicate operators (human or bot) within <= 1.4m
    if (isLive && !this.matchSim.isBombPlanted && this.droppedBombPos) {
      let pickedUp = false;
      this.sessions.forEach((s) => {
        if (pickedUp || s.isDead || s.team !== 'Syndicate' || !this.droppedBombPos) return;
        const d = Math.hypot(
          s.controller.state.x - this.droppedBombPos.x,
          s.controller.state.z - this.droppedBombPos.z
        );
        if (d <= 1.4) {
          this.droppedBombPos = null;
          pickedUp = true;
        }
      });
      if (!pickedUp && this.droppedBombPos) {
        for (const b of activeBots) {
          if (b.isDead || b.team !== 'Syndicate') continue;
          const d = Math.hypot(
            b.controller.state.x - this.droppedBombPos.x,
            b.controller.state.z - this.droppedBombPos.z
          );
          if (d <= 1.4) {
            b.isCarryingBomb = true;
            this.droppedBombPos = null;
            break;
          }
        }
      }
    }

    // 2. Build authoritative entity snapshot for TacticalAIKernel
    const entities: BotEntitySnapshot[] = [];
    const inventories = new Map<string, BotInventoryState>();

    this.sessions.forEach((s) => {
      entities.push({
        id: s.id,
        team: s.team,
        position: { x: s.controller.state.x, y: s.controller.state.y, z: s.controller.state.z },
        velocity: { x: s.controller.state.vx, y: s.controller.state.vy, z: s.controller.state.vz },
        yaw: s.controller.state.yaw,
        pitch: s.controller.state.pitch,
        health: s.health,
        armor: s.armor,
        isAlive: !s.isDead,
        isCrouching: s.controller.state.isCrouching,
        activeWeaponId: s.activeWeaponId,
        ammoInMag: s.currentAmmo,
        reserveAmmo: s.reserveAmmo,
        isReloading: s.isReloading,
        isScoped: s.isScoped,
        blindTimerSec: 0,
        hasDefuseKit: s.hasDefuseKit,
        isPlanting: s.plantDefuseAction === 'plant',
        isDefusing: s.plantDefuseAction === 'defuse',
      });
    });

    let bombCarrierId: string | null = null;
    let bombCarrierIndex: number | 'player' | -1 = -1;
    let synIdx = 0;

    for (const b of activeBots) {
      const ammo = b.inventory.ammoByWeapon[b.inventory.activeWeaponId] ?? { clip: 0, reserve: 0 };
      inventories.set(b.id, b.inventory);
      if (b.team === 'Syndicate') {
        if (b.isCarryingBomb && !b.isDead) {
          bombCarrierId = b.id;
          bombCarrierIndex = synIdx;
        }
        synIdx++;
      }
      entities.push({
        id: b.id,
        team: b.team,
        position: { x: b.controller.state.x, y: b.controller.state.y, z: b.controller.state.z },
        velocity: { x: b.controller.state.vx, y: b.controller.state.vy, z: b.controller.state.vz },
        yaw: b.controller.state.yaw,
        pitch: b.controller.state.pitch,
        health: b.health,
        armor: b.armor,
        isAlive: !b.isDead,
        isCrouching: b.controller.state.isCrouching,
        activeWeaponId: b.inventory.activeWeaponId,
        ammoInMag: ammo.clip,
        reserveAmmo: ammo.reserve,
        isReloading: b.isReloading,
        isScoped: b.isScoped,
        blindTimerSec: b.blindTimerSec,
        hasDefuseKit: b.hasDefuseKit,
        isPlanting: this.activePlanterId === b.id,
        isDefusing: this.activeDefuserId === b.id,
        isCarryingBomb: b.isCarryingBomb,
        profileName: b.name,
        difficulty: b.difficulty,
        firingPolicy: b.firingPolicy,
      });
    }

    const activeFires: ActiveFireHazard[] = this.activeMolotovs.map((m) => ({
      id: m.id,
      center: m.center,
      radius: m.radius,
      expiresAtSec: this.simTimeSec + Math.max(0, (m.expiresAt - now) / 1000),
    }));

    const bombCarrierBot = bombCarrierId ? activeBots.find((b) => b.id === bombCarrierId) : undefined;
    const bombPos: Vec3 | null = this.matchSim.isBombPlanted
      ? this.matchSim.bombPos
        ? { ...this.matchSim.bombPos }
        : null
      : this.droppedBombPos
        ? { ...this.droppedBombPos }
        : bombCarrierBot
          ? {
              x: bombCarrierBot.controller.state.x,
              y: bombCarrierBot.controller.state.y,
              z: bombCarrierBot.controller.state.z,
            }
          : null;

    const c4State = this.matchSim.isBombPlanted
      ? this.activeDefuserId
        ? ('DEFUSING' as const)
        : ('PLANTED' as const)
      : this.droppedBombPos
        ? ('DROPPED' as const)
        : this.activePlanterId
          ? ('PLANTING' as const)
          : ('CARRIED' as const);

    const commands = this.aiKernel.step(
      activeBots.map((b) => b.id),
      {
        dt: this.TICK_DT,
        simTimeSec: this.simTimeSec,
        remainingRoundSec: this.matchSim.phaseTimer,
        isFreezeTime,
        objectiveType: this.mapDescriptor.objectiveType,
        entities,
        blocks: this.mapDescriptor.blocks,
        spatialGrid: this.spatialGrid,
        bounds: this.mapDescriptor.bounds,
        activeSmokes: this.activeSmokes,
        activeFires,
        bomb: {
          planted: this.matchSim.isBombPlanted,
          state: c4State,
          position: bombPos,
          droppedPosition: this.droppedBombPos ? { ...this.droppedBombPos } : null,
          carrierId: bombCarrierId,
          carrierIndex: bombCarrierIndex,
          site: this.matchSim.bombSite ? (this.matchSim.bombSite.toLowerCase() as 'a' | 'b') : undefined,
          remainingBombSec: this.matchSim.bombTimer,
        },
        hostagePositions: this.mapDescriptor.hostageSpawns.map((h) => h.pos),
        rescueZoneCenter: this.mapDescriptor.rescueZones[0]?.center,
        acousticEvents: this.botAcousticQueue,
        recentDamageByVictim: this.recentDamageByVictim,
        botInventories: inventories,
      }
    );
    this.botAcousticQueue.length = 0;

    // 3. Apply authoritative bot commands with dual 128 Hz kinematic substeps
    const SUBSTEPS = 2; // 2 * (1/128) === 1/64 authoritative server tick
    for (const b of activeBots) {
      if (b.isDead) continue;
      const cmd = commands.get(b.id);
      if (!cmd) continue;

      // Weapon selection
      if (cmd.selectWeaponId && cmd.selectWeaponId !== b.inventory.activeWeaponId && WEAPONS[cmd.selectWeaponId]) {
        b.inventory.activeWeaponId = cmd.selectWeaponId;
        b.isReloading = false;
        b.isScoped = false;
      }

      const activeDef = WEAPONS[b.inventory.activeWeaponId] ?? WEAPONS['garam-47'];
      b.isScoped = cmd.scope && activeDef.category === 'sniper';

      // Trigger reload
      if (cmd.reload && !b.isReloading) {
        const ammo = b.inventory.ammoByWeapon[activeDef.id];
        if (ammo && ammo.clip < activeDef.magCapacity && ammo.reserve > 0) {
          b.isReloading = true;
          b.reloadCompleteAt = now + Math.round(activeDef.reloadTime * 1000);
          this.emitAcousticEvent('reload', b.id, b.team, b.controller.state);
        }
      }

      const botInput: PlayerInput = isFreezeTime
        ? {
            forward: false,
            backward: false,
            left: false,
            right: false,
            jump: false,
            crouch: cmd.crouch,
            walk: false,
            yaw: cmd.yaw,
            pitch: cmd.pitch,
          }
        : {
            forward: cmd.forward > 0.2,
            backward: cmd.forward < -0.2,
            left: cmd.right < -0.2,
            right: cmd.right > 0.2,
            jump: cmd.jump,
            crouch: cmd.crouch,
            walk: cmd.walk,
            yaw: cmd.yaw,
            pitch: cmd.pitch,
          };

      for (let s = 0; s < SUBSTEPS; s++) {
        b.controller.update(
          botInput,
          KINEMATICS.FIXED_DT,
          activeDef.movementSpeed,
          this.serverColliders,
          this.mapDescriptor.bounds,
          this.spatialGrid,
          this.mapDescriptor.ladders
        );
      }
      b.controller.state.yaw = cmd.yaw;
      b.controller.state.pitch = cmd.pitch;

      if (!isLive) continue;

      // Authoritative bomb plant / defuse by bots
      if (cmd.plantBomb && b.team === 'Syndicate' && b.isCarryingBomb && !this.matchSim.isBombPlanted) {
        const site = this.getBombSiteAt(b.controller.state.x, b.controller.state.z);
        if (site && (!this.activePlanterId || this.activePlanterId === b.id)) {
          if (!this.activePlanterId) {
            this.emitAcousticEvent('bomb_plant', b.id, b.team, b.controller.state);
          }
          this.activePlanterId = b.id;
          this.matchSim.plantProgress = Math.min(
            1.0,
            this.matchSim.plantProgress + this.TICK_DT / ECONOMY.plantTimeSec
          );
          if (this.matchSim.plantProgress >= 1.0) {
            this.matchSim.armBomb(site, {
              x: b.controller.state.x,
              y: b.controller.state.y,
              z: b.controller.state.z,
            });
            b.isCarryingBomb = false;
            this.activePlanterId = null;
          }
        }
      } else if (this.activePlanterId === b.id) {
        this.activePlanterId = null;
        this.matchSim.plantProgress = 0;
      }

      if (cmd.defuseBomb && b.team === 'Vanguard' && this.matchSim.isBombPlanted && this.matchSim.bombPos) {
        const dBomb = Math.hypot(
          b.controller.state.x - this.matchSim.bombPos.x,
          b.controller.state.z - this.matchSim.bombPos.z
        );
        if (dBomb <= 3.0 && (!this.activeDefuserId || this.activeDefuserId === b.id)) {
          if (!this.activeDefuserId) {
            this.emitAcousticEvent('bomb_defuse', b.id, b.team, b.controller.state);
          }
          this.activeDefuserId = b.id;
          const defRes = this.matchSim.stepDefuse(this.TICK_DT, b.hasDefuseKit);
          if (defRes.defused) {
            this.activeDefuserId = null;
            b.inventory.cash = Math.min(ECONOMY.maxCash, b.inventory.cash + ECONOMY.defuseBonus);
            const res = this.matchSim.endRound('Vanguard', 'Pulse Core Defused');
            this.applyRoundEnd(res);
            return;
          }
        }
      } else if (this.activeDefuserId === b.id) {
        this.activeDefuserId = null;
        this.matchSim.defuseProgress = 0;
      }

      // Authoritative bot grenade throw
      if (cmd.throwGrenade) {
        const gType: TacticalGrenadeType = cmd.throwGrenade.type;
        if ((b.inventory.utilities[gType] ?? 0) > 0) {
          b.inventory.utilities[gType]--;
          const utilityKey =
            gType === 'smoke'
              ? 'smoke-grenade'
              : gType === 'flash'
                ? 'flashbang'
                : gType === 'he'
                  ? 'he-grenade'
                  : 'molotov';
          const projId = generateSecureId('proj');
          this.activeProjectiles.push({
            id: projId,
            utilityType: utilityKey,
            ownerId: b.id,
            ownerName: b.name,
            ownerTeam: b.team,
            pos: { ...cmd.throwGrenade.origin },
            vel: { ...cmd.throwGrenade.velocity },
            fuseRemaining: gType === 'flash' ? 1.35 : gType === 'molotov' ? 1.8 : 1.5,
            detonateOnGround: gType === 'molotov',
          });
          const vel = cmd.throwGrenade.velocity;
          const velLen = Math.hypot(vel.x, vel.y, vel.z) || 1;
          this.broadcast({
            type: 'utility_event',
            id: projId,
            utilityType: utilityKey,
            origin: cmd.throwGrenade.origin,
            direction: { x: vel.x / velLen, y: vel.y / velLen, z: vel.z / velLen },
            velocity: vel,
          });
        }
      }

      // Authoritative bot gunfire
      if (cmd.fire) {
        this.executeServerBotShot(b, cmd.aimDir, now);
      }
    }
  }

  private tickAuthoritative(simNowMs?: number): void {
    this.tick++;
    this.simTimeSec += this.TICK_DT;
    const now = simNowMs ?? Date.now();
    const voteTick = this.voteSession.tick(this.TICK_DT);
    if (voteTick && !voteTick.active) {
      this.broadcastVoteState(voteTick);
      if (voteTick.result === 'passed') {
        this.applyPassedVote(voteTick.issue, voteTick.target);
      }
    }

    // Prune expired smoke volumes and sync dynamic voxel hole clocks
    if (this.activeSmokes.length > 0) {
      const nowSec = now / 1000;
      this.activeSmokes = this.activeSmokes.filter((sm) => sm.expiresAt > now);
      for (const sm of this.activeSmokes) {
        sm.clockSec = nowSec;
        sm.clearedDeltaSec = sm.clearedUntilSec > 0 ? sm.clearedUntilSec - nowSec : -1;
      }
    }

    // Step authoritative grenade trajectories, HE blasts, and Molotov fire zones
    this.updateProjectilesAndZones(now);

    // Step authoritative Tactical AI bots (sole multiplayer execution owner)
    this.updateServerBots(now);

    // 0. Drain queued inputs, handle reloads, ping challenges, and plant/defuse timers
    const secondBucket = Math.floor(now / 1000);
    const freezeMovement = this.matchSim.phase === 'FREEZE_TIME';

    this.sessions.forEach((s) => {
      if (s.currentSecondBucket !== secondBucket) {
        s.currentSecondBucket = secondBucket;
        s.framesProcessedThisSecond = 0;
      }

      // Periodic server-initiated RTT challenge every 2,000ms
      if (now - s.lastPingSentAt >= 2000) {
        this.issuePingChallenge(s, now);
      }

      // Finish pending reload
      if (s.isReloading && now >= s.reloadCompleteAt) {
        const weapon = WEAPONS[s.activeWeaponId];
        const ammo = weapon ? s.weaponAmmo.get(weapon.id) : undefined;
        if (weapon && ammo) {
          const needed = weapon.magCapacity - ammo.current;
          const transfer = Math.min(needed, ammo.reserve);
          ammo.current += transfer;
          ammo.reserve -= transfer;
          s.currentAmmo = ammo.current;
          s.reserveAmmo = ammo.reserve;
        }
        s.isReloading = false;
      }

      let drained = 0;
      while (s.inputQueue.length > 0 && drained < 4) {
        const frame = s.inputQueue.shift()!;
        // Always advance lastInputSeq even if rate-clamped so client reconciliation never stalls
        s.lastInputSeq = frame.seq;

        if (s.framesProcessedThisSecond >= 132) {
          drained++;
          continue;
        }

        if (s.ownedWeapons.has(frame.weaponId)) {
          if (s.activeWeaponId !== frame.weaponId) {
            s.activeWeaponId = frame.weaponId;
            s.isReloading = false;
            s.consecutiveShots = 0;
            s.deployCompleteAt = now + WEAPON_DEPLOY_MS;
            this.syncSessionActiveAmmo(s);
          }
        }

        const weapon = WEAPONS[s.activeWeaponId] || WEAPONS['garam-47'];
        const effectiveInput: PlayerInput = freezeMovement
          ? {
              forward: false,
              backward: false,
              left: false,
              right: false,
              jump: false,
              crouch: frame.input.crouch,
              walk: false,
              yaw: frame.input.yaw,
              pitch: frame.input.pitch,
            }
          : frame.input;

        const effectiveMoveSpeed =
          weapon.id === 'tactical-shield' && s.isShieldRaised
            ? KINEMATICS.SPEED_SHIELD_UP
            : weapon.movementSpeed;
        if (!freezeMovement && frame.subtickEvents && frame.subtickEvents.length > 0) {
          stepSubtickKinematics(
            s.controller,
            effectiveInput,
            frame.subtickEvents,
            KINEMATICS.FIXED_DT,
            effectiveMoveSpeed,
            this.serverColliders,
            this.mapDescriptor.bounds,
            this.spatialGrid,
            this.mapDescriptor.ladders
          );
        } else {
          s.controller.update(
            effectiveInput,
            KINEMATICS.FIXED_DT,
            effectiveMoveSpeed,
            this.serverColliders,
            this.mapDescriptor.bounds,
            this.spatialGrid,
            this.mapDescriptor.ladders
          );
        }

        s.framesProcessedThisSecond++;
        drained++;
      }

      // Plant / Defuse progress (strictly guarded by ownership mutexes)
      if (!s.isDead && this.matchSim.phase === 'ROUND_LIVE') {
        if (s.plantDefuseAction === 'plant' && this.activePlanterId === s.id && !this.matchSim.isBombPlanted) {
          const site = this.getBombSiteAt(s.controller.state.x, s.controller.state.z);
          if (site) {
            this.matchSim.plantProgress = Math.min(
              1.0,
              this.matchSim.plantProgress + this.TICK_DT / ECONOMY.plantTimeSec
            );
            if (this.matchSim.plantProgress >= 1.0) {
              this.matchSim.armBomb(site, {
                x: s.controller.state.x,
                y: s.controller.state.y,
                z: s.controller.state.z,
              });
              s.plantDefuseAction = 'none';
              this.activePlanterId = null;
            }
          } else {
            this.releasePlantDefuseLock(s);
          }
        } else if (
          s.plantDefuseAction === 'defuse' &&
          this.activeDefuserId === s.id &&
          this.matchSim.isBombPlanted &&
          this.matchSim.bombPos
        ) {
          const dist = Math.hypot(
            s.controller.state.x - this.matchSim.bombPos.x,
            s.controller.state.z - this.matchSim.bombPos.z
          );
          if (dist <= 3.0) {
            const def = this.matchSim.stepDefuse(this.TICK_DT, s.hasDefuseKit);
            if (def.defused) {
              s.plantDefuseAction = 'none';
              this.activeDefuserId = null;
              s.cash = Math.min(ECONOMY.maxCash, s.cash + ECONOMY.defuseBonus);
              const res = this.matchSim.endRound('Vanguard', 'Pulse Core Defused');
              this.applyRoundEnd(res);
            }
          } else {
            this.releasePlantDefuseLock(s);
          }
        }
      }
    });

    // 1. Update Unified MatchSimulation
    const prevPhase = this.matchSim.phase;
    const prevRound = this.matchSim.round;
    const roundResult = this.matchSim.update(this.TICK_DT);
    if (roundResult) {
      this.applyRoundEnd(roundResult);
    } else if (prevPhase === 'ROUND_END' && this.matchSim.phase === 'FREEZE_TIME' && this.matchSim.round > prevRound) {
      this.resetRound();
    }

    // 2. Snapshot target hitboxes (including crouched state & yaw) for lag compensation
    const snapshotTargets: SnapshotTarget[] = [];
    this.sessions.forEach((s) => {
      if (!s.isDead) {
        snapshotTargets.push({
          id: s.id,
          name: s.name,
          team: s.team,
          x: s.controller.state.x,
          y: s.controller.state.y,
          z: s.controller.state.z,
          armor: s.armor,
          hasHelmet: s.hasHelmet,
          isDead: s.isDead,
          isCrouched: s.controller.state.isCrouching,
          yaw: s.controller.state.yaw,
        });
      }
    });
    for (const b of this.bots) {
      if (b.active && !b.isDead) {
        snapshotTargets.push({
          id: b.id,
          name: b.name,
          team: b.team,
          x: b.controller.state.x,
          y: b.controller.state.y,
          z: b.controller.state.z,
          armor: b.armor,
          hasHelmet: b.hasHelmet,
          isDead: b.isDead,
          isCrouched: b.controller.state.isCrouching,
          yaw: b.controller.state.yaw,
        });
      }
    }

    this.lagComp.recordSnapshot(this.tick, now, snapshotTargets);

    // 3. Assemble authoritative 64-tick state snapshot
    const playerStates: NetOperatorState[] = [];
    this.sessions.forEach((s) => {
      playerStates.push({
        id: s.id,
        entitySlot: s.entitySlot,
        name: s.name,
        team: s.team,
        x: s.controller.state.x,
        y: s.controller.state.y,
        z: s.controller.state.z,
        vx: s.controller.state.vx,
        vy: s.controller.state.vy,
        vz: s.controller.state.vz,
        yaw: s.controller.state.yaw,
        pitch: s.controller.state.pitch,
        health: s.health,
        armor: s.armor,
        hasHelmet: s.hasHelmet,
        hasDefuseKit: s.hasDefuseKit,
        activeWeapon: s.activeWeaponId,
        currentAmmo: s.currentAmmo,
        reserveAmmo: s.reserveAmmo,
        isScoped: s.isScoped,
        isReloading: s.isReloading,
        isCrouching: s.controller.state.isCrouching,
        isDead: s.isDead,
        ping: s.ping,
        kills: s.kills,
        deaths: s.deaths,
      });
    });

    for (const b of this.bots) {
      if (!b.active) continue;
      const ammo = b.inventory.ammoByWeapon[b.inventory.activeWeaponId] ?? { clip: 0, reserve: 0 };
      playerStates.push({
        id: b.id,
        entitySlot: b.entitySlot,
        name: b.name,
        team: b.team,
        x: b.controller.state.x,
        y: b.controller.state.y,
        z: b.controller.state.z,
        vx: b.controller.state.vx,
        vy: b.controller.state.vy,
        vz: b.controller.state.vz,
        yaw: b.controller.state.yaw,
        pitch: b.controller.state.pitch,
        health: b.health,
        armor: b.armor,
        hasHelmet: b.hasHelmet,
        hasDefuseKit: b.hasDefuseKit,
        activeWeapon: b.inventory.activeWeaponId,
        currentAmmo: ammo.clip,
        reserveAmmo: ammo.reserve,
        isScoped: b.isScoped,
        isReloading: b.isReloading,
        isCrouching: b.controller.state.isCrouching,
        isDead: b.isDead,
        ping: 0,
        kills: b.kills,
        deaths: b.deaths,
      });
    }

    const currentBomb = this.bomb;

    // Broadcast snapshots with PVS Fog-of-War + Smoke Occlusion filtering + slow-consumer strike disconnect
    this.sessions.forEach((s) => {
      if (!s.ws || s.ws.readyState !== WebSocket.OPEN) return;
      if ((s.ws.bufferedAmount ?? 0) > SNAPSHOT_BACKPRESSURE_BYTES) {
        s.stalledTicks++;
        if (s.stalledTicks > MAX_STALLED_TICKS) {
          s.ws.close(1008, 'Backpressure timeout');
        }
        return;
      }
      s.stalledTicks = 0;

      const visiblePlayers = this.filterPlayersForSession(s, playerStates);

      if (s.useBinary) {
        const ab = BinaryCodec.encodeSnapshot({
          tick: this.tick,
          serverTimestamp: now,
          lastAckSeq: s.lastInputSeq,
          roundPhase: this.phase,
          roundTime: Math.ceil(this.phaseTimer),
          ctScore: this.ctScore,
          tScore: this.tScore,
          bomb: currentBomb,
          players: visiblePlayers,
        });
        s.ws.send(Buffer.from(ab));
      } else {
        const snapPacket: ServerPacket = {
          type: 'snapshot',
          tick: this.tick,
          serverTimestamp: now,
          lastAckSeq: s.lastInputSeq,
          players: visiblePlayers,
          bomb: currentBomb,
          roundPhase: this.phase,
          roundTime: Math.ceil(this.phaseTimer),
          ctScore: this.ctScore,
          tScore: this.tScore,
        };
        s.ws.send(JSON.stringify(snapPacket));
      }
    });
  }

  private applyRoundEnd(result: RoundEndResult): void {
    this.activePlanterId = null;
    this.activeDefuserId = null;

    this.sessions.forEach((s) => {
      if (result.enteredOvertime && result.overtimeCashGrant) {
        s.cash = result.overtimeCashGrant;
      } else {
        const payout = s.team === 'Vanguard' ? result.ctPayout : result.tPayout;
        s.cash = Math.min(ECONOMY.maxCash, s.cash + payout);
      }
      s.plantDefuseAction = 'none';
      this.sendEconomySync(s);
    });

    for (const b of this.bots) {
      if (result.enteredOvertime && result.overtimeCashGrant) {
        b.inventory.cash = result.overtimeCashGrant;
      } else {
        const payout = b.team === 'Vanguard' ? result.ctPayout : result.tPayout;
        b.inventory.cash = Math.min(ECONOMY.maxCash, b.inventory.cash + payout);
      }
    }

    this.broadcast({
      type: 'round_event',
      phase: result.isMatchComplete ? 'MATCH_OVER' : 'ROUND_END',
      round: this.matchSim.round,
      winner: result.winner,
      reason: result.reason,
      ctScore: result.ctScore,
      tScore: result.tScore,
    });
  }

  /**
   * PVS (Potentially Visible Set) Anti-Wallhack Filter with live smoke occlusion.
   */
  private filterPlayersForSession(session: HumanSession, allPlayers: NetOperatorState[]): NetOperatorState[] {
    const sPos = session.controller.state;
    const eyeA = {
      x: sPos.x,
      y: sPos.y + (sPos.isCrouching ? KINEMATICS.EYE_HEIGHT_CROUCH : KINEMATICS.EYE_HEIGHT_STAND),
      z: sPos.z,
    };
    const now = Date.now();

    return allPlayers.filter((p) => {
      if (p.id === session.id || p.team === session.team) return true;
      if (p.isDead) return true;

      // Audible footstep proximity radius (18m ONLY when enemy is moving above silent shift-walk speed 2.85 m/s)
      const dx = p.x - sPos.x;
      const dy = p.y - sPos.y;
      const dz = p.z - sPos.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      const enemyHorizSpeed = Math.hypot(p.vx, p.vz);
      if (distSq <= 12.25 || (distSq <= 324 && enemyHorizSpeed > 2.85)) {
        session.recentlyVisibleEnemies.set(p.id, now);
        return true;
      }

      // 350ms jiggle-peek hysteresis buffer
      const lastSeen = session.recentlyVisibleEnemies.get(p.id) || 0;
      if (now - lastSeen < 350) {
        return true;
      }

      // 4-point silhouette probe with live activeSmokes occlusion
      const cosYaw = Math.cos(p.yaw);
      const sinYaw = Math.sin(p.yaw);
      const headY = p.isCrouching ? 1.14 : 1.66;
      const shoulderY = p.isCrouching ? 0.85 : 1.35;
      const torsoY = p.isCrouching ? 0.60 : 1.10;

      const probePoints = [
        { x: p.x, y: p.y + headY, z: p.z },
        { x: p.x - 0.40 * cosYaw, y: p.y + shoulderY, z: p.z + 0.40 * sinYaw },
        { x: p.x + 0.40 * cosYaw, y: p.y + shoulderY, z: p.z - 0.40 * sinYaw },
        { x: p.x, y: p.y + torsoY, z: p.z },
      ];

      for (const pt of probePoints) {
        if (hasLineOfSight(eyeA, pt, this.mapDescriptor.blocks, this.activeSmokes, this.spatialGrid)) {
          session.recentlyVisibleEnemies.set(p.id, now);
          return true;
        }
      }

      return false;
    });
  }

  private resetRound(): void {
    this.activeSmokes = [];
    this.activeProjectiles = [];
    this.activeMolotovs = [];
    this.activePlanterId = null;
    this.activeDefuserId = null;
    this.droppedBombPos = null;
    this.initBreakablesForMap();

    const isHalftimeReset = this.matchSim.round === ECONOMY.halfTimeRound + 1;

    let vgHumanIdx = 0;
    let synHumanIdx = 0;
    const spawns = this.mapDescriptor.spawnPoints;

    this.sessions.forEach((s) => {
      if (isHalftimeReset) {
        // MR12 Halftime Side-Swap & Pistol Round Economy Reset
        s.team = s.team === 'Vanguard' ? 'Syndicate' : 'Vanguard';
        s.cash = ECONOMY.startingCash;
        s.armor = 0;
        s.hasHelmet = false;
        s.hasDefuseKit = false;
        s.hasNightVision = false;
        s.ownedWeapons = new Set(['desert-eagle', 'garam-karambit']);
        s.activeWeaponId = 'desert-eagle';
        s.ownedUtilities.clear();
      }

      if (this.matchSim.rules.freeArmorAndHelmet) {
        s.armor = 100;
        s.hasHelmet = true;
      }
      if (this.matchSim.rules.freeDefuseKit && s.team === 'Vanguard') {
        s.hasDefuseKit = true;
      }

      s.isDead = false;
      s.health = 100;
      s.isReloading = false;
      s.isShieldRaised = false;
      s.consecutiveShots = 0;
      s.plantDefuseAction = 'none';
      s.burnDamageAccum = 0;

      const isSyn = s.team === 'Syndicate';
      const spawn = isSyn ? spawns.OBSIDIAN_T : spawns.VANGUARD_CT;
      const laneIdx = isSyn ? synHumanIdx++ : vgHumanIdx++;
      s.controller.state.x = spawn.x + ((laneIdx % 5) - 2) * 2;
      s.controller.state.y = spawn.y;
      s.controller.state.z = spawn.z;
      s.controller.state.vx = 0;
      s.controller.state.vy = 0;
      s.controller.state.vz = 0;

      // Refill ammo for owned weapons
      s.ownedWeapons.forEach((wId) => {
        const def = WEAPONS[wId];
        if (def) {
          s.weaponAmmo.set(wId, { current: def.magCapacity, reserve: def.reserveAmmo });
        }
      });
      this.syncSessionActiveAmmo(s);
      if (isHalftimeReset) {
        this.sendEconomySync(s);
      }
    });

    if (isHalftimeReset) {
      this.rebalanceTeamBots();
      this.broadcastRoster();
    }

    const synBots = this.bots.filter((b) => b.team === 'Syndicate');
    const vgBots = this.bots.filter((b) => b.team === 'Vanguard');
    const vgRoles: Array<'anchor' | 'rotate' | 'sniper'> = ['anchor', 'rotate', 'anchor', 'sniper', 'rotate'];
    const synRoles: Array<'entry' | 'support' | 'lurk' | 'sniper'> = ['entry', 'support', 'entry', 'sniper', 'lurk'];

    if (isHalftimeReset) {
      for (const b of this.bots) {
        b.inventory = createInitialBotInventory(b.team, ECONOMY.startingCash);
      }
    }

    const synAvgCash =
      synBots.length > 0
        ? synBots.reduce((sum, b) => sum + b.inventory.cash, 0) / synBots.length
        : ECONOMY.startingCash;
    const vgAvgCash =
      vgBots.length > 0
        ? vgBots.reduce((sum, b) => sum + b.inventory.cash, 0) / vgBots.length
        : ECONOMY.startingCash;

    let synIdx = 0;
    let vgIdx = 0;
    for (const b of this.bots) {
      b.isDead = false;
      b.health = 100;
      b.burnDamageAccum = 0;
      b.waypointIndex = 0;
      b.isReloading = false;
      b.isScoped = false;
      b.consecutiveShots = 0;
      b.blindTimerSec = 0;
      const isVg = b.team === 'Vanguard';
      const idx = isVg ? vgIdx++ : synIdx++;

      purchaseBotLoadout({
        inventory: b.inventory,
        team: b.team,
        teamAverageCash: isVg ? vgAvgCash : synAvgCash,
        roundNumber: this.matchSim.round,
        lossStreak: isVg ? this.matchSim.ctLossStreak : this.matchSim.tLossStreak,
        rolePreference: isVg ? vgRoles[idx % vgRoles.length] : synRoles[idx % synRoles.length],
        utilityIntelligence: 68,
      });

      b.armor = b.inventory.armor;
      b.hasHelmet = b.inventory.hasHelmet;
      b.hasDefuseKit = b.inventory.hasDefuseKit;
      b.isCarryingBomb = !isVg && idx === 0;

      const spawn = b.team === 'Syndicate' ? spawns.OBSIDIAN_T : spawns.VANGUARD_CT;
      b.controller.state.x = spawn.x + ((idx % 5) - 2) * 2;
      b.controller.state.y = spawn.y;
      b.controller.state.z = spawn.z;
      b.controller.state.vx = 0;
      b.controller.state.vy = 0;
      b.controller.state.vz = 0;
      b.controller.state.yaw = isVg ? this.mapDescriptor.initialYaw.Vanguard : this.mapDescriptor.initialYaw.Syndicate;
      b.controller.state.pitch = 0;
    }

    this.recentDamageByVictim.clear();
    this.botAcousticQueue.length = 0;
    this.aiKernel?.resetForRound(
      this.matchSim.round,
      this.aiSeed + this.matchSim.round * 97,
      vgBots.map((b) => b.id),
      synBots.map((b) => b.id)
    );
  }

  private sendToSession(sessionId: string, packet: ServerPacket): void {
    const s = this.sessions.get(sessionId);
    if (s && s.ws && s.ws.readyState === WebSocket.OPEN && (s.ws.bufferedAmount ?? 0) <= MAX_BACKPRESSURE_BYTES) {
      s.ws.send(JSON.stringify(packet));
    }
  }

  private broadcastVoteState(st: import('@garam/shared').VoteSessionState): void {
    this.broadcast({
      type: 'vote_state',
      active: st.active,
      issue: st.issue,
      title: st.title,
      callerName: st.callerName,
      yesVotes: st.yesVotes,
      noVotes: st.noVotes,
      yesRequired: st.yesRequired,
      secondsLeft: Math.ceil(st.secondsLeft),
      ...(st.result ? { result: st.result } : {}),
    });
  }

  private applyPassedVote(issue: import('@garam/shared').VoteIssueKind, target?: string): void {
    if (issue === 'timeout') {
      this.matchSim.phaseTimer += 60;
      this.broadcast({
        type: 'radio_broadcast',
        senderName: 'SERVER',
        team: 'Vanguard',
        text: 'Tactical Timeout (+60s freeze/round buffer) passed.',
        callout: 'Server',
      });
    } else if (issue === 'changelevel' && target && isValidMapId(target)) {
      this.setMap(target);
      this.resetRound();
    } else if (issue === 'kick' && target) {
      for (const s of this.sessions.values()) {
        if (s.name.toLowerCase() === target.toLowerCase()) {
          try {
            s.ws.close(1000, 'Vote kicked');
          } catch {
            // ignore
          }
          break;
        }
      }
    } else if (issue === 'scramble') {
      let toggle = 0;
      this.sessions.forEach((s) => {
        s.team = toggle++ % 2 === 0 ? 'Vanguard' : 'Syndicate';
      });
      this.resetRound();
    }
  }

  public getGsiPayload(): ValveGsiPayload {
    const players: import('@garam/shared').GsiPlayerSnapshot[] = [];
    let slot = 1;
    this.sessions.forEach((s) => {
      players.push({
        id: s.id,
        name: s.name,
        team: s.team,
        observerSlot: slot++ % 10,
        health: s.health,
        armor: s.armor,
        hasHelmet: s.hasHelmet,
        hasDefuseKit: s.hasDefuseKit,
        cash: s.cash,
        roundKills: 0,
        roundHeadshots: 0,
        kills: s.kills,
        assists: 0,
        deaths: s.deaths,
        mvps: 0,
        score: s.kills * 2,
        activeWeaponId: s.activeWeaponId,
        weapons: [
          {
            name: s.activeWeaponId,
            type: 'Rifle',
            state: 'active',
            ammoClip: s.currentAmmo,
            ammoReserve: s.reserveAmmo,
          },
        ],
        equipValue: WEAPONS[s.activeWeaponId]?.price ?? 0,
      });
    });
    for (const b of this.bots) {
      if (!b.active) continue;
      const wpId = b.inventory.primaryWeaponId ?? b.inventory.secondaryWeaponId ?? 'garam-karambit';
      players.push({
        id: b.id,
        name: b.name,
        team: b.team,
        observerSlot: slot++ % 10,
        health: b.health,
        armor: b.armor,
        hasHelmet: b.hasHelmet,
        hasDefuseKit: b.hasDefuseKit,
        cash: b.inventory.cash,
        roundKills: 0,
        roundHeadshots: 0,
        kills: b.kills,
        assists: 0,
        deaths: b.deaths,
        mvps: 0,
        score: b.kills * 2,
        activeWeaponId: wpId,
        weapons: [{ name: wpId, type: 'Rifle', state: 'active' }],
        equipValue: WEAPONS[wpId]?.price ?? 0,
      });
    }
    return buildValveGsiPayload({
      mapId: this.mapId,
      roundNumber: this.matchSim.round,
      matchPhase: this.matchSim.phase,
      ctScore: this.matchSim.ctScore,
      tScore: this.matchSim.tScore,
      ctLossStreak: this.matchSim.ctLossStreak,
      tLossStreak: this.matchSim.tLossStreak,
      ctTimeoutsRemaining: this.matchZy.tacticalTimeoutsRemaining.Vanguard,
      tTimeoutsRemaining: this.matchZy.tacticalTimeoutsRemaining.Syndicate,
      localPlayerId: players[0]?.id ?? 'observer',
      players,
    });
  }

  public executeRconCommand(rawCommand: string): { ok: boolean; output: string } {
    const trimmed = rawCommand.trim();
    if (!trimmed) return { ok: false, output: 'Empty RCON command.' };
    const [headRaw, ...args] = trimmed.split(/\s+/);
    const cmd = headRaw.toLowerCase();

    switch (cmd) {
      case 'status':
        return {
          ok: true,
          output: `map=${this.mapId} round=${this.matchSim.round} score=${this.matchSim.ctScore}-${this.matchSim.tScore} stage=${this.matchZy.stage} humans=${this.sessions.size}`,
        };
      case 'say': {
        const msg = args.join(' ').slice(0, 120);
        this.broadcast({
          type: 'radio_broadcast',
          senderName: 'ADMIN',
          team: 'Vanguard',
          text: msg,
          callout: 'RCON',
        });
        return { ok: true, output: `Broadcast: ${msg}` };
      }
      case 'mp_pause_match': {
        this.matchZy.handleChatCommand('rcon', 'Vanguard', '.tech');
        return { ok: true, output: 'Match paused (PAUSED_TECH).' };
      }
      case 'mp_unpause_match': {
        this.matchZy.stage = 'LIVE';
        return { ok: true, output: 'Match resumed (LIVE).' };
      }
      case 'mp_restartgame': {
        this.resetRound();
        return { ok: true, output: 'Round restarted via RCON.' };
      }
      case 'changelevel': {
        const targetMap = args[0];
        if (!targetMap || !isValidMapId(targetMap)) {
          return { ok: false, output: `Invalid mapId: ${targetMap ?? ''}` };
        }
        this.setMap(targetMap);
        this.resetRound();
        return { ok: true, output: `Changed map to ${targetMap}.` };
      }
      case 'matchzy_forceready': {
        this.matchZy.teamReady.Vanguard = true;
        this.matchZy.teamReady.Syndicate = true;
        this.matchZy.stage = 'KNIFE_ROUND';
        this.resetRound();
        return { ok: true, output: 'Force-started MatchZy Knife Round.' };
      }
      case 'matchzy_restore': {
        const r = parseInt(args[0] ?? '0', 10);
        const snap = this.matchZy.getRoundBackup(r);
        if (!snap) return { ok: false, output: `No backup snapshot for round ${r}.` };
        this.matchSim.ctScore = snap.ctScore;
        this.matchSim.tScore = snap.tScore;
        this.matchSim.ctLossStreak = snap.ctLossStreak;
        this.matchSim.tLossStreak = snap.tLossStreak;
        this.resetRound();
        return { ok: true, output: `Restored backup round ${r} (${snap.ctScore}-${snap.tScore}).` };
      }
      default:
        return { ok: false, output: `Unsupported RCON command: ${cmd}` };
    }
  }

  private broadcast(packet: ServerPacket): void {
    const json = JSON.stringify(packet);
    this.sessions.forEach((s) => {
      if (s.ws && s.ws.readyState === WebSocket.OPEN && (s.ws.bufferedAmount ?? 0) <= MAX_BACKPRESSURE_BYTES) {
        s.ws.send(json);
      }
    });
  }
}
