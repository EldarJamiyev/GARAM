import type { MapBlockCollider, Vec3 } from '../maps/DeCitadelData.js';
import type { NavEdge, NavNode, NavTraversalType, PathResult } from '../maps/TacticalNavGraph.js';
import { findNearestNavNode, findPathAStarDetailed } from '../maps/TacticalNavGraph.js';
import type { SmokeOccluder } from '../physics/RaycastEngine.js';
import { hasLineOfSight } from '../physics/RaycastEngine.js';
import type { SpatialGrid } from '../physics/SpatialGrid.js';
import { KINEMATICS } from '../constants/kinematics.js';

export type TeamSide = 'Vanguard' | 'Syndicate';

export interface DangerSample {
  value: number;
  updatedAtSec: number;
}

export type DangerEventKind =
  | 'teammate_death'
  | 'teammate_damage'
  | 'enemy_sighting'
  | 'hostile_gunfire'
  | 'grenade_impact'
  | 'contested_choke';

const DANGER_EVENT_WEIGHTS: Record<DangerEventKind, number> = {
  teammate_death: 8.5,
  teammate_damage: 3.8,
  enemy_sighting: 4.2,
  hostile_gunfire: 3.4,
  grenade_impact: 5.0,
  contested_choke: 2.6,
};

/**
 * Per-team tactical danger memory over a navigation graph with exponential time decay:
 * D(t) = D_0 * exp(-lambda * (t - t_0))
 * Influences route selection smoothly without permanently sealing useful lanes.
 */
export class TeamDangerMap {
  private readonly samples = new Map<string, DangerSample>();
  public readonly decayLambda: number;
  public readonly maxNodeDanger: number;

  constructor(decayLambda = 0.055, maxNodeDanger = 18.0) {
    this.decayLambda = decayLambda;
    this.maxNodeDanger = maxNodeDanger;
  }

  public clear(): void {
    this.samples.clear();
  }

  public recordNodeDanger(nodeId: string, amount: number, simTimeSec: number): void {
    if (amount <= 0) return;
    const current = this.getNodeDanger(nodeId, simTimeSec);
    const next = Math.min(this.maxNodeDanger, current + amount);
    this.samples.set(nodeId, { value: next, updatedAtSec: simTimeSec });
  }

  public recordEvent(
    kind: DangerEventKind,
    position: Vec3,
    simTimeSec: number,
    navGraph: Record<string, NavNode>,
    blocks?: MapBlockCollider[],
    scale = 1.0
  ): string | null {
    const nearest = findNearestNavNode(position, undefined, blocks, navGraph);
    if (!nearest) return null;
    const baseWeight = DANGER_EVENT_WEIGHTS[kind] * Math.max(0.1, scale);
    this.recordNodeDanger(nearest.id, baseWeight, simTimeSec);
    // Spill reduced danger to immediate 1-hop neighbors so choke danger feels contiguous
    for (const nbrId of nearest.neighbors) {
      this.recordNodeDanger(nbrId, baseWeight * 0.32, simTimeSec);
    }
    return nearest.id;
  }

  public getNodeDanger(nodeId: string, simTimeSec: number): number {
    const sample = this.samples.get(nodeId);
    if (!sample) return 0;
    const dt = Math.max(0, simTimeSec - sample.updatedAtSec);
    const decayed = sample.value * Math.exp(-this.decayLambda * dt);
    if (decayed < 0.05) {
      this.samples.delete(nodeId);
      return 0;
    }
    return decayed;
  }

  public exportWeights(simTimeSec: number): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [id] of this.samples) {
      const val = this.getNodeDanger(id, simTimeSec);
      if (val > 0.05) out[id] = val;
    }
    return out;
  }
}

export interface ActiveFireHazard {
  id: string;
  center: Vec3;
  radius: number;
  expiresAtSec: number;
}

