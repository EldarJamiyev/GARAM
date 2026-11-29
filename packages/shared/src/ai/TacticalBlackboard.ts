import type { MapBlockCollider, Vec3 } from '../maps/DeCitadelData.js';
import type { NavNode } from '../maps/TacticalNavGraph.js';
import {
  BotRoundStrategy,
  type BotStrategyRoutes,
  type StrategyLane,
  type StrategyOrder,
  type StrategyRole,
  type StrategySite,
} from '../simulation/BotRoundStrategy.js';
import { TeamDangerMap, type DangerEventKind, type TeamSide } from './NavigationEngine.js';

export type TacticalRoundPhase =
  | 'FREEZE'
  | 'EARLY_CONTROL'
  | 'MID_ROUND'
  | 'EXECUTE'
  | 'POST_PLANT'
  | 'RETAKE';

export interface TeamEnemyReport {
  enemyId: string;
  position: Vec3;
  timestampSec: number;
  confidence: number;
  source: 'visual' | 'acoustic' | 'teammate_death';
  reportedById: string;
}

export interface UtilityAssignment {
  botId: string;
  grenadeType: 'smoke' | 'flash' | 'he' | 'molotov';
  targetPos: Vec3;
  assignedAtSec: number;
  completed: boolean;
}

export type C4BombLifecycleState =
  | 'CARRIED'
  | 'DROPPED'
  | 'PLANTING'
  | 'PLANTED'
  | 'DEFUSING'
  | 'DEFUSED'
  | 'EXPLODED';

export interface BlackboardBombState {
  state?: C4BombLifecycleState;
  planted: boolean;
  position: Vec3 | null;
  droppedPosition?: Vec3 | null;
  carrierId: string | null;
  carrierIndex: number | 'player' | -1;
  site?: StrategySite;
  remainingBombSec?: number;
  isBeingDefused?: boolean;
  defuserId?: string | null;
  plantProgressSec?: number;
  defuseProgressSec?: number;
  droppedBombSpottedByCt?: boolean;
}

/**
 * Shared per-team tactical blackboard integrating BotRoundStrategy directly.
 * Coordinates squad roles, lane assignments, enemy sightings, decaying TeamDangerMap,
 * utility assignments, target deconfliction, anti-stacking slot reservation, and rotation hysteresis.
 */
export class TacticalBlackboard {
  public readonly teamId: TeamSide;
  public roundId: number;
  public strategy: BotRoundStrategy;
  public targetSite: StrategySite;
  public currentPhase: TacticalRoundPhase = 'FREEZE';
  public bombState: BlackboardBombState = {
    state: 'CARRIED',
    planted: false,
    position: null,
    droppedPosition: null,
    carrierId: null,
    carrierIndex: -1,
    isBeingDefused: false,
    defuserId: null,
    droppedBombSpottedByCt: false,
  };
  public readonly assignedRoles = new Map<string, StrategyRole>();
  public readonly assignedLanes = new Map<string, StrategyLane>();
  public readonly knownEnemyReports = new Map<string, TeamEnemyReport>();
  public readonly dangerMap = new TeamDangerMap();
  public readonly teammatePositions = new Map<string, Vec3>();
  public readonly utilityAssignments = new Map<string, UtilityAssignment>();
  public readonly claimedTargets = new Map<string, string>(); // botId -> targetId
  public readonly reservedSlots = new Map<string, { nodeId: string; pos: Vec3 }>(); // botId -> slot
  public rotationCooldownUntilSec = 0;

  private readonly memberIndexById = new Map<string, number>();
  private readonly routes: BotStrategyRoutes;
  private confirmedSiteContactCount: Record<StrategySite, number> = { a: 0, b: 0 };

  constructor(params: {
    teamId: TeamSide;
    roundId: number;
    seed: number;
    memberIds: readonly string[];
    routes: BotStrategyRoutes;
  }) {
    this.teamId = params.teamId;
    this.roundId = params.roundId;
    this.routes = params.routes;
    const indices: number[] = [];
    params.memberIds.forEach((id, idx) => {
      this.memberIndexById.set(id, idx);
      indices.push(idx);
    });
    this.strategy = new BotRoundStrategy({
      team: params.teamId,
      round: params.roundId,
      seed: params.seed,
      members: indices,
      routes: params.routes,
    });
    this.targetSite = this.strategy.site;
  }

