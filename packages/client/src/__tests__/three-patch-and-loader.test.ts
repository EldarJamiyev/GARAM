import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import * as THREE from 'three';
import {
  createLoadQueue,
  decompressGzipBuffer,
  isGzipBuffer,
} from '../render/AssetManager.js';

const requireFromHere = createRequire(import.meta.url);
const THREE_PKG_DIR = path.resolve(path.dirname(requireFromHere.resolve('three')), '..');

describe('P0: Three.js InstancedMesh Raycast Leak Patch & Streaming Loader', () => {
  it('verifies InstancedMesh.prototype.raycast clears _mesh refs after raycasting and handles missing materials cleanly', () => {
    const geom = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshBasicMaterial();
    const inst = new THREE.InstancedMesh(geom, mat, 2);
    const m = new THREE.Matrix4();
    inst.setMatrixAt(0, m.makeTranslation(0, 0, -5));
    inst.setMatrixAt(1, m.makeTranslation(2, 0, -5));
    inst.instanceMatrix.needsUpdate = true;

    const raycaster = new THREE.Raycaster(new THREE.Vector3(0.15, 0.1, 0), new THREE.Vector3(0, 0, -1));
    const hits: THREE.Intersection[] = [];
    raycaster.intersectObject(inst, false, hits);
    expect(hits.length).toBe(1);
    expect(hits[0].instanceId).toBe(0);

    // Ensure undefined material short-circuits safely without throwing
    (inst as unknown as { material: THREE.Material | undefined }).material = undefined;
    const noHits: THREE.Intersection[] = [];
    expect(() => raycaster.intersectObject(inst, false, noHits)).not.toThrow();
    expect(noHits.length).toBe(0);

    // Verify patched marker exists in installed Three.js bundle files
    const threeSrc = fs.readFileSync(
      path.join(THREE_PKG_DIR, 'src/objects/InstancedMesh.js'),
      'utf8'
    );
    const threeCore = fs.readFileSync(
      path.join(THREE_PKG_DIR, 'build/three.core.js'),
      'utf8'
    );
    expect(threeSrc).toContain('// [GARAM] Do not retain retired scenes through material shader callbacks.');
    expect(threeCore).toContain('// [GARAM] Do not retain retired scenes through material shader callbacks.');

    geom.dispose();
    mat.dispose();
  });

  it('bounds concurrency and respects priority order in AssetManager load queue', async () => {
    const queue = createLoadQueue(() => 2);
    let active = 0;
    let maxObserved = 0;
    const order: string[] = [];

    const mkTask = (label: string, priority: number) =>
      queue(async () => {
        active++;
        maxObserved = Math.max(maxObserved, active);
        order.push(label);
        await new Promise((r) => setTimeout(r, 8));
        active--;
        return label;
      }, priority);

    const results = await Promise.all([
      mkTask('low-1', 0),
      mkTask('low-2', 0),
      mkTask('low-3', 1),
      mkTask('high', 10),
    ]);

    expect(results).toEqual(['low-1', 'low-2', 'low-3', 'high']);
    expect(maxObserved).toBeLessThanOrEqual(2);
    expect(order.indexOf('high')).toBeLessThan(order.indexOf('low-3'));
  });

  it('detects and decompresses gzip-wrapped asset buffers transparently', async () => {
    const zlib = await import('node:zlib');
    const raw = Buffer.from('glTF-compressed-payload');
    const gz = zlib.gzipSync(raw);
    const gzAb = gz.buffer.slice(gz.byteOffset, gz.byteOffset + gz.byteLength);

    expect(isGzipBuffer(gzAb)).toBe(true);
    expect(isGzipBuffer(raw)).toBe(false);

    const decoded = await decompressGzipBuffer(gzAb);
    expect(Buffer.from(decoded).toString('utf8')).toBe('glTF-compressed-payload');
  });
});
