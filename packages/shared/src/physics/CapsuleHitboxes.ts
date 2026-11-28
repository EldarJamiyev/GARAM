import { Vec3 } from '../maps/DeCitadelData.js';
import type { HitZone, Ray, TargetHitboxes } from './RaycastEngine.js';

const INCH_TO_METER = 0.0254;

export interface AnatomicalCapsuleDef {
  bone: string;
  startInches: readonly [number, number, number];
  endInches: readonly [number, number, number];
  radiusInches: number;
  group: number;
}

export interface WorldCapsule {
  bone: string;
  start: Vec3;
  end: Vec3;
  radius: number;
  group: number;
  zone: HitZone;
}

export interface CapsuleRayInterval {
  entry: number;
  exit: number;
}

/**
 * Exact 19 skeletal CS2 anatomical capsule specs imported from cs2go `player-hitboxes.json`
 * (zero DOM/Three.js dependencies). Group IDs: 1=head, 2/8=chest/neck, 3=stomach, 4/5=arms, 6/7=legs.
 */
export const CS2_19_CAPSULE_SPECS: readonly AnatomicalCapsuleDef[] = [
  { bone: 'head_0', startInches: [-1, 1.8, 0], endInches: [3.5, 0.2, 0], radiusInches: 4.3, group: 1 },
  { bone: 'neck_0', startInches: [0, -0.4, 0], endInches: [1.4, -0.2, 0], radiusInches: 3.5, group: 8 },
  { bone: 'pelvis', startInches: [-2.7, 1.1, -3.2], endInches: [-2.7, 1.1, 3.2], radiusInches: 6.0, group: 3 },
  { bone: 'spine_0', startInches: [1.4, 0.8, 3.1], endInches: [1.4, 0.8, -3.1], radiusInches: 6.0, group: 3 },
  { bone: 'spine_1', startInches: [3.8, 0.8, -2.4], endInches: [3.8, 0.4, 2.4], radiusInches: 6.5, group: 2 },
  { bone: 'spine_2', startInches: [4.8, 0.15, -4.1], endInches: [4.8, 0.15, 4.1], radiusInches: 6.2, group: 2 },
  { bone: 'spine_3', startInches: [2.5, -0.6, -6], endInches: [2.5, -0.6, 6], radiusInches: 5.0, group: 2 },
  { bone: 'leg_upper_L', startInches: [1.3, -0.2, 0], endInches: [16.5, -0.7, 0], radiusInches: 5.0, group: 6 },
  { bone: 'leg_upper_R', startInches: [-1.3, 0, -0.6], endInches: [-16.5, 0, -0.7], radiusInches: 5.0, group: 7 },
  { bone: 'leg_lower_L', startInches: [0.1, -0.4, 0.2], endInches: [17, -0.4, 0.7], radiusInches: 4.0, group: 6 },
  { bone: 'leg_lower_R', startInches: [-0.1, 0, -0.2], endInches: [-17, 0.4, -0.7], radiusInches: 4.0, group: 7 },
  { bone: 'ankle_L', startInches: [0, -3.43, -0.52], endInches: [8, 0.74, 0.33], radiusInches: 2.6, group: 6 },
  { bone: 'ankle_R', startInches: [-7.98, -0.75, -0.27], endInches: [-0.02, 3.44, 0.58], radiusInches: 2.6, group: 7 },
  { bone: 'hand_L', startInches: [0, 0.3, 0], endInches: [3.59, 1.15, 0.11], radiusInches: 2.3, group: 4 },
  { bone: 'hand_R', startInches: [0, -0.3, 0.02], endInches: [-3.44, -1.17, -0.09], radiusInches: 2.3, group: 5 },
  { bone: 'arm_upper_L', startInches: [0, 0, 0], endInches: [11.2, 0, 0], radiusInches: 3.3, group: 4 },
  { bone: 'arm_lower_L', startInches: [0, 0, 0], endInches: [10, 0, 0], radiusInches: 3.0, group: 4 },
  { bone: 'arm_upper_R', startInches: [0, 0, 0], endInches: [-11.2, 0, 0], radiusInches: 3.3, group: 5 },
  { bone: 'arm_lower_R', startInches: [0, 0, 0], endInches: [-10, 0, -0.5], radiusInches: 3.0, group: 5 },
];

export function capsuleGroupToHitZone(group: number): HitZone {
  if (group === 1) return 'HEAD';
  if (group === 3) return 'STOMACH';
  if (group === 4 || group === 5) return 'ARMS';
  if (group === 6 || group === 7) return 'LEGS';
  return 'CHEST';
}

