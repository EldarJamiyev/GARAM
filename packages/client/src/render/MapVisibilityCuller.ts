import * as THREE from 'three';

/**
 * Baked per-NAV-area PVS visibility bitset cullers for static opaque scenery
 * (ported from 3kh0/cs2go map-visibility.ts).
 * Hides culled draws ONLY inside `try { ... } finally { ... }` of the main camera render
 * so raycasts, bots, shadow maps, and radar never observe culled state.
 */
export interface MapVisibilityData {
  version: 1;
  map: string;
  sources?: Record<string, string>;
  heights: number[];
  units: string[];
  areas: number[];
  sets: string;
  areaBounds?: Array<{ minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number }>;
}

export interface VisibilityUnit {
  mesh: THREE.Mesh;
  slot: number;
  key: string;
  exempt: boolean;
}

type Groups = THREE.BufferGeometry['groups'];
type Plan = { hide: THREE.Mesh[]; groups: [THREE.BufferGeometry, Groups][] };
type CulledMesh = {
  mesh: THREE.Mesh;
  units: { slot: number; bit: number }[];
  groups: Groups;
  ownsGeometry: boolean;
};

export function encodeVisibilityBits(bits: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bits.length; i += 0x8000) {
    text += String.fromCharCode(...bits.subarray(i, i + 0x8000));
  }
  return btoa(text);
}

export function decodeVisibilityBits(text: string): Uint8Array {
  const binary = atob(text);
  const bits = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bits[i] = binary.charCodeAt(i);
  return bits;
}

export function isSeeThroughMaterial(material: THREE.Material): boolean {
  return (
    !material.visible ||
    !material.colorWrite ||
    !material.depthWrite ||
    material.transparent ||
    material.alphaTest > 0 ||
    material.alphaHash
  );
}

export function collectVisibilityUnits(
  scenery: THREE.Object3D,
  dynamicObjects: Iterable<THREE.Object3D> = []
): VisibilityUnit[] {
  const dynamicSet = new Set<THREE.Object3D>();
  for (const root of dynamicObjects) {
    root.traverse((obj) => dynamicSet.add(obj));
  }
  const names = new Map<string, number>();
  scenery.traverse((obj) => {
    if (obj.name) names.set(obj.name, (names.get(obj.name) ?? 0) + 1);
  });

  const units: VisibilityUnit[] = [];
  const visit = (object: THREE.Object3D) => {
    if (!object.visible || dynamicSet.has(object)) return;
    if (
      object instanceof THREE.Mesh &&
      !(object instanceof THREE.InstancedMesh) &&
      !(object instanceof THREE.SkinnedMesh) &&
      object.frustumCulled &&
      object.name &&
      names.get(object.name) === 1
    ) {
      const mats = Array.isArray(object.material) ? object.material : [object.material];
      if (!Array.isArray(object.material) || object.geometry.groups.length > 0) {
        mats.forEach((mat, slot) => {
          if (!isSeeThroughMaterial(mat)) {
            units.push({
              mesh: object,
              slot,
              key: `${object.name}#${slot}`,
              exempt: object.userData.visibilityExempt === true,
            });
          }
        });
      }
    }
    for (const child of object.children) visit(child);
  };
  visit(scenery);
  return units;
}

export class MapVisibilityCuller {
  private readonly rows = new Map<number, number>();
  private readonly bits: Uint8Array;
  private readonly stride: number;
  private readonly meshes: CulledMesh[] = [];
  private readonly plans = new Map<number, Plan>();
  private readonly hidden: THREE.Mesh[] = [];
  private readonly swapped: [THREE.BufferGeometry, Groups][] = [];
  private readonly data: MapVisibilityData;
  private active = false;
  public lastCulledCount = 0;