  public resetForRound(roundId: number, seed: number, memberIds: readonly string[]): void {
    this.roundId = roundId;
    this.memberIndexById.clear();
    const indices: number[] = [];
    memberIds.forEach((id, idx) => {
      this.memberIndexById.set(id, idx);
      indices.push(idx);
    });
    this.strategy = new BotRoundStrategy({
      team: this.teamId,
      round: roundId,
      seed,
      members: indices,
      routes: this.routes,
    });
    this.targetSite = this.strategy.site;
    this.currentPhase = 'FREEZE';
    this.knownEnemyReports.clear();
    this.dangerMap.clear();
    this.teammatePositions.clear();
    this.utilityAssignments.clear();
    this.claimedTargets.clear();
    this.reservedSlots.clear();
    this.assignedRoles.clear();
    this.assignedLanes.clear();
    this.rotationCooldownUntilSec = 0;
    this.confirmedSiteContactCount = { a: 0, b: 0 };
  }

  /**
   * Strict Anti-Stacking Slot Reservation:
   * Ensures two friendly bots NEVER reserve the same NavNode or hold positions closer than
   * minSeparation (2.6m standard, >= 1.8m during immediate site breach).
   */
  public reserveTacticalSlot(
    botId: string,
    desiredPos: Vec3,
    navGraph: Record<string, NavNode>,
    minSeparation = 2.6,
    isBreachStack = false
  ): Vec3 {
    const effSep = isBreachStack ? Math.max(1.8, minSeparation) : Math.max(2.6, minSeparation);
    const nodes = Object.values(navGraph);
    if (nodes.length === 0) {
      this.reservedSlots.set(botId, { nodeId: 'raw', pos: { ...desiredPos } });
      return { ...desiredPos };
    }

    // Find nearest NavNode to desiredPos
    let primaryNode = nodes[0];
    let bestPrimaryDist = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const d = Math.hypot(n.pos.x - desiredPos.x, n.pos.z - desiredPos.z) + Math.abs(n.pos.y - desiredPos.y) * 1.5;
      if (d < bestPrimaryDist) {
        bestPrimaryDist = d;
        primaryNode = n;
      }
    }

    const isSlotConflict = (candidateNodeId: string, candidatePos: Vec3): boolean => {
      for (const [otherId, slot] of this.reservedSlots) {
        if (otherId === botId) continue;
        if (slot.nodeId === candidateNodeId) return true;
        const d = Math.hypot(slot.pos.x - candidatePos.x, slot.pos.z - candidatePos.z);
        if (d < effSep) return true;
      }
      return false;
    };

    if (!isSlotConflict(primaryNode.id, primaryNode.pos)) {
      this.reservedSlots.set(botId, { nodeId: primaryNode.id, pos: { ...primaryNode.pos } });
      return { ...primaryNode.pos };
    }