export interface TacticalPathQuery {
  start: Vec3;
  goal: Vec3;
  navGraph: Record<string, NavNode>;
  simTimeSec: number;
  blocks?: MapBlockCollider[];
  spatialGrid?: SpatialGrid;
  dangerMap?: TeamDangerMap;
  activeFires?: readonly ActiveFireHazard[];
  activeSmokes?: readonly SmokeOccluder[];
  teammatePositions?: readonly Vec3[];
  blockedNodeIds?: ReadonlySet<string>;
  blockedEdges?: ReadonlyMap<string, number>;
  /** Higher risk tolerance reduces danger penalty; critical objective urgency allows emergency fire crossing */
  riskTolerance?: number;
  objectiveUrgent?: boolean;
  baseSpeedMps?: number;
  smoothPath?: boolean;
}

export function inferTraversalType(from: NavNode, to: NavNode): NavTraversalType {
  const override = from.traversalMetadata?.[to.id]?.traversalType;
  if (override) return override;
  const dy = to.pos.y - from.pos.y;
  if (dy > 1.85) return 'LADDER';
  if (dy > 0.55) return 'JUMP';
  if (dy < -1.1) return 'DROP_DOWN';
  return 'WALK';
}

export function buildNavEdgeMetadata(from: NavNode, to: NavNode): NavEdge {
  const override = from.traversalMetadata?.[to.id];
  const dx = to.pos.x - from.pos.x;
  const dy = to.pos.y - from.pos.y;
  const dz = to.pos.z - from.pos.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const traversalType = inferTraversalType(from, to);

  const movementMultiplier =
    override?.movementMultiplier ??
    (traversalType === 'LADDER'
      ? 0.58
      : traversalType === 'CROUCH'
        ? 0.48
        : traversalType === 'JUMP'
          ? 0.82
          : 1.0);

  const exposureWeight =
    override?.exposureWeight ??
    ((to.coverType === 'NONE' ? 0.65 : to.coverType === 'LOW' ? 0.25 : 0.05) +
      (to.isChoke ? 0.35 : 0));

  return {
    sourceNode: from.id,
    targetNode: to.id,
    traversalType,
    traversalDistance: override?.traversalDistance ?? dist,
    movementMultiplier,
    corridorWidth: override?.corridorWidth ?? (to.isChoke ? 2.1 : 3.4),
    traversalConstraints: override?.traversalConstraints ?? {
      requiresCrouch: traversalType === 'CROUCH',
      requiresJump: traversalType === 'JUMP',
      elevationDelta: dy,
    },
    portalLeft: override?.portalLeft,
    portalRight: override?.portalRight,
    dangerWeight: override?.dangerWeight ?? 0,
    congestionWeight: override?.congestionWeight ?? 0,
    exposureWeight,
  };
}

