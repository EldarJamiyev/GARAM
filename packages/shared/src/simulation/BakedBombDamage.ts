// Adapted from cs2-c4-damage, Apache-2.0. See packages/client/public/licenses/cs2-c4-damage.
// Pure deterministic KD-tree C4 blast field evaluator (zero DOM / Three.js dependencies).
import type { MapBlockCollider } from '../maps/DeCitadelData.js';
import { hasLineOfSight, type Vec3 } from '../physics/RaycastEngine.js';
import type { SpatialGrid } from '../physics/SpatialGrid.js';

const INCH_TO_METER = 0.0254;
const f = Math.fround;
const axes = ['x', 'y', 'z'] as const;
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

const toSource = (p: Vec3): Vec3 => ({
  x: f(p.x / INCH_TO_METER),
  y: f(-p.z / INCH_TO_METER),
  z: f(p.y / INCH_TO_METER),
});
const toMeters = (p: Vec3): Vec3 => ({
  x: p.x * INCH_TO_METER,
  y: p.z * INCH_TO_METER,
  z: -p.y * INCH_TO_METER,
});
const toSourceDir = (p: Vec3): Vec3 => ({ x: p.x, y: -p.z, z: p.y });

const finiteFloatVec = (p: Vec3): boolean =>
  !!p && axes.every((k) => typeof p[k] === 'number' && Number.isFinite(f(p[k])));
const floatVec = (p: Vec3): Vec3 => ({ x: f(p.x), y: f(p.y), z: f(p.z) });

type KdNode = {
  start: number;
  end: number;
  axis?: 'x' | 'y' | 'z';
  split?: number;
  left?: KdNode;
  right?: KdNode;
};

function createNativeTree(input: readonly Vec3[]) {
  if (!input.length || !input.every(finiteFloatVec)) throw new Error('invalid-tree-positions');
  const positions = input.map(floatVec);
  const order = positions.map((_, i) => i);
  const swap = (a: number, b: number) => {
    [order[a], order[b]] = [order[b], order[a]];
  };

  function build(start: number, end: number): KdNode {
    const node: KdNode = { start, end };
    if (end - start <= 8) return node;
    const min = { ...positions[order[start]] };
    const max = { ...min };
    for (let i = start + 1; i < end; i++) {
      const p = positions[order[i]];
      for (const k of axes) {
        min[k] = Math.min(min[k], p[k]);
        max[k] = Math.max(max[k], p[k]);
      }
    }
    const dx = f(max.x - min.x);
    const dy = f(max.y - min.y);
    const dz = f(max.z - min.z);
    const axis: 'x' | 'y' | 'z' = dx >= dy ? (dx > dz ? 'x' : 'z') : dy > dz ? 'y' : 'z';
    const split = f(f(min[axis] + max[axis]) * 0.5);
    let pivot = start + Math.floor((end - start) / 2);
    for (let i = pivot; i < end; i++) {
      if (positions[order[i]][axis] < split) swap(pivot++, i);
    }
    let tail = pivot - 1;
    for (let i = tail; i >= start; i--) {
      if (positions[order[i]][axis] >= split) {
        swap(tail--, i);
        pivot--;
      }
    }
    if (pivot === start || pivot === end) return node;
    return { ...node, axis, split, left: build(start, pivot), right: build(pivot, end) };
  }

  const root = build(0, order.length);
  return {
    nearest(point: Vec3): { positionIndex: number; distanceSquared: number } | undefined {
      if (!finiteFloatVec(point)) return undefined;
      const p = floatVec(point);
      let distanceSquared = f(3.4028234663852886e38);
      let positionIndex = -1;
      function visit(node: KdNode): void {
        if (node.axis !== undefined) {
          const delta = f(p[node.axis] - node.split!);
          const leftFirst = node.split! > p[node.axis];
          visit(leftFirst ? node.left! : node.right!);
          if (distanceSquared > f(delta * delta)) visit(leftFirst ? node.right! : node.left!);
          return;
        }
        for (let i = node.start; i < node.end; i++) {
          const idx = order[i];
          const q = positions[idx];
          const x = f(q.x - p.x);
          const y = f(q.y - p.y);
          const z = f(q.z - p.z);
          const d = f(f(f(y * y) + f(x * x)) + f(z * z));
          if (d < distanceSquared) {
            distanceSquared = d;
            positionIndex = idx;
          }
        }
      }
      visit(root);
      return positionIndex < 0 ? undefined : { positionIndex, distanceSquared };
    },
  };
}

