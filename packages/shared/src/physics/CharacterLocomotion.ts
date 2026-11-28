/**
 * Pure deterministic CS2 Delaunay barycentric locomotion blend graph
 * (ported from 3kh0/cs2go packages/simulation/src/character-locomotion.ts).
 *
 * Maps world velocity + crouch blend into stand (idle / walk / run 8-way) and
 * crouch (idle_crouch / crouch 8-way) animation weights + synchronized stride phase.
 */

export interface CharacterMotionSample {
  name: string;
  weight: number;
  duration: number;
}

type LocomotionPoint = readonly [x: number, y: number, name: string, duration: number];

interface CompiledTriangle {
  a: number;
  b: number;
  c: number;
  x: number;
  y: number;
  u: number;
  v: number;
  w: number;
  z: number;
  area: number;
}

interface CompiledStance {
  points: readonly LocomotionPoint[];
  triangles: readonly CompiledTriangle[];
  hull: readonly number[];
}

const RAW_STANCES: ReadonlyArray<{
  points: readonly LocomotionPoint[];
  triangles: readonly number[];
  hull: readonly number[];
}> = [
  {
    points: [
      [0.0, 0.0, 'idle', 1.0],
      [225.0, 0.0, 'run_n', 0.7333],
      [159.0, -159.0, 'run_ne', 0.7333],
      [0.0, -225.0, 'run_e', 0.7333],
      [-159.0, -159.0, 'run_se', 0.7333],
      [-225.0, 0.0, 'run_s', 0.7333],
      [-159.0, 159.0, 'run_sw', 0.7333],
      [0.0, 225.0, 'run_w', 0.7333],
      [159.0, 159.0, 'run_nw', 0.7333],
      [136.0, 0.0, 'walk_n', 1.0],
      [96.0, -96.0, 'walk_ne', 1.0],
      [0.0, -136.0, 'walk_e', 1.0],
      [-96.0, -96.0, 'walk_se', 1.0],
      [-136.0, 0.0, 'walk_s', 1.0],
      [-96.0, 96.0, 'walk_sw', 1.0],
      [0.0, 136.0, 'walk_w', 1.0],
      [96.0, 96.0, 'walk_nw', 1.0],
    ],
    triangles: [
      4, 5, 13, 13, 5, 6, 11, 4, 12, 4, 11, 3, 3, 11, 2, 2, 11, 10, 11, 12, 0, 2, 10, 9, 11, 0,
      10, 10, 0, 9, 0, 16, 9, 2, 9, 1, 0, 12, 13, 13, 6, 14, 12, 4, 13, 14, 6, 15, 0, 14, 15, 0,
      13, 14, 15, 7, 8, 16, 0, 15, 15, 6, 7, 1, 9, 8, 9, 16, 8, 16, 15, 8,
    ],
    hull: [5, 6, 7, 8, 1, 2, 3, 4, 5],
  },
  {
    points: [
      [0.0, 0.0, 'idle_crouch', 1.0],
      [96.0, 0.0, 'crouch_n', 0.8],
      [67.0, -67.0, 'crouch_ne', 0.8],
      [0.0, -96.0, 'crouch_e', 0.8],
      [-67.0, -67.0, 'crouch_se', 0.8],
      [-96.0, 0.0, 'crouch_s', 0.8],
      [-67.0, 67.0, 'crouch_sw', 0.8],
      [0.0, 96.0, 'crouch_w', 0.8],
      [67.0, 67.0, 'crouch_nw', 0.8],
    ],
    triangles: [0, 3, 4, 0, 5, 6, 0, 4, 5, 3, 0, 2, 2, 0, 1, 0, 8, 1, 0, 6, 7, 8, 0, 7],
    hull: [4, 5, 6, 7, 8, 1, 2, 3, 4],
  },
];

