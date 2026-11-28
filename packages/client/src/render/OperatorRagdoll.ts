import * as THREE from 'three';
import { MapBlockCollider, SpatialGrid } from '@garam/shared';

const FIXED_STEP = 1 / 128;
const GRAVITY = 20.32;

const _delta = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _before = new THREE.Vector3();
const _ra = new THREE.Vector3();
const _rb = new THREE.Vector3();
const _pa = new THREE.Vector3();
const _pb = new THREE.Vector3();
const _torque = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _rel = new THREE.Quaternion();
const _corr = new THREE.Quaternion();
const _parentQuat = new THREE.Quaternion();
const _identity = new THREE.Quaternion();
const _axes = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, 0, 1),
];

export interface RagdollNodeSpec {
  id: string;
  bone: THREE.Object3D;
  radius: number;
  mass: number;
  lengthHint?: number;
}

interface RagdollBody {
  id: string;
  bone: THREE.Object3D;
  position: THREE.Vector3;
  previous: THREE.Vector3;
  rotation: THREE.Quaternion;
  previousRotation: THREE.Quaternion;
  localPosition: THREE.Vector3;
  localRotation: THREE.Quaternion;
  radius: number;
  bound: number;
  inverseMass: number;
  inverseInertia: number;
  damping: number;
  angularDamping: number;
  contact: THREE.Vector3;
  depth: number;
}

interface RagdollJoint {
  a: RagdollBody;
  b: RagdollBody;
  anchorA: THREE.Vector3;
  anchorB: THREE.Vector3;
  restRel: THREE.Quaternion;
  maxSwingRad: number;
}

function getObjectDepth(obj: THREE.Object3D): number {
  let d = 0;
  for (let p = obj.parent; p; p = p.parent) d++;
  return d;
}

function turnBody(b: RagdollBody, axis: THREE.Vector3, angle: number): void {
  if (Math.abs(angle) < 1e-10) return;
  _corr.setFromAxisAngle(axis, angle);
  b.rotation.premultiply(_corr).normalize();
}

function applyLinearAngularImpulse(
  b: RagdollBody,
  lever: THREE.Vector3,
  n: THREE.Vector3,
  impulse: number
): void {
  b.position.addScaledVector(n, impulse * b.inverseMass);
  _torque.crossVectors(lever, n);
  const len = _torque.length();
  if (len > 1e-10) {
    turnBody(b, _torque.multiplyScalar(1 / len), impulse * len * b.inverseInertia);
  }
}

function effectiveInvMass(b: RagdollBody, lever: THREE.Vector3, n: THREE.Vector3): number {
  _torque.crossVectors(lever, n);
  return b.inverseMass + _torque.lengthSq() * b.inverseInertia;
}

function pushSphereOutOfAABB(
  pos: THREE.Vector3,
  radius: number,
  block: MapBlockCollider
): boolean {
  const cx = Math.max(block.minX, Math.min(block.maxX, pos.x));
  const cy = Math.max(block.minY, Math.min(block.maxY, pos.y));
  const cz = Math.max(block.minZ, Math.min(block.maxZ, pos.z));
  const dx = pos.x - cx;
  const dy = pos.y - cy;
  const dz = pos.z - cz;
  const distSq = dx * dx + dy * dy + dz * dz;
  if (distSq >= radius * radius) return false;

  const dist = Math.sqrt(distSq);
  if (dist > 1e-6) {
    const push = (radius - dist) / dist;
    pos.x += dx * push;
    pos.y += dy * push;
    pos.z += dz * push;
  } else {
    // Inside AABB: push straight up to top surface as safe default
    pos.y = block.maxY + radius;
  }
  return true;
}

function resolveWorldPoint(
  pos: THREE.Vector3,
  radius: number,
  blocks: readonly MapBlockCollider[],
  floorY: number,
  spatialGrid?: SpatialGrid
): void {
  if (pos.y - radius < floorY) {
    pos.y = floorY + radius;
  }
  if (blocks.length === 0) return;

  if (spatialGrid) {
    spatialGrid.queryAABB(
      pos.x - radius - 0.1,
      pos.z - radius - 0.1,
      pos.x + radius + 0.1,
      pos.z + radius + 0.1,
      (idx) => {
        const b = blocks[idx];
        if (b && pos.y + radius >= b.minY && pos.y - radius <= b.maxY) {
          pushSphereOutOfAABB(pos, radius, b);
        }
      }
    );
  } else {
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (
        pos.x + radius >= b.minX &&
        pos.x - radius <= b.maxX &&
        pos.y + radius >= b.minY &&
        pos.y - radius <= b.maxY &&
        pos.z + radius >= b.minZ &&
        pos.z - radius <= b.maxZ
      ) {
        pushSphereOutOfAABB(pos, radius, b);
      }
    }
  }
}

