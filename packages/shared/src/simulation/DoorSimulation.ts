import type { Vec3 } from '../physics/RaycastEngine.js';

export type DoorSoundKind = 'startOpen' | 'startClose' | 'move' | 'fullOpen' | 'fullClose';

export interface DoorDefinition {
  id: string;
  pivot: Vec3;
  axis?: Vec3;
  distanceDeg: number;
  speedDegPerSec: number;
  returnDelaySec: number;
  startAngleDeg?: number;
  openDirection?: -1 | 0 | 1;
  group?: string;
  locked?: boolean;
  useEnabled?: boolean;
  touchOpen?: boolean;
  maxHealth?: number;
  destroyOnZero?: boolean;
  halfWidthMeters?: number;
}

export interface DoorRuntimeState {
  id: string;
  angleDeg: number;
  targetAngleDeg: number;
  open: boolean;
  locked: boolean;
  health: number;
  destroyed: boolean;
  closeTimerSec: number;
  moving: boolean;
}

export interface DoorActorBounds {
  x: number;
  y: number;
  z: number;
  radius?: number;
}

export interface DoorStepEvent {
  id: string;
  kind: DoorSoundKind;
}

export const DOOR_USE_DISTANCE_M = 80 * 0.0254; // 2.032m CS2 E-use reach

export function createDoorRuntimeState(def: DoorDefinition): DoorRuntimeState {
  const start = def.startAngleDeg ?? 0;
  return {
    id: def.id,
    angleDeg: start,
    targetAngleDeg: start,
    open: Math.abs(start) > 1,
    locked: !!def.locked,
    health: def.maxHealth ?? 250,
    destroyed: false,
    closeTimerSec: 0,
    moving: false,
  };
}

function isActorBlockingDoor(def: DoorDefinition, actors: readonly DoorActorBounds[]): boolean {
  const reach = (def.halfWidthMeters ?? 1.15) + 0.48;
  const rSq = reach * reach;
  for (const a of actors) {
    const dx = a.x - def.pivot.x;
    const dz = a.z - def.pivot.z;
    const dy = Math.abs(a.y - def.pivot.y);
    if (dy <= 2.2 && dx * dx + dz * dz <= rSq) {
      return true;
    }
  }
  return false;
}

/**
 * Pure deterministic CS2 hinged door controller (ported from 3kh0/cs2go doors.ts):
 * - Linked group synchronization (e.g. double doors)
 * - Occupancy check prevents doors closing onto players/bots
 * - Automatic return delay & bullet-destructible leaf health
 */
export class DoorSimulation {
  public readonly definitions: readonly DoorDefinition[];
  public readonly states: Map<string, DoorRuntimeState> = new Map();
  private readonly defMap: Map<string, DoorDefinition> = new Map();

  constructor(definitions: readonly DoorDefinition[]) {
    this.definitions = definitions;
    for (const def of definitions) {
      this.defMap.set(def.id, def);
      this.states.set(def.id, createDoorRuntimeState(def));
    }
  }

  public reset(): void {
    for (const def of this.definitions) {
      this.states.set(def.id, createDoorRuntimeState(def));
    }
  }

  public toggleDoor(id: string, actors: readonly DoorActorBounds[] = []): DoorStepEvent[] {
    const events: DoorStepEvent[] = [];
    const targetDef = this.defMap.get(id);
    const targetState = this.states.get(id);
    if (!targetDef || !targetState || targetState.destroyed || targetState.locked) return events;

    const nextOpen = !targetState.open;
    const targets = targetDef.group
      ? this.definitions.filter((d) => d.group === targetDef.group)
      : [targetDef];

    for (const d of targets) {
      const s = this.states.get(d.id);
      if (!s || s.destroyed || s.locked) continue;
      if (!nextOpen && isActorBlockingDoor(d, actors)) continue;
      const dir = d.openDirection === -1 ? -1 : 1;
      s.open = nextOpen;
      s.targetAngleDeg = nextOpen ? dir * d.distanceDeg : 0;
      s.moving = Math.abs(s.targetAngleDeg - s.angleDeg) > 0.01;
      s.closeTimerSec = nextOpen && d.returnDelaySec > 0 ? d.returnDelaySec : 0;
      if (s.moving) {
        events.push({ id: d.id, kind: nextOpen ? 'startOpen' : 'startClose' });
      }
    }
    return events;
  }

  public applyDamage(id: string, amount: number): boolean {
    const def = this.defMap.get(id);
    const st = this.states.get(id);
    if (!def || !st || st.destroyed || amount <= 0) return false;
    st.health = Math.max(0, st.health - amount);
    if (st.health === 0 && def.destroyOnZero) {
      st.destroyed = true;
      st.moving = false;
      return true;
    }
    return false;
  }

  public findNearestInteractable(
    eyePos: Vec3,
    forwardDir: Vec3,
    maxDistance = DOOR_USE_DISTANCE_M
  ): string | null {
    let bestId: string | null = null;
    let bestScore = -1;
    for (const def of this.definitions) {
      if (def.useEnabled === false) continue;
      const st = this.states.get(def.id);
      if (!st || st.destroyed || st.locked) continue;
      const dx = def.pivot.x - eyePos.x;
      const dy = def.pivot.y + 1.0 - eyePos.y;
      const dz = def.pivot.z - eyePos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > maxDistance || dist < 0.05) continue;
      const dot = (dx * forwardDir.x + dy * forwardDir.y + dz * forwardDir.z) / dist;
      if (dot < 0.35) continue;
      const score = dot - dist * 0.1;
      if (score > bestScore) {
        bestScore = score;
        bestId = def.id;
      }
    }
    return bestId;
  }

  public step(dt: number, actors: readonly DoorActorBounds[] = []): DoorStepEvent[] {
    if (dt <= 0) return [];
    const events: DoorStepEvent[] = [];

    for (const def of this.definitions) {
      const st = this.states.get(def.id);
      if (!st || st.destroyed) continue;

      if (st.open && !st.moving && st.closeTimerSec > 0) {
        st.closeTimerSec -= dt;
        if (st.closeTimerSec <= 0) {
          if (isActorBlockingDoor(def, actors)) {
            st.closeTimerSec = 0.25;
          } else {
            st.open = false;
            st.targetAngleDeg = 0;
            st.moving = Math.abs(st.angleDeg) > 0.01;
            if (st.moving) events.push({ id: def.id, kind: 'startClose' });
          }
        }
      }

      if (st.moving) {
        if (!st.open && isActorBlockingDoor(def, actors)) {
          // Safe rebound open when closing door meets an operator capsule
          st.open = true;
          const dir = def.openDirection === -1 ? -1 : 1;
          st.targetAngleDeg = dir * def.distanceDeg;
          events.push({ id: def.id, kind: 'startOpen' });
        }
        const delta = st.targetAngleDeg - st.angleDeg;
        const maxStep = Math.max(10, def.speedDegPerSec) * dt;
        if (Math.abs(delta) <= maxStep) {
          st.angleDeg = st.targetAngleDeg;
          st.moving = false;
          events.push({ id: def.id, kind: st.open ? 'fullOpen' : 'fullClose' });
        } else {
          st.angleDeg += Math.sign(delta) * maxStep;
        }
      }
    }

    return events;
  }
}