/**
 * Pure-TS finite-cylinder + two-hemisphere-cap exact forward ray intersection interval.
 * Handles rays starting inside a capsule (`entry = 0`).
 */
export function rayCapsuleInterval(
  ray: Ray,
  start: Vec3,
  end: Vec3,
  radius: number,
  out: CapsuleRayInterval = { entry: 0, exit: 0 }
): CapsuleRayInterval | null {
  const ax = end.x - start.x;
  const ay = end.y - start.y;
  const az = end.z - start.z;
  const lengthSq = ax * ax + ay * ay + az * az;
  const r2 = radius * radius;

  const ox = ray.origin.x - start.x;
  const oy = ray.origin.y - start.y;
  const oz = ray.origin.z - start.z;

  const tClamp =
    lengthSq > 1e-12
      ? Math.max(0, Math.min(1, (ox * ax + oy * ay + oz * az) / lengthSq))
      : 0;
  const nx = start.x + ax * tClamp - ray.origin.x;
  const ny = start.y + ay * tClamp - ray.origin.y;
  const nz = start.z + az * tClamp - ray.origin.z;

  let entry = nx * nx + ny * ny + nz * nz <= r2 ? 0 : Infinity;
  let exit = -Infinity;

  const accept = (t: number) => {
    if (t >= 0) {
      if (t < entry) entry = t;
      if (t > exit) exit = t;
    }
  };

  if (lengthSq > 1e-12) {
    const dx = ray.direction.x;
    const dy = ray.direction.y;
    const dz = ray.direction.z;
    const dot = ax * dx + ay * dy + az * dz;
    const projected = ax * ox + ay * oy + az * oz;
    const a = lengthSq - dot * dot;
    const b = lengthSq * (dx * ox + dy * oy + dz * oz) - projected * dot;
    const c = lengthSq * (ox * ox + oy * oy + oz * oz - r2) - projected * projected;
    const disc = b * b - a * c;
    if (a > 1e-12 && disc >= 0) {
      const sqrtDisc = Math.sqrt(disc);
      for (const sign of [-1, 1] as const) {
        const t = (-b + sign * sqrtDisc) / a;
        const h = projected + t * dot;
        if (h >= 0 && h <= lengthSq) accept(t);
      }
    }
  }

  for (let cap = 0; cap < 2; cap++) {
    const cx = ray.origin.x - (cap === 0 ? start.x : end.x);
    const cy = ray.origin.y - (cap === 0 ? start.y : end.y);
    const cz = ray.origin.z - (cap === 0 ? start.z : end.z);
    const b = cx * ray.direction.x + cy * ray.direction.y + cz * ray.direction.z;
    const disc = b * b - (cx * cx + cy * cy + cz * cz) + r2;
    if (disc >= 0) {
      const sqrtDisc = Math.sqrt(disc);
      accept(-b - sqrtDisc);
      accept(-b + sqrtDisc);
    }
  }

  if (!Number.isFinite(entry) || exit < entry) return null;
  out.entry = entry;
  out.exit = exit;
  return out;
}

const BONE_BASE_OFFSETS_M: Readonly<Record<string, readonly [number, number, number]>> = {
  head_0: [0, 1.66, 0],
  neck_0: [0, 1.50, 0],
  spine_3: [0, 1.40, 0],
  spine_2: [0, 1.28, 0],
  spine_1: [0, 1.15, 0],
  spine_0: [0, 1.00, 0],
  pelvis: [0, 0.88, 0],
  arm_upper_L: [-0.21, 1.38, 0],
  arm_lower_L: [-0.24, 1.16, 0.14],
  hand_L: [-0.14, 1.08, 0.30],
  arm_upper_R: [0.21, 1.38, 0],
  arm_lower_R: [0.24, 1.16, 0.14],
  hand_R: [0.14, 1.08, 0.30],
  leg_upper_L: [-0.11, 0.84, 0],
  leg_lower_L: [-0.11, 0.44, 0],
  ankle_L: [-0.11, 0.08, 0.04],
  leg_upper_R: [0.11, 0.84, 0],
  leg_lower_R: [0.11, 0.44, 0],
  ankle_R: [0.11, 0.08, 0.04],
};

function rotateYPoint(x: number, y: number, z: number, cosY: number, sinY: number): Vec3 {
  return {
    x: x * cosY + z * sinY,
    y,
    z: -x * sinY + z * cosY,
  };
}

