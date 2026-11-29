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

export interface BlackboardBombState {
  planted: boolean;
  position: Vec3 | null;
  carrierId: string | null;
  carrierIndex: number | 'player' | -1;
  site?: StrategySite;
  remainingBombSec?: number;
}

/**
 * Shared per-team tactical blackboard integrating BotRoundStrategy directly.
 * Coordinates squad roles, lane assignments, enemy sightings, decaying TeamDangerMap,
 * utility assignments, target deconfliction, and rotation hysteresis (never rotating
 * an entire CT squad off a single isolated footstep).
 */
export class TacticalBlackboard {
  public readonly teamId: TeamSide;
  public roundId: number;
  public strategy: BotRoundStrategy;
  public targetSite: StrategySite;
  public currentPhase: TacticalRoundPhase = 'FREEZE';
  public bombState: BlackboardBombState = {
    planted: false,
    position: null,
    carrierId: null,
    carrierIndex: -1,
  };
  public readonly assignedRoles = new Map<string, StrategyRole>();
  public readonly assignedLanes = new Map<string, StrategyLane>();
  public readonly knownEnemyReports = new Map<string, TeamEnemyReport>();
  public readonly dangerMap = new TeamDangerMap();
  public readonly teammatePositions = new Map<string, Vec3>();
  public readonly utilityAssignments = new Map<string, UtilityAssignment>();
  public readonly claimedTargets = new Map<string, string>(); // botId -> targetId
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
    this.assignedRoles.clear();
    this.assignedLanes.clear();
    this.rotationCooldownUntilSec = 0;
    this.confirmedSiteContactCount = { a: 0, b: 0 };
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
    };

    this.teammatePositions.clear();
    const strategyAllies: Array<{ index: number; position: Vec3; alive: boolean }> = [];
    for (const ally of params.allies) {
      if (ally.alive) {
        this.teammatePositions.set(ally.id, { ...ally.position });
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
        position: params.bomb.position,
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
