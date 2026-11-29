import type { Vec3 } from '../physics/RaycastEngine.js';

export type StrategyLane = 'longA' | 'shortA' | 'tunnelsB' | 'midB';
export type StrategySite = 'a' | 'b';
export type StrategyRole = 'entry' | 'support' | 'lurk' | 'anchor' | 'rotate';

export interface StrategyWaypoint {
  position: Vec3;
  radius: number;
  timeout: number;
}

export interface BotStrategyRoutes {
  directRotations?: boolean;
  lanes: Record<StrategyLane, readonly StrategyWaypoint[]>;
  sites: Record<StrategySite, Vec3>;
  anchors: Record<StrategySite, readonly Vec3[]>;
  retakeAnchors?: Record<StrategySite, readonly Vec3[]>;
  ctRotate?: readonly StrategyWaypoint[];
}

export interface StrategyOrder {
  goal: Vec3;
  role: StrategyRole;
  site: StrategySite;
  plan: string;
  lane: StrategyLane;
  stage: number;
  urgent: boolean;
  utility: 'smoke' | 'flash' | null;
  utilityTarget?: Vec3;
  watch?: Vec3;
}

export interface StrategyUpdateInput {
  dt: number;
  remainingSec: number;
  allies: readonly { index: number; position: Vec3; alive: boolean }[];
  reports: readonly { position: Vec3; ageSec: number }[];
  bomb: {
    planted: boolean;
    position: Vec3 | null;
    carrierIndex: number | 'player' | -1;
    site?: StrategySite;
  };
}

export const T_PLANS = [
  'FAST_A_LONG',
  'A_SPLIT_EXEC',
  'FAST_B_RUSH',
  'MID_TO_B_SPLIT',
  'DEFAULT_MAP_CONTROL',
  'FAKE_AND_ROTATE',
] as const;
export const CT_PLANS = ['2A_1MID_2B', '3A_1MID_1B', '2A_2MID_1B', 'RETAKE_PASSIVE'] as const;

export type SyndicatePlaybook = (typeof T_PLANS)[number];
export type VanguardPlaybook = (typeof CT_PLANS)[number];

const dist3 = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

interface Assignment {
  ordinal: number;
  siteOrdinal: number;
  role: StrategyRole;
  lane: StrategyLane;
  site: StrategySite;
  stage: number;
  age: number;
}

/**
 * Pure deterministic squad tactical planner (ported from 3kh0/cs2go BotRoundStrategy).
 * Coordinates lane executes, lurks, resistance/clock/contact rotations, and bomb carrier support
 * strictly from public team observations and contact reports (zero omniscient enemy wallhacks).
 */
export class BotRoundStrategy {
  public readonly plan: string;
  public site: StrategySite;
  public elapsed = 0;
  public rotations = 0;
  public rotationReason: 'resistance' | 'default' | 'clock' | 'contact' | 'plant' | 'carrier' | null = null;

  private carrierFollowed = false;
  private resistance = 0;
  private contactTime = 0;
  private contactSite: StrategySite | null = null;
  private lastRotation = -Infinity;
  private readonly assignments = new Map<number, Assignment>();
  private readonly orders = new Map<number, StrategyOrder>();
  private readonly team: 'Syndicate' | 'Vanguard';
  private readonly routes: BotStrategyRoutes;