function nativeDamageByte(value: number): number {
  const x = f(value);
  return !Number.isFinite(x) || x >= 2147483648 || x < -2147483648 ? 0 : clamp(Math.trunc(x), 0, 255);
}

function staticRawDamage(power: number, phase: number): number {
  const p = f(power);
  const end = f(p + Math.min(1800, phase));
  const raw =
    p === end ? (f(phase - end) < 0 ? 100 : 0) : f(f(f(f(phase - p) * -100) / f(end - p)) + 100);
  return nativeDamageByte(raw);
}

function staticScaleDamage(damage: number, parameter: number): number {
  const x = clamp(f(damage / 100), 0, 1);
  const b = clamp(f(parameter), 1.1754943508222875e-38, 1);
  return nativeDamageByte(f(f(x / f(f(f(f(1 / b) - 2) * f(1 - x)) + 1)) * 100));
}

function staticBlastDirection(yaw: number, pitch: number): Vec3 {
  const rad = (b: number) => f(f(f(b / 255) * 360) * f(Math.PI / 180));
  const y = rad(yaw);
  const p = rad(pitch);
  const cy = f(Math.cos(y));
  const sy = f(Math.sin(y));
  const cp = f(Math.cos(p));
  const sp = f(Math.sin(p));
  return { x: f(cy * cp), y: f(sy * cp), z: -sp };
}

function staticPlayerDamage(raw: number, direction: Vec3, forward: Vec3, ducked: boolean): number {
  if (raw >= 100) return raw;
  const dmg = ducked ? staticScaleDamage(raw, f(0.45)) : raw;
  const dot = f(
    f(f(direction.z * f(forward.z)) + f(direction.y * f(forward.y))) + f(direction.x * f(forward.x))
  );
  const t = clamp(f(f(dot + 1) * 0.5), 0, 1);
  const b = f(f(0.53) - f(t * f(0.0599999725818634)));
  return staticScaleDamage(dmg, b);
}

export interface BombFieldHit {
  damage: number;
  phase: number;
  siteIndex: number;
  positionIndex: number;
  sampleDistanceMeters: number;
  nodePosition: Vec3;
  direction: Vec3;
}

/**
 * Baked CS2 C4 bomb damage KD-tree field (`0x424d4f42` v1/v2).
 * Evaluates physically accurate site occlusion, crouch shielding, and facing direction attenuation.
 */
export class BakedBombDamage {
  public readonly positionCount: number;
  public readonly siteCount: number;
  private readonly sites: { min: Vec3; max: Vec3; power: number }[];
  private readonly points: Vec3[];
  private readonly tree: ReturnType<typeof createNativeTree>;
  private readonly records: DataView;

  constructor(buffer: ArrayBuffer) {
    const view = new DataView(buffer);
    if (buffer.byteLength < 16 || view.getUint32(0, true) !== 0x424d4f42) {
      throw new Error('Invalid C4 field header');
    }
    const version = view.getUint32(4, true);
    this.siteCount = view.getUint32(8, true);
    this.positionCount = view.getUint32(12, true);
    const siteBytes = this.siteCount * 28;
    const pointBytes = this.positionCount * 6;
    const recordBytes = this.positionCount * this.siteCount * 4;
    if (
      ![1, 2].includes(version) ||
      !this.siteCount ||
      !this.positionCount ||
      buffer.byteLength !== 16 + siteBytes + pointBytes + recordBytes
    ) {
      throw new Error('Invalid C4 field dimensions');
    }
    this.sites = Array.from({ length: this.siteCount }, (_, i) => {
      const at = 16 + i * 28;
      return {
        min: {
          x: f(view.getFloat32(at, true) - 32),
          y: f(view.getFloat32(at + 4, true) - 32),
          z: f(view.getFloat32(at + 8, true) - 32),
        },
        max: {
          x: f(view.getFloat32(at + 12, true) + 32),
          y: f(view.getFloat32(at + 16, true) + 32),
          z: f(view.getFloat32(at + 20, true) + 32),
        },
        power: view.getFloat32(at + 24, true),
      };
    });
    this.points = Array.from({ length: this.positionCount }, (_, i) => {
      const at = 16 + siteBytes + i * 6;
      return {
        x: view.getInt16(at, true),
        y: view.getInt16(at + 2, true),
        z: view.getInt16(at + 4, true),
      };
    });
    this.tree = createNativeTree(this.points);
    this.records = new DataView(buffer, 16 + siteBytes + pointBytes, recordBytes);
  }