  private constructor(
    data: MapVisibilityData,
    units: VisibilityUnit[],
    scenery: THREE.Object3D
  ) {
    this.data = data;
    this.bits = decodeVisibilityBits(data.sets);
    this.stride = Math.ceil(data.units.length / 8);
    data.areas.forEach((id, row) => this.rows.set(id, row));

    const geoUsers = new Map<THREE.BufferGeometry, number>();
    scenery.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        geoUsers.set(obj.geometry, (geoUsers.get(obj.geometry) ?? 0) + 1);
      }
    });
    const byKey = new Map(units.map((u) => [u.key, u]));
    const byMesh = new Map<THREE.Mesh, CulledMesh>();
    data.units.forEach((key, bit) => {
      const unit = byKey.get(key);
      if (!unit || unit.exempt) return;
      let entry = byMesh.get(unit.mesh);
      if (!entry) {
        entry = {
          mesh: unit.mesh,
          units: [],
          groups: unit.mesh.geometry.groups,
          ownsGeometry: geoUsers.get(unit.mesh.geometry) === 1,
        };
        byMesh.set(unit.mesh, entry);
        this.meshes.push(entry);
      }
      entry.units.push({ slot: unit.slot, bit });
    });
  }

  public static create(
    data: MapVisibilityData,
    scenery: THREE.Object3D,
    dynamicObjects: Iterable<THREE.Object3D> = []
  ): MapVisibilityCuller | undefined {
    if (data.version !== 1 || !data.units.length || !data.heights.length) return undefined;
    const units = collectVisibilityUnits(scenery, dynamicObjects);
    const keys = new Set(units.map((u) => u.key));
    const missing = data.units.filter((k) => !keys.has(k));
    const stride = Math.ceil(data.units.length / 8);
    if (missing.length > 0 || decodeVisibilityBits(data.sets).length !== stride * data.areas.length) {
      return undefined;
    }
    return new MapVisibilityCuller(data, units, scenery);
  }

  public resolveRowAt(position: THREE.Vector3): number {
    if (this.data.areaBounds && this.data.areaBounds.length === this.data.areas.length) {
      for (let i = 0; i < this.data.areaBounds.length; i++) {
        const b = this.data.areaBounds[i];
        if (
          position.x >= b.minX &&
          position.x <= b.maxX &&
          position.z >= b.minZ &&
          position.z <= b.maxZ &&
          position.y >= b.minY - 0.5 &&
          position.y <= b.maxY + 3.5
        ) {
          return i;
        }
      }
    }
    return -1;
  }

  private bit(row: number, bit: number): boolean {
    return (this.bits[row * this.stride + (bit >> 3)] & (1 << (bit & 7))) !== 0;
  }

  private plan(row: number): Plan {
    let p = this.plans.get(row);
    if (p) return p;
    p = { hide: [], groups: [] };
    for (const entry of this.meshes) {
      const hiddenSlots = new Set<number>();
      for (const u of entry.units) {
        if (!this.bit(row, u.bit)) hiddenSlots.add(u.slot);
      }
      if (!hiddenSlots.size) continue;
      if (!Array.isArray(entry.mesh.material)) {
        p.hide.push(entry.mesh);
        continue;
      }
      const kept = entry.groups.filter((g) => !hiddenSlots.has(g.materialIndex ?? 0));
      if (!kept.length) p.hide.push(entry.mesh);
      else if (entry.ownsGeometry) p.groups.push([entry.mesh.geometry, kept]);
    }
    this.plans.set(row, p);
    return p;
  }

  public render<T>(eyePos: THREE.Vector3, enabled: boolean, draw: () => T): T {
    const row = !enabled || this.active ? -1 : this.resolveRowAt(eyePos);
    if (row < 0) {
      this.lastCulledCount = 0;
      return draw();
    }
    const plan = this.plan(row);
    let culled = 0;
    for (const mesh of plan.hide) {
      if (mesh.visible) {
        mesh.visible = false;
        this.hidden.push(mesh);
        culled += Array.isArray(mesh.material) ? mesh.geometry.groups.length : 1;
      }
    }
    for (const [geo, groups] of plan.groups) {
      culled += geo.groups.length - groups.length;
      this.swapped.push([geo, geo.groups]);
      geo.groups = groups;
    }
    this.lastCulledCount = culled;
    this.active = true;
    try {
      return draw();
    } finally {
      this.active = false;
      for (const mesh of this.hidden) mesh.visible = true;
      for (const [geo, groups] of this.swapped) geo.groups = groups;
      this.hidden.length = 0;
      this.swapped.length = 0;
    }
  }
}