  constructor(params: {
    team: 'Syndicate' | 'Vanguard';
    round: number;
    seed: number;
    members: readonly number[];
    routes: BotStrategyRoutes;
  }) {
    this.team = params.team;
    this.routes = params.routes;
    const roundHash = ( (params.seed | 0) ^ Math.imul(params.round | 0, 2654435761) ) >>> 0;
    const offset = (Math.imul(roundHash, 1664525) + 1013904223) >>> 0;
    const choices = params.team === 'Syndicate' ? T_PLANS : CT_PLANS;
    // Guarantee full cycle coverage across 6 consecutive rounds while varying by seed
    const seedBase = (Math.imul(params.seed | 0, 2246822519) >>> 0) % choices.length;
    this.plan =
      choices[(((params.round - 1 + seedBase) % choices.length) + choices.length) % choices.length] ??
      choices[offset % choices.length];
    this.site =
      this.plan === 'FAST_B_RUSH' ||
      this.plan === 'MID_TO_B_SPLIT' ||
      this.plan === '2A_1MID_2B'
        ? 'b'
        : 'a';

    [...params.members]
      .sort((a, b) => a - b)
      .forEach((index, ordinal) => {
        const site: StrategySite =
          params.team === 'Syndicate'
            ? this.plan === 'DEFAULT_MAP_CONTROL'
              ? ordinal % 2 === 0
                ? 'a'
                : 'b'
              : this.site
            : this.plan === '3A_1MID_1B'
              ? ordinal % 4 === 3
                ? 'b'
                : 'a'
              : this.plan === '2A_2MID_1B'
                ? ordinal % 3 === 2
                  ? 'b'
                  : 'a'
                : ordinal % 2 === 0
                  ? 'a'
                  : 'b';

        const lane: StrategyLane =
          params.team === 'Vanguard'
            ? site === 'a'
              ? ordinal % 2 === 0
                ? 'longA'
                : 'shortA'
              : ordinal % 2 === 0
                ? 'midB'
                : 'tunnelsB'
            : this.plan === 'FAST_B_RUSH'
              ? ordinal === 4
                ? 'midB'
                : 'tunnelsB'
              : this.plan === 'MID_TO_B_SPLIT'
                ? ordinal % 2 === 0
                  ? 'midB'
                  : 'tunnelsB'
                : this.plan === 'A_SPLIT_EXEC'
                  ? ordinal % 2 === 0
                    ? 'longA'
                    : 'shortA'
                  : this.plan === 'DEFAULT_MAP_CONTROL'
                    ? (['longA', 'shortA', 'midB', 'tunnelsB'] as const)[ordinal % 4]
                    : this.plan === 'FAKE_AND_ROTATE'
                      ? ordinal < 2
                        ? 'longA'
                        : 'midB'
                      : ordinal === 4
                        ? 'shortA'
                        : 'longA';

        const role: StrategyRole =
          params.team === 'Vanguard'
            ? ordinal % 3 === 1 || this.plan === 'RETAKE_PASSIVE'
              ? 'rotate'
              : 'anchor'
            : ordinal % 5 === 4
              ? 'lurk'
              : ordinal % 2 === 0
                ? 'entry'
                : 'support';

        const alternate: StrategyLane =
          site === 'b'
            ? lane === 'midB'
              ? 'tunnelsB'
              : 'midB'
            : lane === 'longA'
              ? 'shortA'
              : 'longA';

        this.assignments.set(index, {
          ordinal: this.assignments.size,
          siteOrdinal: 0,
          role,
          lane: role === 'lurk' && this.plan !== 'DEFAULT_MAP_CONTROL' ? alternate : lane,
          site,
          stage: 0,
          age: 0,
        });
      });
  }

  public order(index: number): StrategyOrder | null {
    return this.orders.get(index) ?? null;
  }

  private rotate(
    site: StrategySite,
    reason: NonNullable<BotRoundStrategy['rotationReason']>
  ): void {
    this.site = site;
    this.rotations++;
    this.rotationReason = reason;
    this.resistance = 0;
    for (const assignment of this.assignments.values()) {
      assignment.site = site;
      assignment.lane =
        site === 'a'
          ? assignment.role === 'lurk'
            ? 'longA'
            : 'shortA'
          : assignment.role === 'lurk'
            ? 'tunnelsB'
            : 'midB';
      assignment.stage = this.routes.directRotations
        ? this.routes.lanes[assignment.lane].length
        : 0;
      assignment.age = 0;
    }
  }