  public siteAt(bombPos: Vec3): number {
    const p = toSource(bombPos);
    return this.sites.findIndex(
      (s) =>
        p.x >= s.min.x &&
        p.x <= s.max.x &&
        p.y >= s.min.y &&
        p.y <= s.max.y &&
        p.z >= s.min.z &&
        p.z <= s.max.z
    );
  }

  public evaluate(
    bombPos: Vec3,
    playerCenter: Vec3,
    playerForward: Vec3,
    ducked: boolean
  ): BombFieldHit | null {
    const siteIndex = this.siteAt(bombPos);
    if (siteIndex < 0) return null;
    const sample = toSource(playerCenter);
    const nearest = this.tree.nearest(sample);
    if (!nearest) return null;
    const at = (nearest.positionIndex * this.siteCount + siteIndex) * 4;
    const phase = this.records.getUint16(at, true);
    const yawByte = this.records.getUint8(at + 2);
    const pitchByte = this.records.getUint8(at + 3);
    const raw = staticRawDamage(this.sites[siteIndex].power, phase);
    const dir = staticBlastDirection(yawByte, pitchByte);
    const len = Math.hypot(playerForward.x, playerForward.y, playerForward.z) || 1;
    const unitFwd = toSourceDir({
      x: playerForward.x / len,
      y: playerForward.y / len,
      z: playerForward.z / len,
    });
    const damage = staticPlayerDamage(raw, dir, unitFwd, ducked);
    return {
      damage,
      phase,
      siteIndex,
      positionIndex: nearest.positionIndex,
      sampleDistanceMeters: Math.sqrt(nearest.distanceSquared) * INCH_TO_METER,
      nodePosition: toMeters(this.points[nearest.positionIndex]),
      direction: { x: dir.x, y: dir.z, z: -dir.y },
    };
  }
}

/**
 * Evaluates CS2-calibrated C4 detonation blast damage with 38m falloff,
 * solid wall occlusion attenuation, and Kevlar armor mitigation.
 */
export function calculateBakedBombDamage(
  bombOrigin: Vec3,
  targetCenter: Vec3,
  blocks: MapBlockCollider[],
  targetArmor: number,
  spatialGrid?: SpatialGrid
): { healthDamage: number; armorDamage: number } {
  const dist = Math.hypot(
    targetCenter.x - bombOrigin.x,
    targetCenter.y - bombOrigin.y,
    targetCenter.z - bombOrigin.z
  );
  const maxBlastRadius = 38.0;
  if (dist >= maxBlastRadius) {
    return { healthDamage: 0, armorDamage: 0 };
  }

  const sigma = 11.5;
  let rawDamage = 500 * Math.exp(-(dist * dist) / (2 * sigma * sigma));
  const clearLos = hasLineOfSight(bombOrigin, targetCenter, blocks, [], spatialGrid);
  if (!clearLos) {
    rawDamage *= 0.42;
  }
  if (rawDamage < 1) {
    return { healthDamage: 0, armorDamage: 0 };
  }

  if (targetArmor > 0) {
    const healthDamage = Math.round(rawDamage * 0.72);
    const armorDamage = Math.min(targetArmor, Math.round(rawDamage * 0.28));
    return { healthDamage, armorDamage };
  }
  return { healthDamage: Math.round(rawDamage), armorDamage: 0 };
}
