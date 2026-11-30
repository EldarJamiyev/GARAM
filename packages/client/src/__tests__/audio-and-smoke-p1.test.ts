import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { SmokeRenderer, smokeSampleBudget } from '../utility/SmokeRenderer.js';
import { FireBillboardVisual } from '../utility/FireBillboardVisual.js';
import { SpatialAcousticsEngine, audibleGain, NativeAcoustics } from '../audio/SpatialAcoustics.js';
import { KitMusicPlayer } from '../audio/KitMusicPlayer.js';

describe('P1: Volumetric SmokeRenderer, FireBillboardVisual, Diffraction Audio & KitMusicPlayer', () => {
  it('creates and updates SmokeRenderer + FireBillboardVisual cleanly without bounds errors and disposes', () => {
    const baseSphere = new THREE.SphereGeometry(1.05, 8, 6);
    const cells = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(1.2, 1, 0.4)];
    const smoke = new SmokeRenderer(cells, baseSphere);
    const holes = new Float32Array([10.0, 0]);
    smoke.update(0.5, 1.0, 10.0, holes, -1, smokeSampleBudget(2, false));
    expect(smoke.densities.getX(0)).toBe(0);
    expect(smoke.densities.getX(1)).toBe(1);
    smoke.dispose();
    baseSphere.dispose();

    const fire = new FireBillboardVisual('fire', [new THREE.Vector3(2, 0, 2)]);
    fire.update(0.25, 0.9);
    expect(fire.mesh.boundingSphere).not.toBeNull();
    expect(fire.mesh.boundingSphere!.radius).toBeGreaterThan(0.5);
    fire.dispose();
  });

  it('computes 6-ray room acoustics, doorway diffraction bend, audibleGain curves & NativeAcoustics headers', () => {
    expect(audibleGain(0, { refDistance: 1, maxDistance: 50 })).toBe(1);
    expect(audibleGain(50, { refDistance: 1, maxDistance: 50 })).toBe(0);

    // Construct synthetic 2-probe NativeAcoustics binary buffer
    const buf = new ArrayBuffer(8 + 2 * 16 + 1 * 2);
    const dv = new DataView(buf);
    dv.setUint32(0, 2, true);
    dv.setUint32(4, 1, true);
    const probes = new Float32Array(buf, 8, 8);
    probes.set([0, 1, 0, 0, 8, 1, 0, 0]);
    const ratio = new Uint8Array(buf, 40, 1);
    ratio[0] = 128;
    const dev = new Uint8Array(buf, 41, 1);
    dev[0] = 0;

    const native = new NativeAcoustics(buf);
    expect(native.nearest(new THREE.Vector3(0.5, 1, 0))).toBe(0);
    expect(native.path(0, 1)?.ratio).toBeCloseTo(128 / 255, 3);

    const engine = new SpatialAcousticsEngine();
    engine.obstructed = () => true;
    const fakeCtx = { currentTime: 1.0 };
    for (let i = 0; i < 6; i++) {
      fakeCtx.currentTime += 0.1;
      engine.stepFrame(fakeCtx as unknown as AudioContext, new THREE.Vector3(0, 1.5, 0));
    }
    expect(engine.roomState.short).toBeGreaterThan(0.05);
  });

  it('manages KitMusicPlayer cue playback, fade volume scaling, and suspend/resume', () => {
    const mockState = {
      preload: '',
      src: '',
      loop: false,
      paused: true,
      volume: 1,
      onended: null as (() => void) | null,
      play: vi.fn().mockImplementation(async () => {
        mockState.paused = false;
      }),
      pause: vi.fn().mockImplementation(() => {
        mockState.paused = true;
      }),
      removeAttribute: vi.fn(),
      load: vi.fn(),
    };
    const fakeAudio = mockState as unknown as HTMLAudioElement;

    const player = new KitMusicPlayer(() => fakeAudio);
    player.setVolume(0.8, 0.5);
    player.play('menu');
    expect(player.currentCue).toBe('menu');
    expect(fakeAudio.src).toContain('/cs2go-assets/audio/source/music-menu.ogg');
    expect(fakeAudio.volume).toBeCloseTo(0.8 * 0.5 * 0.85, 3);

    player.suspend();
    expect(fakeAudio.pause).toHaveBeenCalled();
    player.resume();
    expect(player.currentCue).toBe('menu');
    player.dispose();
  });
});