  public update(state: StrategyUpdateInput): void {
    const dt = Math.max(0, state.dt);
    this.elapsed += dt;
    const counts = { a: 0, b: 0 };
    const unique: Vec3[] = [];
    for (const report of state.reports) {
      if (
        report.ageSec < 0 ||
        report.ageSec > 3 ||
        unique.some((p) => dist3(p, report.position) < 2)
      ) {
        continue;
      }
      unique.push(report.position);
      const a = dist3(report.position, this.routes.sites.a);
      const b = dist3(report.position, this.routes.sites.b);
      if (Math.min(a, b) < 24) counts[a < b ? 'a' : 'b']++;
    }

    const contactSite = counts.a || counts.b ? (counts.a >= counts.b ? 'a' : 'b') : null;
    this.contactTime =
      contactSite !== null && contactSite === this.contactSite ? this.contactTime + dt : 0;
    this.contactSite = contactSite;

    if (state.bomb.planted && state.bomb.position) {
      const site =
        state.bomb.site ??
        (dist3(state.bomb.position, this.routes.sites.a) <
        dist3(state.bomb.position, this.routes.sites.b)
          ? 'a'
          : 'b');
      if (this.rotationReason !== 'plant' || this.site !== site) {
        this.rotate(site, 'plant');
      }
    } else if (this.team === 'Syndicate') {
      if (
        !this.carrierFollowed &&
        state.bomb.carrierIndex === 'player' &&
        state.bomb.position &&
        this.elapsed >= 10
      ) {
        const other: StrategySite = this.site === 'a' ? 'b' : 'a';
        const curDist = dist3(state.bomb.position, this.routes.sites[this.site]);
        const otherDist = dist3(state.bomb.position, this.routes.sites[other]);
        if (otherDist <= 18 && otherDist + 12 <= curDist) {
          this.rotate(other, 'carrier');
          this.carrierFollowed = true;
        }
      }
      this.resistance =
        counts[this.site] >= 2 ? this.resistance + dt : Math.max(0, this.resistance - dt);
      if (this.rotations === 0 && state.bomb.carrierIndex !== -1) {
        if (this.resistance >= 8 && this.elapsed >= 12 && state.remainingSec > 35) {
          this.rotate(this.site === 'a' ? 'b' : 'a', 'resistance');
        } else if (
          (this.plan === 'FAKE_AND_ROTATE' || this.plan === 'DEFAULT_MAP_CONTROL') &&
          this.elapsed >= 20 &&
          state.remainingSec > 35
        ) {
          this.rotate(this.site === 'a' ? 'b' : 'a', 'default');
        } else if (state.remainingSec <= 30 && this.elapsed > 10) {
          const alive = state.allies.filter((a) => a.alive);
          const aSum = alive.reduce((s, a) => s + dist3(a.position, this.routes.sites.a), 0);
          const bSum = alive.reduce((s, a) => s + dist3(a.position, this.routes.sites.b), 0);
          if (alive.length && (aSum < bSum ? 'a' : 'b') !== this.site) {
            this.rotate(aSum < bSum ? 'a' : 'b', 'clock');
          }
        }
      }
    } else if (
      contactSite &&
      this.contactTime >= 2 &&
      this.elapsed >= 4 &&
      this.elapsed - this.lastRotation >= 8 &&
      (this.rotationReason !== 'contact' || this.site !== contactSite)
    ) {
      this.site = contactSite;
      this.lastRotation = this.elapsed;
      this.rotationReason = 'contact';
      for (const assignment of this.assignments.values()) {
        if (assignment.role === 'rotate') assignment.site = contactSite;
      }
    }

    this.orders.clear();
    let aOrd = 0;
    let bOrd = 0;
    for (const a of this.assignments.values()) {
      a.siteOrdinal = a.site === 'a' ? aOrd++ : bOrd++;
    }

    let retriever: number | undefined;
    if (
      this.team === 'Syndicate' &&
      !state.bomb.planted &&
      state.bomb.carrierIndex === -1 &&
      state.bomb.position
    ) {
      let bestDist = Infinity;
      for (const ally of state.allies) {
        if (!ally.alive || !this.assignments.has(ally.index)) continue;
        const r = dist3(ally.position, state.bomb.position);
        if (retriever === undefined || r < bestDist) {
          retriever = ally.index;
          bestDist = r;
        }
      }
    }

    for (const ally of state.allies) {
      const assignment = this.assignments.get(ally.index);
      if (!assignment || !ally.alive) continue;
      const { ordinal, siteOrdinal } = assignment;
      const anchors = this.routes.anchors[assignment.site];
      const anchor =
        anchors[siteOrdinal % Math.max(1, anchors.length)] ?? this.routes.sites[assignment.site];
      const watchLane: StrategyLane =
        assignment.site === 'a'
          ? siteOrdinal % 2 === 0
            ? 'longA'
            : 'shortA'
          : siteOrdinal % 2 === 0
            ? 'tunnelsB'
            : 'midB';
      const approach = this.routes.lanes[watchLane].at(-1)?.position;

      let goal: Vec3;
      let urgent = false;
      let utility: 'smoke' | 'flash' | null = null;
      let utilityTarget: Vec3 | undefined;
      let watch: Vec3 | undefined;

      if (state.bomb.planted && state.bomb.position) {
        goal = anchor;
        watch = approach;
        urgent = this.team === 'Vanguard';
        const rotateWp = this.team === 'Vanguard' ? this.routes.ctRotate?.[assignment.stage] : undefined;
        if (rotateWp && dist3(ally.position, state.bomb.position) > 18) {
          assignment.age += dt;
          if (
            dist3(ally.position, rotateWp.position) <= Math.max(1.5, rotateWp.radius) ||
            assignment.age >= rotateWp.timeout
          ) {
            assignment.stage++;
            assignment.age = 0;
          }
          goal = this.routes.ctRotate?.[assignment.stage]?.position ?? anchor;
          if (this.routes.ctRotate?.[assignment.stage]) watch = undefined;
        }
      } else if (ally.index === retriever && state.bomb.position) {
        goal = state.bomb.position;
        urgent = true;
      } else if (this.team === 'Vanguard') {
        const holds = this.routes.retakeAnchors?.[assignment.site] ?? anchors;
        goal =
          this.plan === 'RETAKE_PASSIVE' && this.rotationReason === null
            ? (holds[siteOrdinal % Math.max(1, holds.length)] ?? anchor)
            : anchor;
        urgent = assignment.role === 'rotate' && this.rotationReason === 'contact';
        watch = approach;
      } else {
        const stages = this.routes.lanes[assignment.lane];
        assignment.age += dt;
        const wp = stages[assignment.stage];
        if (
          wp &&
          (dist3(ally.position, wp.position) <= Math.max(1.5, wp.radius) ||
            assignment.age >= Math.max(1, wp.timeout))
        ) {
          assignment.stage++;
          assignment.age = 0;
        }
        if (state.remainingSec <= 20 && this.elapsed > 10) {
          assignment.stage = stages.length;
        }
        const finalGoal =
          ally.index === state.bomb.carrierIndex ? this.routes.sites[this.site] : anchor;
        goal = stages[assignment.stage]?.position ?? finalGoal;
        if (assignment.stage >= stages.length) watch = approach;
        urgent =
          assignment.role !== 'lurk' ||
          state.remainingSec <= 30 ||
          ally.index === state.bomb.carrierIndex;
        if (assignment.role === 'support') {
          const range = dist3(ally.position, this.routes.sites[this.site]);
          if (
            range >= 6 &&
            range <= 23 &&
            assignment.stage >= stages.length - 1 &&
            assignment.stage < stages.length
          ) {
            utility = ordinal % 4 === 1 ? 'smoke' : 'flash';
            utilityTarget = this.routes.sites[this.site];
          }
        }
      }

      this.orders.set(ally.index, {
        goal,
        role: assignment.role,
        site: assignment.site,
        plan: this.plan,
        lane: assignment.lane,
        stage: assignment.stage,
        urgent,
        utility,
        ...(utilityTarget ? { utilityTarget } : {}),
        ...(watch ? { watch } : {}),
      });
    }
  }
}