/**
 * 128Hz fixed-step skeletal ragdoll rigid-body constraint solver
 * (ported from 3kh0/cs2go Ragdoll) colliding with GARAM MapBlockColliders & SpatialGrid.
 */
export class OperatorRagdoll {
  public sleeping = false;
  public readonly bodies: RagdollBody[];
  private readonly ordered: RagdollBody[];
  private readonly joints: RagdollJoint[] = [];
  private readonly floorY: number;
  private accumulator = 0;
  private quietSec = 0;
  private dirty = false;

  constructor(
    specs: readonly RagdollNodeSpec[],
    jointPairs: ReadonlyArray<{ aId: string; bId: string; maxSwingRad: number }>,
    initialVelocity: THREE.Vector3,
    knockbackImpulse: THREE.Vector3,
    isHeadshot: boolean,
    floorY = 0
  ) {
    this.floorY = floorY;
    const bodyMap = new Map<string, RagdollBody>();

    this.bodies = specs.map((s) => {
      s.bone.updateWorldMatrix(true, false);
      const pos = new THREE.Vector3();
      const rot = new THREE.Quaternion();
      s.bone.getWorldPosition(pos);
      s.bone.getWorldQuaternion(rot);

      const len = s.lengthHint ?? s.radius * 2.2;
      const inertia = Math.max(0.02, s.mass * ((len * len) / 12 + 0.4 * s.radius * s.radius));
      const impulseScale =
        s.id === 'head'
          ? isHeadshot
            ? 2.2
            : 1.15
          : s.id.startsWith('chest') || s.id === 'torso'
            ? 1.1
            : 0.65;

      const vel = initialVelocity.clone().addScaledVector(knockbackImpulse, impulseScale);
      const body: RagdollBody = {
        id: s.id,
        bone: s.bone,
        position: pos.clone(),
        previous: pos.clone().addScaledVector(vel, -FIXED_STEP),
        rotation: rot.clone(),
        previousRotation: rot.clone(),
        localPosition: s.bone.position.clone(),
        localRotation: s.bone.quaternion.clone(),
        radius: s.radius,
        bound: s.radius + len * 0.25,
        inverseMass: 1 / Math.max(1, s.mass),
        inverseInertia: 1 / inertia,
        damping: 0.72,
        angularDamping: 2.8,
        contact: new THREE.Vector3(),
        depth: getObjectDepth(s.bone),
      };
      bodyMap.set(s.id, body);
      return body;
    });

    this.ordered = [...this.bodies].sort((a, b) => a.depth - b.depth);

    for (const jp of jointPairs) {
      const a = bodyMap.get(jp.aId);
      const b = bodyMap.get(jp.bId);
      if (!a || !b) continue;
      const mid = a.position.clone().lerp(b.position, 0.5);
      const invQa = a.rotation.clone().invert();
      const invQb = b.rotation.clone().invert();
      const anchorA = mid.clone().sub(a.position).applyQuaternion(invQa);
      const anchorB = mid.clone().sub(b.position).applyQuaternion(invQb);
      const restRel = invQa.clone().multiply(b.rotation).normalize();
      this.joints.push({
        a,
        b,
        anchorA,
        anchorB,
        restRel,
        maxSwingRad: jp.maxSwingRad,
      });
    }
  }