    // Search 1-hop, 2-hop, and nearby graph nodes sorted by proximity to desiredPos & cover quality
    const candidateIds = new Set<string>(primaryNode.neighbors);
    for (const n1 of primaryNode.neighbors) {
      const node1 = navGraph[n1];
      if (node1) {
        for (const n2 of node1.neighbors) candidateIds.add(n2);
      }
    }
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (Math.hypot(n.pos.x - desiredPos.x, n.pos.z - desiredPos.z) <= 18.0) {
        candidateIds.add(n.id);
      }
    }

    const sortedCandidates = [...candidateIds]
      .map((id) => navGraph[id])
      .filter((n): n is NavNode => Boolean(n))
      .sort((a, b) => {
        const da = Math.hypot(a.pos.x - desiredPos.x, a.pos.z - desiredPos.z) - (a.coverType === 'HIGH' ? 0.6 : 0);
        const db = Math.hypot(b.pos.x - desiredPos.x, b.pos.z - desiredPos.z) - (b.coverType === 'HIGH' ? 0.6 : 0);
        return da - db;
      });

    for (const cand of sortedCandidates) {
      if (!isSlotConflict(cand.id, cand.pos)) {
        this.reservedSlots.set(botId, { nodeId: cand.id, pos: { ...cand.pos } });
        return { ...cand.pos };
      }
    }

    // Fallback: pick any unreserved graph node that satisfies effSep
    for (let i = 0; i < nodes.length; i++) {
      const cand = nodes[i];
      if (!isSlotConflict(cand.id, cand.pos)) {
        this.reservedSlots.set(botId, { nodeId: cand.id, pos: { ...cand.pos } });
        return { ...cand.pos };
      }
    }

    // Last-resort deterministic angular offset along neighbor corridor so separation >= effSep always holds
    const ord = this.memberIndexById.get(botId) ?? 1;
    const nbr = navGraph[primaryNode.neighbors[ord % Math.max(1, primaryNode.neighbors.length)]];
    const dirX = nbr ? nbr.pos.x - primaryNode.pos.x : Math.cos(ord * 1.256);
    const dirZ = nbr ? nbr.pos.z - primaryNode.pos.z : Math.sin(ord * 1.256);
    const len = Math.hypot(dirX, dirZ) || 1;
    const offsetPos: Vec3 = {
      x: primaryNode.pos.x + (dirX / len) * (effSep * (1 + (ord % 3) * 0.45)),
      y: primaryNode.pos.y,
      z: primaryNode.pos.z + (dirZ / len) * (effSep * (1 + (ord % 3) * 0.45)),
    };
    this.reservedSlots.set(botId, { nodeId: `${primaryNode.id}#${botId}`, pos: offsetPos });
    return offsetPos;
  }

  public releaseTacticalSlot(botId: string): void {
    this.reservedSlots.delete(botId);
  }

  public reportEnemy(
    report: TeamEnemyReport,
    navGraph: Record<string, NavNode>,
    blocks?: MapBlockCollider[]
  ): void {
    const existing = this.knownEnemyReports.get(report.enemyId);
    // Do not downgrade a fresh visual sighting with an uncertain acoustic ping
    if (
      existing &&
      existing.source === 'visual' &&
      report.source === 'acoustic' &&
      report.timestampSec - existing.timestampSec < 1.8
    ) {
      return;
    }
    this.knownEnemyReports.set(report.enemyId, {
      ...report,
      position: { ...report.position },
    });

    const dangerKind: DangerEventKind =
      report.source === 'teammate_death'
        ? 'teammate_death'
        : report.source === 'visual'
          ? 'enemy_sighting'
          : 'hostile_gunfire';
    this.dangerMap.recordEvent(
      dangerKind,
      report.position,
      report.timestampSec,
      navGraph,
      blocks,
      Math.max(0.4, report.confidence)
    );
  }

  public reportDanger(
    kind: DangerEventKind,
    position: Vec3,
    simTimeSec: number,
    navGraph: Record<string, NavNode>,
    blocks?: MapBlockCollider[],
    scale = 1.0
  ): void {
    this.dangerMap.recordEvent(kind, position, simTimeSec, navGraph, blocks, scale);
  }

  public claimTarget(botId: string, targetId: string | null): void {
    if (!targetId) {
      this.claimedTargets.delete(botId);
    } else {
      this.claimedTargets.set(botId, targetId);
    }
  }

  public getTeammateClaimCount(targetId: string, excludeBotId: string): number {
    let count = 0;
    for (const [botId, claimed] of this.claimedTargets) {
      if (botId !== excludeBotId && claimed === targetId) count++;
    }
    return count;
  }

  public update(params: {
    dt: number;
    simTimeSec: number;
    remainingSec: number;
    isFreezeTime: boolean;
    allies: readonly { id: string; position: Vec3; alive: boolean }[];
    bomb: BlackboardBombState;
  }): void {
    this.bombState = {
      ...params.bomb,
      position: params.bomb.position ? { ...params.bomb.position } : null,
      droppedPosition: params.bomb.droppedPosition ? { ...params.bomb.droppedPosition } : null,
    };

    this.teammatePositions.clear();
    const strategyAllies: Array<{ index: number; position: Vec3; alive: boolean }> = [];
    for (const ally of params.allies) {
      if (ally.alive) {
        this.teammatePositions.set(ally.id, { ...ally.position });
      } else {
        this.reservedSlots.delete(ally.id);
      }
      const idx = this.memberIndexById.get(ally.id);
      if (idx !== undefined) {
        strategyAllies.push({ index: idx, position: ally.position, alive: ally.alive });
      }
    }

    // Prune stale enemy reports (> 12s) and filter high-confidence reports for strategy rotation
    // Rotation hysteresis: single low-confidence acoustic footstep does NOT trigger full CT site collapse!
    const strategyReports: Array<{ position: Vec3; ageSec: number }> = [];
    const siteEvidence: Record<StrategySite, number> = { a: 0, b: 0 };

    for (const [enemyId, rep] of this.knownEnemyReports) {
      const age = Math.max(0, params.simTimeSec - rep.timestampSec);
      if (age > 12.0) {
        this.knownEnemyReports.delete(enemyId);
        continue;
      }
      const distA = Math.hypot(
        rep.position.x - this.routes.sites.a.x,
        rep.position.z - this.routes.sites.a.z
      );
      const distB = Math.hypot(
        rep.position.x - this.routes.sites.b.x,
        rep.position.z - this.routes.sites.b.z
      );
      const nearestSite: StrategySite = distA <= distB ? 'a' : 'b';
      if (age <= 4.0) {
        const evidenceWeight = rep.source === 'visual' || rep.source === 'teammate_death' ? 1.0 : 0.45;
        siteEvidence[nearestSite] += evidenceWeight;
      }
      // Only pass confirmed sightings/deaths or corroborated multi-cue evidence into BotRoundStrategy
      if (
        age <= 3.0 &&
        (rep.source === 'visual' || rep.source === 'teammate_death' || siteEvidence[nearestSite] >= 1.2)
      ) {
        strategyReports.push({ position: rep.position, ageSec: age });
      }
    }

    this.confirmedSiteContactCount = siteEvidence;

    // Respect rotation cooldown for non-bomb-plant contact rotations
    const passReports =
      params.bomb.planted || params.simTimeSec >= this.rotationCooldownUntilSec
        ? strategyReports
        : [];

    const prevSite = this.strategy.site;
    const prevReason = this.strategy.rotationReason;

    this.strategy.update({
      dt: params.dt,
      remainingSec: params.remainingSec,
      allies: strategyAllies,
      reports: passReports,
      bomb: {
        planted: params.bomb.planted,
        position: params.bomb.position ?? params.bomb.droppedPosition ?? null,
        carrierIndex: params.bomb.carrierIndex,
        site: params.bomb.site,
      },
    });

    if (this.strategy.site !== prevSite || this.strategy.rotationReason !== prevReason) {
      this.targetSite = this.strategy.site;
      if (this.strategy.rotationReason === 'contact') {
        this.rotationCooldownUntilSec = params.simTimeSec + 8.5;
      }
    }

    // Update phase classification
    if (params.isFreezeTime) {
      this.currentPhase = 'FREEZE';
    } else if (params.bomb.planted) {
      this.currentPhase = this.teamId === 'Vanguard' ? 'RETAKE' : 'POST_PLANT';
    } else if (this.strategy.elapsed < 12) {
      this.currentPhase = 'EARLY_CONTROL';
    } else if (params.remainingSec <= 40 || this.strategy.rotationReason !== null) {
      this.currentPhase = 'EXECUTE';
    } else {
      this.currentPhase = 'MID_ROUND';
    }

    // Mirror roles, lanes, and utility assignments
    for (const [id, idx] of this.memberIndexById) {
      const ord = this.strategy.order(idx);
      if (!ord) continue;
      this.assignedRoles.set(id, ord.role);
      this.assignedLanes.set(id, ord.lane);
      if (ord.utility && ord.utilityTarget && !this.utilityAssignments.has(id)) {
        this.utilityAssignments.set(id, {
          botId: id,
          grenadeType: ord.utility,
          targetPos: { ...ord.utilityTarget },
          assignedAtSec: params.simTimeSec,
          completed: false,
        });
      }
    }
  }

  public getOrder(botId: string): StrategyOrder | null {
    const idx = this.memberIndexById.get(botId);
    if (idx === undefined) return null;
    return this.strategy.order(idx);
  }

  public getConfirmedSiteEvidence(site: StrategySite): number {
    return this.confirmedSiteContactCount[site];
  }

  public getTeammatePositionsExcluding(botId: string): Vec3[] {
    const out: Vec3[] = [];
    for (const [id, pos] of this.teammatePositions) {
      if (id !== botId) out.push(pos);
    }
    return out;
  }
}