/**
 * Evaluates all 19 CS2 anatomical world capsules for an operator at `feetCenter` with facing `yaw`,
 * crouch state, and normalized gait `stridePhase` [0..1).
 */
export function evaluatePlayer19Capsules(
  feetCenter: Vec3,
  yaw: number,
  isCrouched: boolean,
  stridePhase = 0
): WorldCapsule[] {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const crouchDrop = isCrouched ? 0.52 : 0;
  const legSwingZ = Math.sin(stridePhase * Math.PI * 2) * (isCrouched ? 0.09 : 0.22);

  return CS2_19_CAPSULE_SPECS.map((spec) => {
    const base = BONE_BASE_OFFSETS_M[spec.bone] ?? [0, 1.0, 0];
    let bx = base[0];
    let by = Math.max(0.06, base[1] - (base[1] > 0.45 ? crouchDrop * ((base[1] - 0.45) / 1.21) : 0));
    let bz = base[2];
    if (spec.group === 6) bz += legSwingZ;
    else if (spec.group === 7) bz -= legSwingZ;

    // Align capsule local X/Z span into character-relative meters
    const sx = bx + spec.startInches[2] * INCH_TO_METER * 0.5;
    const sy = by + spec.startInches[1] * INCH_TO_METER * 0.5;
    const sz = bz + spec.startInches[0] * INCH_TO_METER * 0.5;
    const ex = bx + spec.endInches[2] * INCH_TO_METER * 0.5;
    const ey = by + spec.endInches[1] * INCH_TO_METER * 0.5;
    const ez = bz + spec.endInches[0] * INCH_TO_METER * 0.5;

    const rStart = rotateYPoint(sx, sy, sz, cosY, sinY);
    const rEnd = rotateYPoint(ex, ey, ez, cosY, sinY);

    return {
      bone: spec.bone,
      start: { x: feetCenter.x + rStart.x, y: feetCenter.y + rStart.y, z: feetCenter.z + rStart.z },
      end: { x: feetCenter.x + rEnd.x, y: feetCenter.y + rEnd.y, z: feetCenter.z + rEnd.z },
      radius: spec.radiusInches * INCH_TO_METER,
      group: spec.group,
      zone: capsuleGroupToHitZone(spec.group),
    };
  });
}

export function computeSkeletalHitboxCenters(
  feetCenter: Vec3,
  yaw: number,
  isCrouched: boolean
): TargetHitboxes {
  const crouchDrop = isCrouched ? 0.58 : 0;
  return {
    head: { x: feetCenter.x, y: feetCenter.y + (isCrouched ? 1.05 : 1.66), z: feetCenter.z },
    chest: { x: feetCenter.x, y: feetCenter.y + 1.32 - crouchDrop * 0.78, z: feetCenter.z },
    stomach: { x: feetCenter.x, y: feetCenter.y + 1.02 - crouchDrop * 0.72, z: feetCenter.z },
    leftArm: {
      x: feetCenter.x - Math.cos(yaw) * 0.24,
      y: feetCenter.y + 1.24 - crouchDrop * 0.74,
      z: feetCenter.z + Math.sin(yaw) * 0.24,
    },
    rightArm: {
      x: feetCenter.x + Math.cos(yaw) * 0.24,
      y: feetCenter.y + 1.24 - crouchDrop * 0.74,
      z: feetCenter.z - Math.sin(yaw) * 0.24,
    },
  };
}

export function trace19Capsules(
  ray: Ray,
  capsules: readonly WorldCapsule[],
  maxDistance = Infinity
): { distance: number; zone: HitZone; bone: string; thickness: number } | null {
  let bestEntry = Infinity;
  let bestExit = 0;
  let bestZone: HitZone = 'CHEST';
  let bestBone = 'spine_2';
  const scratch: CapsuleRayInterval = { entry: 0, exit: 0 };

  for (const c of capsules) {
    const iv = rayCapsuleInterval(ray, c.start, c.end, c.radius, scratch);
    if (!iv || iv.entry > maxDistance) continue;
    if (iv.entry < bestEntry) {
      bestEntry = iv.entry;
      bestExit = iv.exit;
      bestZone = c.zone;
      bestBone = c.bone;
    }
  }
  if (!Number.isFinite(bestEntry)) return null;
  return {
    distance: bestEntry,
    zone: bestZone,
    bone: bestBone,
    thickness: Math.max(0.05, bestExit - bestEntry),
  };
}