function pointToSegmentDistSq2D(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  if (abLenSq < 1e-6) {
    const dx = px - ax;
    const dz = pz - az;
    return dx * dx + dz * dz;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / abLenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
}

/**
 * Computes a collision- and threat-aware tactical route using calibrated edge costs:
 * C(A, B) = T(A, B) + D(A, B) + E(A, B) + H(A, B) + G(A, B)
 * All terms are calibrated in equivalent traversal seconds so the Euclidean / maxSpeed heuristic stays admissible.
 */
export function findTacticalPath(query: TacticalPathQuery): PathResult {
  const {
    start,
    goal,
    navGraph,
    simTimeSec,
    blocks,
    spatialGrid,
    dangerMap,
    activeFires = [],
    activeSmokes = [],
    teammatePositions = [],
    blockedNodeIds,
    blockedEdges,
    riskTolerance = 50,
    objectiveUrgent = false,
    baseSpeedMps = KINEMATICS.SPEED_RIFLE,
    smoothPath = true,
  } = query;

  const riskScale = Math.max(0.35, 1.35 - (riskTolerance / 100) * 0.85);
  const maxSpeed = Math.max(baseSpeedMps, KINEMATICS.SPEED_KNIFE);

  const result = findPathAStarDetailed(start, goal, navGraph, {
    blocks,
    spatialGrid,
    blockedNodeIds,
    maxSpeedMps: maxSpeed,
    edgeCostEvaluator: (from, to, edge) => {
      const effSpeed = Math.max(1.2, baseSpeedMps * edge.movementMultiplier);
      const traversalTime = edge.traversalDistance / effSpeed;

      // D(A, B): Per-team decaying danger (in equivalent seconds)
      let dangerPenalty = dangerMap ? dangerMap.getNodeDanger(to.id, simTimeSec) * 0.45 * riskScale : 0;

      // Local stuck-edge avoidance penalty (8s decay window from Stage-3 stuck recovery)
      if (blockedEdges) {
        const edgeKey = `${from.id}->${to.id}`;
        const exp = blockedEdges.get(edgeKey);
        if (exp !== undefined && exp > simTimeSec) {
          dangerPenalty += 45.0;
        }
      }

      // E(A, B): Sightline exposure — smoke clouds REDUCE exposure on open/choke segments rather than blocking movement
      let smokeCoverFactor = 1.0;
      for (let i = 0; i < activeSmokes.length; i++) {
        const sm = activeSmokes[i];
        const dSq = pointToSegmentDistSq2D(sm.center.x, sm.center.z, from.pos.x, from.pos.z, to.pos.x, to.pos.z);
        if (dSq <= sm.radius * sm.radius) {
          smokeCoverFactor = 0.42;
          break;
        }
      }
      const exposurePenalty = edge.exposureWeight * smokeCoverFactor * (objectiveUrgent ? 0.25 : 0.65);

      // H(A, B): Active physical Molotov fire hazard
      let hazardPenalty = 0;
      let blocked = false;
      for (let i = 0; i < activeFires.length; i++) {
        const fire = activeFires[i];
        if (fire.expiresAtSec <= simTimeSec) continue;
        const avgY = (from.pos.y + to.pos.y) * 0.5;
        if (Math.abs(avgY - fire.center.y) > 2.0) continue;
        const dSq = pointToSegmentDistSq2D(fire.center.x, fire.center.z, from.pos.x, from.pos.z, to.pos.x, to.pos.z);
        const effRad = fire.radius + 0.55;
        if (dSq <= effRad * effRad) {
          if (objectiveUrgent) {
            // Emergency crossing allowed only when objective urgency demands it
            hazardPenalty += 6.5;
          } else {
            hazardPenalty += 28.0;
            // If fire sits squarely on the target node, strongly reject unless no alternative
            const toDistSq =
              (to.pos.x - fire.center.x) * (to.pos.x - fire.center.x) +
              (to.pos.z - fire.center.z) * (to.pos.z - fire.center.z);
            if (toDistSq <= fire.radius * fire.radius * 0.64) {
              blocked = true;
            }
          }
        }
      }

      // G(A, B): Congestion / teammate bunching penalty on narrow corridors
      let congestionPenalty = 0;
      for (let i = 0; i < teammatePositions.length; i++) {
        const mate = teammatePositions[i];
        const dSq = (mate.x - to.pos.x) ** 2 + (mate.z - to.pos.z) ** 2;
        if (dSq < 6.76) {
          congestionPenalty += to.isChoke ? 0.95 : 0.45;
        }
      }

      return {
        traversalTime,
        dangerPenalty,
        exposurePenalty,
        hazardPenalty,
        congestionPenalty,
        blocked,
      };
    },
  });

  if (!result.reachable || !smoothPath || !blocks || blocks.length === 0 || result.path.length <= 2) {
    return result;
  }

  return {
    ...result,
    path: simplifyPathWithGeometry(result.path, blocks, spatialGrid),
  };
}

/**
 * Collision-validated path simplification: removes redundant colinear or open-room waypoints
 * ONLY when direct horizontal clearance (center + ±playerRadius offsets) and floor elevation continuity hold.
 */
export function simplifyPathWithGeometry(
  path: readonly Vec3[],
  blocks: MapBlockCollider[],
  spatialGrid?: SpatialGrid,
  clearanceRadius = 0.42
): Vec3[] {
  if (path.length <= 2) return path.map((p) => ({ ...p }));

  const canDirectTraverse = (a: Vec3, b: Vec3): boolean => {
    // Preserve elevation transitions (stairs/ramps/ladders)
    if (Math.abs(a.y - b.y) > 0.35) return false;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const horizLen = Math.hypot(dx, dz);
    if (horizLen < 0.05) return true;
    if (horizLen > 24.0) return false;

    const perpX = (-dz / horizLen) * clearanceRadius;
    const perpZ = (dx / horizLen) * clearanceRadius;
    const checkHeights = [0.55, 1.35];

    for (const h of checkHeights) {
      for (const side of [-1, 0, 1]) {
        const pA: Vec3 = { x: a.x + perpX * side, y: a.y + h, z: a.z + perpZ * side };
        const pB: Vec3 = { x: b.x + perpX * side, y: b.y + h, z: b.z + perpZ * side };
        if (!hasLineOfSight(pA, pB, blocks, [], spatialGrid)) {
          return false;
        }
      }
    }
    return true;
  };

  const out: Vec3[] = [{ ...path[0] }];
  let anchorIdx = 0;

  while (anchorIdx < path.length - 1) {
    let furthest = anchorIdx + 1;
    // Try farthest reachable waypoint ahead without cutting corners into geometry
    for (let probe = path.length - 1; probe > anchorIdx + 1; probe--) {
      if (canDirectTraverse(path[anchorIdx], path[probe])) {
        furthest = probe;
        break;
      }
    }
    out.push({ ...path[furthest] });
    anchorIdx = furthest;
  }

  return out;
}

/**
 * Hard per-tick horizontal displacement clamp invariant:
 * Forbids any mid-round position snap/teleport exceeding maxSpeed * dt + tolerance (0.08m).
 */
export function clampHorizontalDisplacement(
  prevPos: Vec3,
  nextPos: Vec3,
  maxSpeed: number,
  dt: number,
  tolerance = 0.08
): Vec3 {
  const dx = nextPos.x - prevPos.x;
  const dz = nextPos.z - prevPos.z;
  const horizDist = Math.hypot(dx, dz);
  const maxAllowed = Math.max(0.001, maxSpeed * Math.max(0, dt) + tolerance);
  if (horizDist <= maxAllowed) {
    return nextPos;
  }
  const scale = maxAllowed / (horizDist || 1);
  return {
    x: prevPos.x + dx * scale,
    y: nextPos.y,
    z: prevPos.z + dz * scale,
  };
}

export interface LookAheadSteerResult {
  dirX: number;
  dirZ: number;
  targetPoint: Vec3;
  nextWaypointIndex: number;
  reachedGoal: boolean;
  needsJump: boolean;
  needsCrouch: boolean;
  turnSlowdown: number;
}

/**
 * Velocity-aware look-ahead steering controller that smoothly tracks a waypoint path
 * rather than stopping rigidly at every waypoint center.
 */
export function computeLookAheadSteer(
  pos: Vec3,
  velX: number,
  velZ: number,
  path: readonly Vec3[],
  waypointIndex: number,
  arrivalRadius = 1.15,
  lookAheadDist = 2.1
): LookAheadSteerResult {
  if (path.length === 0) {
    return {
      dirX: 0,
      dirZ: 0,
      targetPoint: { ...pos },
      nextWaypointIndex: 0,
      reachedGoal: true,
      needsJump: false,
      needsCrouch: false,
      turnSlowdown: 1,
    };
  }

  let idx = Math.max(0, Math.min(waypointIndex, path.length - 1));
  while (idx < path.length - 1) {
    const wp = path[idx];
    const d = Math.hypot(wp.x - pos.x, wp.z - pos.z);
    if (d <= arrivalRadius && Math.abs(wp.y - pos.y) <= 1.2) {
      idx++;
    } else {
      break;
    }
  }

  const finalWp = path[path.length - 1];
  const distToFinal = Math.hypot(finalWp.x - pos.x, finalWp.z - pos.z);
  if (idx === path.length - 1 && distToFinal <= arrivalRadius * 0.9 && Math.abs(finalWp.y - pos.y) <= 1.2) {
    return {
      dirX: 0,
      dirZ: 0,
      targetPoint: { ...finalWp },
      nextWaypointIndex: idx,
      reachedGoal: true,
      needsJump: false,
      needsCrouch: false,
      turnSlowdown: 1,
    };
  }

  const currWp = path[idx];
  let targetPoint: Vec3 = { ...currWp };
  const distToCurr = Math.hypot(currWp.x - pos.x, currWp.z - pos.z);

  // Blend slightly toward next waypoint when entering look-ahead radius on same floor
  if (idx < path.length - 1 && distToCurr < lookAheadDist) {
    const nextWp = path[idx + 1];
    if (Math.abs(nextWp.y - currWp.y) <= 0.35) {
      const blend = Math.max(0, Math.min(0.65, 1 - distToCurr / lookAheadDist));
      targetPoint = {
        x: currWp.x + (nextWp.x - currWp.x) * blend,
        y: currWp.y,
        z: currWp.z + (nextWp.z - currWp.z) * blend,
      };
    }
  }

  const dx = targetPoint.x - pos.x;
  const dz = targetPoint.z - pos.z;
  const len = Math.hypot(dx, dz) || 1;
  const dirX = dx / len;
  const dirZ = dz / len;

  // Velocity-aware cornering slowdown for crisp 90-degree turns
  let turnSlowdown = 1.0;
  const speed = Math.hypot(velX, velZ);
  if (speed > 1.2) {
    const align = (velX * dirX + velZ * dirZ) / speed;
    if (align < 0.5) {
      turnSlowdown = Math.max(0.62, 0.72 + align * 0.25);
    }
  }

  const elevDelta = currWp.y - pos.y;
  const needsJump = elevDelta > 0.52 && elevDelta < 1.35 && distToCurr < 2.2;
  const needsCrouch = false;

  return {
    dirX,
    dirZ,
    targetPoint,
    nextWaypointIndex: idx,
    reachedGoal: false,
    needsJump,
    needsCrouch,
    turnSlowdown,
  };
}

export interface StuckMonitorState {
  anchorPos: Vec3;
  accumSec: number;
  recoveryTimerSec: number;
  recoveryDirX: number;
  recoveryDirZ: number;
  recoveryCount: number;
  recoveryStage: 0 | 1 | 2 | 3;
  needsJump: boolean;
  needsCrouch: boolean;
  shouldReplan: boolean;
  blockedEdges: Map<string, number>;
}

export function createStuckMonitor(initialPos: Vec3): StuckMonitorState {
  return {
    anchorPos: { ...initialPos },
    accumSec: 0,
    recoveryTimerSec: 0,
    recoveryDirX: 0,
    recoveryDirZ: 0,
    recoveryCount: 0,
    recoveryStage: 0,
    needsJump: false,
    needsCrouch: false,
    shouldReplan: false,
    blockedEdges: new Map<string, number>(),
  };
}

const PROBE_ANGLES_RAD = [
  (35 * Math.PI) / 180,
  (-35 * Math.PI) / 180,
  (70 * Math.PI) / 180,
  (-70 * Math.PI) / 180,
  (110 * Math.PI) / 180,
  (-110 * Math.PI) / 180,
] as const;

/**
 * 3-Stage Organic Stuck Recovery Monitor (Zero Position Teleports):
 * - Stage 1 (0.45s stalled): Wall-slide tangent + 6 local clearance probes (±35°, ±70°, ±110°).
 * - Stage 2 (1.10s stalled): Jump/crouch clearance over low curbs/ledges + reciprocal right-hand teammate pass.
 * - Stage 3 (1.80s stalled): Marks current nav edge blocked in local decaying blockedEdges map for 8s and triggers immediate A* replan.
 */
export function updateStuckMonitor(
  monitor: StuckMonitorState,
  pos: Vec3,
  desiredDirX: number,
  desiredDirZ: number,
  intendsToMove: boolean,
  dt: number,
  paritySeed: number,
  options?: {
    blocks?: MapBlockCollider[];
    spatialGrid?: SpatialGrid;
    activeFromNodeId?: string;
    activeToNodeId?: string;
    simTimeSec?: number;
  }
): boolean {
  monitor.shouldReplan = false;
  monitor.needsJump = false;
  monitor.needsCrouch = false;

  if (!intendsToMove) {
    monitor.accumSec = 0;
    monitor.recoveryStage = 0;
    monitor.anchorPos.x = pos.x;
    monitor.anchorPos.y = pos.y;
    monitor.anchorPos.z = pos.z;
    return false;
  }

  if (monitor.recoveryTimerSec > 0) {
    monitor.recoveryTimerSec = Math.max(0, monitor.recoveryTimerSec - dt);
    if (monitor.recoveryStage >= 2) {
      monitor.needsJump = monitor.recoveryCount % 2 === 1;
      monitor.needsCrouch = monitor.recoveryCount % 2 === 0;
    }
    return true;
  }

  monitor.accumSec += dt;
  const moved = Math.hypot(pos.x - monitor.anchorPos.x, pos.z - monitor.anchorPos.z);

  if (moved >= 0.42) {
    monitor.anchorPos.x = pos.x;
    monitor.anchorPos.y = pos.y;
    monitor.anchorPos.z = pos.z;
    monitor.accumSec = 0;
    monitor.recoveryCount = 0;
    monitor.recoveryStage = 0;
    return false;
  }

  if (monitor.accumSec >= 0.45) {
    monitor.accumSec = 0;
    monitor.recoveryCount++;
    const stage: 1 | 2 | 3 = monitor.recoveryCount === 1 ? 1 : monitor.recoveryCount === 2 ? 2 : 3;
    monitor.recoveryStage = stage;

    // Pick best clearance direction from 6 local probe angles (±35°, ±70°, ±110°)
    const baseAngle = Math.atan2(desiredDirZ, desiredDirX);
    let chosenDirX = 0;
    let chosenDirZ = 0;
    let foundClearProbe = false;

    const blocks = options?.blocks;
    const spatialGrid = options?.spatialGrid;
    const flip = (paritySeed + monitor.recoveryCount) % 2 === 0 ? 1 : -1;

    for (let i = 0; i < PROBE_ANGLES_RAD.length; i++) {
      const ang = baseAngle + PROBE_ANGLES_RAD[i] * flip;
      const px = Math.cos(ang);
      const pz = Math.sin(ang);
      if (blocks && blocks.length > 0) {
        const probeOrigin: Vec3 = { x: pos.x, y: pos.y + 0.9, z: pos.z };
        const probeTarget: Vec3 = { x: pos.x + px * 1.35, y: pos.y + 0.9, z: pos.z + pz * 1.35 };
        if (hasLineOfSight(probeOrigin, probeTarget, blocks, [], spatialGrid)) {
          chosenDirX = px;
          chosenDirZ = pz;
          foundClearProbe = true;
          break;
        }
      } else {
        chosenDirX = px;
        chosenDirZ = pz;
        foundClearProbe = true;
        break;
      }
    }

    if (!foundClearProbe) {
      const perpX = -desiredDirZ * flip;
      const perpZ = desiredDirX * flip;
      const rx = perpX * 0.85 - desiredDirX * 0.35;
      const rz = perpZ * 0.85 - desiredDirZ * 0.35;
      const rLen = Math.hypot(rx, rz) || 1;
      chosenDirX = rx / rLen;
      chosenDirZ = rz / rLen;
    }

    monitor.recoveryDirX = chosenDirX;
    monitor.recoveryDirZ = chosenDirZ;
    monitor.recoveryTimerSec = stage === 1 ? 0.34 : 0.44;

    if (stage >= 2) {
      monitor.needsJump = monitor.recoveryCount % 2 === 1;
      monitor.needsCrouch = monitor.recoveryCount % 2 === 0;
    }

    if (stage >= 3) {
      monitor.shouldReplan = true;
      if (options?.activeFromNodeId && options?.activeToNodeId) {
        const nowSec = options.simTimeSec ?? 0;
        monitor.blockedEdges.set(`${options.activeFromNodeId}->${options.activeToNodeId}`, nowSec + 8.0);
      }
    }
    return true;
  }

  return false;
}

