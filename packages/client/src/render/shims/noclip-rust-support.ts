/**
 * Browser/Vitest stub for noclip's optional `noclip-rust-support` WASM module.
 * BSPFile / VPK / VMT only import `AABB` and `Plane` from `Geometry.ts` and never
 * invoke `ConvexHull` at parse time, so this zero-dependency stub avoids loading WASM.
 */
export class ConvexHull {
  public free(): void {}
  public copy(): ConvexHull {
    return new ConvexHull();
  }
  public js_clear(): void {}
  public js_push_plane(_x: number, _y: number, _z: number, _d: number): void {}
  public js_intersect_aabb(): boolean {
    return true;
  }
  public js_contains_aabb(): boolean {
    return true;
  }
  public js_contains_sphere(): boolean {
    return true;
  }
  public js_contains_point(): boolean {
    return true;
  }
  public js_transform(): void {}
}

export default async function init(): Promise<void> {}