  public step(dt: number, blocks: readonly MapBlockCollider[], spatialGrid?: SpatialGrid): void {
    if (this.sleeping || dt <= 0 || this.bodies.length === 0) return;
    this.dirty = true;
    this.accumulator = Math.min(0.15, this.accumulator + dt);

    while (this.accumulator + 1e-9 >= FIXED_STEP) {
      const h = FIXED_STEP;
      this.accumulator -= h;

      for (const p of this.bodies) {
        p.contact.set(0, 0, 0);
        _delta.subVectors(p.position, p.previous).multiplyScalar(Math.exp(-p.damping * h));
        p.previous.copy(p.position);
        p.position.add(_delta);
        p.position.y -= GRAVITY * h * h;

        _rel.copy(p.rotation).multiply(_qa.copy(p.previousRotation).invert());
        p.previousRotation.copy(p.rotation);
        _rel.slerp(_identity, 1 - Math.exp(-p.angularDamping * h));
        p.rotation.premultiply(_rel).normalize();
      }

      for (let iter = 0; iter < 8; iter++) {
        for (const j of this.joints) {
          this.solveJointAngular(j);
          this.solveJointAnchor(j);
        }
        for (const p of this.bodies) {
          _before.copy(p.position);
          resolveWorldPoint(p.position, p.radius, blocks, this.floorY, spatialGrid);
          _delta.subVectors(p.position, _before);
          if (_delta.lengthSq() > 1e-10) {
            p.contact.add(_delta.normalize());
          }
        }
      }

      // Tangential friction on grounded contacts
      for (const p of this.bodies) {
        if (p.contact.lengthSq() < 1e-10) continue;
        _normal.copy(p.contact).normalize();
        _delta.subVectors(p.position, p.previous);
        const outward = Math.max(0, _delta.dot(_normal));
        _delta.addScaledVector(_normal, -_delta.dot(_normal)).multiplyScalar(0.84);
        _delta.addScaledVector(_normal, outward);
        p.previous.copy(p.position).sub(_delta);
      }

      let maxSpeedSq = 0;
      for (const p of this.bodies) {
        const angular = p.rotation.angleTo(p.previousRotation) * p.bound;
        maxSpeedSq = Math.max(maxSpeedSq, p.position.distanceToSquared(p.previous), angular * angular);
      }
      this.quietSec = maxSpeedSq / (FIXED_STEP * FIXED_STEP) < 0.015 ? this.quietSec + FIXED_STEP : 0;
      if (this.quietSec > 0.6) {
        this.sleeping = true;
        break;
      }
    }
  }

  private solveJointAnchor(j: RagdollJoint): void {
    for (const n of _axes) {
      _ra.copy(j.anchorA).applyQuaternion(j.a.rotation);
      _rb.copy(j.anchorB).applyQuaternion(j.b.rotation);
      _delta.copy(j.b.position).add(_rb).sub(j.a.position).sub(_ra);
      const w = effectiveInvMass(j.a, _ra, n) + effectiveInvMass(j.b, _rb, n);
      if (w < 1e-10) continue;
      const imp = _delta.dot(n) / w;
      applyLinearAngularImpulse(j.a, _ra, n, imp);
      applyLinearAngularImpulse(j.b, _rb, n, -imp);
    }
  }

  private solveJointAngular(j: RagdollJoint): void {
    _qa.copy(j.a.rotation);
    _qb.copy(j.b.rotation);
    _rel.copy(_qa).invert().multiply(_qb).normalize();
    // Compare deviation relative to initial joint orientation
    _corr.copy(_rel).multiply(_qa.copy(j.restRel).invert()).normalize();
    if (_corr.w < 0) _corr.set(-_corr.x, -_corr.y, -_corr.z, -_corr.w);
    const angle = 2 * Math.acos(THREE.MathUtils.clamp(_corr.w, -1, 1));
    if (angle <= j.maxSwingRad || angle < 1e-6) return;
    _axis.set(_corr.x, _corr.y, _corr.z);
    if (_axis.lengthSq() < 1e-12) return;
    _axis.normalize().applyQuaternion(j.a.rotation);
    const excess = (angle - j.maxSwingRad) * 0.45;
    const total = j.a.inverseInertia + j.b.inverseInertia;
    turnBody(j.a, _axis, (excess * j.a.inverseInertia) / total);
    turnBody(j.b, _axis, (-excess * j.b.inverseInertia) / total);
  }

  public apply(): void {
    if (!this.dirty) return;
    this.dirty = false;
    for (const p of this.ordered) {
      const parent = p.bone.parent;
      if (!parent) continue;
      parent.updateWorldMatrix(true, false);
      _pa.copy(p.position);
      p.bone.position.copy(parent.worldToLocal(_pa));
      parent.getWorldQuaternion(_parentQuat).invert();
      p.bone.quaternion.copy(_parentQuat).multiply(p.rotation);
      p.bone.updateMatrixWorld(true);
    }
  }

  public reset(): void {
    for (const p of this.bodies) {
      p.bone.position.copy(p.localPosition);
      p.bone.quaternion.copy(p.localRotation);
      p.bone.updateMatrixWorld(true);
    }
    this.sleeping = false;
    this.dirty = false;
  }
}