const COMPILED_STANCES: readonly CompiledStance[] = RAW_STANCES.map((stance) => {
  const triangles: CompiledTriangle[] = [];
  for (let i = 0; i < stance.triangles.length; i += 3) {
    const a = stance.triangles[i];
    const b = stance.triangles[i + 1];
    const c = stance.triangles[i + 2];
    const p = stance.points[a];
    const q = stance.points[b];
    const r = stance.points[c];
    triangles.push({
      a,
      b,
      c,
      x: r[0],
      y: r[1],
      u: q[1] - r[1],
      v: r[0] - q[0],
      w: r[1] - p[1],
      z: p[0] - r[0],
      area: (q[1] - r[1]) * (p[0] - r[0]) + (r[0] - q[0]) * (p[1] - r[1]),
    });
  }
  return { points: stance.points, triangles, hull: stance.hull };
});

function blendStance(
  stance: CompiledStance,
  x: number,
  y: number,
  stanceWeight: number,
  output: CharacterMotionSample[]
): void {
  const append = (index: number, weight: number) => {
    if (weight <= 1e-7 || weight * stanceWeight <= 1e-7) return;
    const pt = stance.points[index];
    output.push({ name: pt[2], weight: weight * stanceWeight, duration: pt[3] });
  };

  for (const t of stance.triangles) {
    const u = (t.u * (x - t.x) + t.v * (y - t.y)) / t.area;
    const v = (t.w * (x - t.x) + t.z * (y - t.y)) / t.area;
    const w = 1 - u - v;
    if (Math.min(u, v, w) >= -1e-7) {
      append(t.a, Math.min(1, Math.max(0, u)));
      append(t.b, Math.min(1, Math.max(0, v)));
      append(t.c, Math.min(1, Math.max(0, w)));
      return;
    }
  }

  let nearest = Infinity;
  let nearestA = 0;
  let nearestB = 0;
  let nearestT = 0;
  for (let i = 1; i < stance.hull.length; i++) {
    const a = stance.hull[i - 1];
    const b = stance.hull[i];
    const p = stance.points[a];
    const q = stance.points[b];
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const denom = dx * dx + dy * dy;
    const t = denom > 1e-8 ? Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / denom)) : 0;
    const dSq = (x - p[0] - t * dx) ** 2 + (y - p[1] - t * dy) ** 2;
    if (dSq < nearest) {
      nearest = dSq;
      nearestA = a;
      nearestB = b;
      nearestT = t;
    }
  }
  append(nearestA, 1 - nearestT);
  append(nearestB, nearestT);
}

/**
 * Evaluates barycentric stand+crouch weights given speed (m/s), character-local forward/strafe components,
 * and normalized crouch ratio [0..1].
 */
export function evaluateCharacterLocomotion(
  speedMps: number,
  moveRightLocal: number,
  moveForwardLocal: number,
  crouchRatio: number
): CharacterMotionSample[] {
  const length = Math.hypot(moveRightLocal, moveForwardLocal);
  const scale = length > 0.01 ? Math.max(0, speedMps) / (length * 0.0254) : 0;
  const duck = Math.max(0, Math.min(1, crouchRatio));
  const output: CharacterMotionSample[] = [];
  if (1 - duck > 0) {
    blendStance(COMPILED_STANCES[0], moveForwardLocal * scale, -moveRightLocal * scale, 1 - duck, output);
  }
  if (duck > 0) {
    blendStance(COMPILED_STANCES[1], moveForwardLocal * scale, -moveRightLocal * scale, duck, output);
  }
  return output;
}

/**
 * Advances normalized gait phase [0..1) from blended clip durations so animations remain lock-stepped.
 */
export function advanceCharacterPhase(
  phase: number,
  dt: number,
  samples: readonly CharacterMotionSample[]
): number {
  let duration = 0;
  for (const s of samples) {
    duration += s.weight * s.duration;
  }
  if (duration <= 0.01 || dt <= 0) return phase % 1;
  return (((phase + dt / duration) % 1) + 1) % 1;
}
