import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import * as THREE from 'three';
import { hasLineOfSight, type MapBlockCollider } from '@garam/shared';
import {
  SpatialAcousticsEngine,
  NativeAcoustics,
  audibleGain,
  computeCornerDiffractionPath,
  getResonanceRoomConfigForZone,
  mapBlockMaterialToResonanceMaterial,
} from '../audio/SpatialAcoustics.js';
import {
  CS2_SOUND_EVENT_CATALOG,
  CS2_CANONICAL_SOUND_EVENTS,
  resolveCs2SoundEvent,
} from '../audio/Cs2SoundEventCatalog.js';

function makeAudioParam(initial = 0) {
  const param = {
    value: initial,
    setValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    setTargetAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    linearRampToValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    exponentialRampToValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
  };
  return param;
}

function createMockAudioNode(extra: Record<string, unknown> = {}) {
  const connectedTo = new Set<unknown>();
  return {
    connect: vi.fn((target: unknown) => {
      connectedTo.add(target);
      return target;
    }),
    disconnect: vi.fn((target?: unknown) => {
      if (target) connectedTo.delete(target);
      else connectedTo.clear();
    }),
    _connectedTo: connectedTo,
    ...extra,
  };
}

function makeMockAudioBuffer(channels: number, length: number, sampleRate: number) {
  const channelData = Array.from({ length: channels }, () => new Float32Array(length));
  return {
    numberOfChannels: channels,
    length,
    sampleRate,
    duration: length / sampleRate,
    getChannelData: (ch: number) => channelData[ch] ?? new Float32Array(length),
  };
}

class MockWebAudioContext {
  public sampleRate = 48000;
  public currentTime = 1.0;
  public listener = {
    positionX: makeAudioParam(0),
    positionY: makeAudioParam(0),
    positionZ: makeAudioParam(0),
    forwardX: makeAudioParam(0),
    forwardY: makeAudioParam(0),
    forwardZ: makeAudioParam(-1),
    upX: makeAudioParam(0),
    upY: makeAudioParam(1),
    upZ: makeAudioParam(0),
    setPosition: vi.fn(),
    setOrientation: vi.fn(),
  };

  public createGain = vi.fn(() => createMockAudioNode({ gain: makeAudioParam(1) }));
  public createBiquadFilter = vi.fn(() =>
    createMockAudioNode({
      type: 'lowpass',
      frequency: makeAudioParam(20000),
      Q: makeAudioParam(0),
    })
  );
  public createDelay = vi.fn(() => createMockAudioNode({ delayTime: makeAudioParam(0) }));
  public createConvolver = vi.fn(() =>
    createMockAudioNode({
      normalize: false,
      buffer: null,
    })
  );
  public createChannelMerger = vi.fn(() => createMockAudioNode());
  public createChannelSplitter = vi.fn(() => createMockAudioNode());
  public createPanner = vi.fn(() =>
    createMockAudioNode({
      panningModel: 'HRTF',
      distanceModel: 'inverse',
      refDistance: 1,
      maxDistance: 100,
      rolloffFactor: 1,
      positionX: makeAudioParam(0),
      positionY: makeAudioParam(0),
      positionZ: makeAudioParam(0),
    })
  );
  public createBuffer = vi.fn((channels: number, length: number, sampleRate: number) =>
    makeMockAudioBuffer(channels, length, sampleRate)
  );
  public decodeAudioData = vi.fn(
    (
      _audioData: ArrayBuffer,
      successCallback?: (buffer: ReturnType<typeof makeMockAudioBuffer>) => void
    ) => {
      const buf = makeMockAudioBuffer(2, 128, 48000);
      if (successCallback) successCallback(buf);
      return Promise.resolve(buf);
    }
  );
}

function createMockWebAudioContext() {
  return new MockWebAudioContext() as unknown as AudioContext & {
    createGain: ReturnType<typeof vi.fn>;
    createConvolver: ReturnType<typeof vi.fn>;
  };
}

describe('Sprint R6: ResonanceAudio FOA HRTF, Room Presets, Diffraction & CS2 Sound Event Catalog', () => {
  beforeAll(() => {
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 Chrome/120.0.0.0' });
    vi.stubGlobal('AudioContext', MockWebAudioContext);
    vi.stubGlobal('OfflineAudioContext', MockWebAudioContext);
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('initializes genuine ResonanceAudio with mocked Web Audio context and guards safely when absent', async () => {
    const minimalEngine = new SpatialAcousticsEngine();
    expect(minimalEngine.initResonance(undefined as unknown as AudioContext)).toBe(false);
    expect(minimalEngine.initResonance({ currentTime: 1.0 } as unknown as AudioContext)).toBe(
      false
    );
    expect(minimalEngine.isResonanceActive).toBe(false);

    const ctx = createMockWebAudioContext();
    const masterOut = ctx.createGain();
    const engine = new SpatialAcousticsEngine();
    const ok = await engine.initResonanceAsync(ctx, masterOut);

    expect(ok).toBe(true);
    expect(engine.isResonanceActive).toBe(true);
    expect(engine.resonance).not.toBeNull();
    expect(engine.resonance!.output).toBeDefined();

    // Verify synchronous initResonance works once resonance-audio module is cached
    const syncEngine = new SpatialAcousticsEngine();
    expect(syncEngine.initResonance(ctx, masterOut)).toBe(true);
    expect(syncEngine.isResonanceActive).toBe(true);
    syncEngine.disposeResonance();

    // Verify listener pose & matrix sync propagate without errors
    const camera = new THREE.PerspectiveCamera(90, 16 / 9, 0.1, 200);
    camera.position.set(4, 1.65, -8);
    camera.lookAt(4, 1.65, -20);
    camera.updateWorldMatrix(true, false);

    const setFromMatrixSpy = vi.spyOn(engine.resonance!, 'setListenerFromMatrix');
    engine.update(ctx, camera);
    expect(setFromMatrixSpy).toHaveBeenCalledWith(camera.matrixWorld);
    expect(engine.position.x).toBeCloseTo(4, 5);
    expect(engine.position.z).toBeCloseTo(-8, 5);

    engine.disposeResonance();
    expect(engine.isResonanceActive).toBe(false);
  });

  it('transitions ResonanceAudio room dimensions and wall material presets between CT Tunnel and Long A', async () => {
    const ctx = createMockWebAudioContext();
    const engine = new SpatialAcousticsEngine();
    expect(await engine.initResonanceAsync(ctx)).toBe(true);

    const setRoomSpy = vi.spyOn(engine.resonance!, 'setRoomProperties');

    // CT Tunnel -> compact concrete bunker enclosure
    const tunnelConfig = engine.setRoomZone('CT Tunnel');
    expect(engine.currentZone).toBe('concrete_bunker');
    expect(tunnelConfig.dimensions.width).toBeLessThan(10);
    expect(tunnelConfig.dimensions.height).toBeLessThan(5);
    expect(tunnelConfig.materials.left).toBe('concrete-block-coarse');
    expect(tunnelConfig.materials.up).toBe('concrete-block-coarse');
    expect(setRoomSpy).toHaveBeenLastCalledWith(tunnelConfig.dimensions, tunnelConfig.materials);

    // Long A -> expansive outdoor courtyard with transparent sky ceiling
    const longAConfig = engine.setRoomZone('Long A');
    expect(engine.currentZone).toBe('open_courtyard');
    expect(longAConfig.dimensions.width).toBeGreaterThanOrEqual(30);
    expect(longAConfig.materials.up).toBe('transparent');
    expect(longAConfig.materials.left).toBe('brick-bare');
    expect(longAConfig.materials.down).toBe('grass');
    expect(setRoomSpy).toHaveBeenLastCalledWith(longAConfig.dimensions, longAConfig.materials);

    // MapBlockMaterial -> Resonance material mapping
    expect(mapBlockMaterialToResonanceMaterial('concrete')).toBe('concrete-block-coarse');
    expect(mapBlockMaterialToResonanceMaterial('wood')).toBe('wood-ceiling');
    expect(mapBlockMaterialToResonanceMaterial('metal')).toBe('metal');
    expect(mapBlockMaterialToResonanceMaterial('glass')).toBe('glass-thin');

    const woodRoom = getResonanceRoomConfigForZone('room', 'wood');
    expect(woodRoom.materials.left).toBe('wood-ceiling');
    expect(woodRoom.materials.up).toBe('wood-ceiling');
    const outdoorMetal = getResonanceRoomConfigForZone('outdoor', 'metal');
    expect(outdoorMetal.materials.left).toBe('metal');
    expect(outdoorMetal.materials.up).toBe('transparent');
  });

  it('creates, updates, and disposes Ambisonic ResonanceAudio sources cleanly', async () => {
    const ctx = createMockWebAudioContext();
    const engine = new SpatialAcousticsEngine();
    const masterOut = ctx.createGain();
    await engine.initResonanceAsync(ctx, masterOut);

    const managed = engine.createResonanceSource({
      position: [5, 1.5, -10],
      minDistance: 2,
      maxDistance: 60,
      gain: 0.85,
    });
    expect(managed).not.toBeNull();
    expect(engine.resonanceSourceCount).toBe(1);

    const setPosSpy = vi.spyOn(managed!.source, 'setPosition');
    const setGainSpy = vi.spyOn(managed!.source, 'setGain');
    managed!.setPosition(12, 2.0, -4);
    managed!.setGain(0.42);
    expect(setPosSpy).toHaveBeenCalledWith(12, 2.0, -4);
    expect(setGainSpy).toHaveBeenCalledWith(0.42);

    managed!.dispose();
    expect(engine.resonanceSourceCount).toBe(0);

    // Also test CS2GO-ported connect() routing + cleanup
    const voiceInput = ctx.createGain();
    const disconnectVoice = engine.connect(
      ctx,
      voiceInput,
      masterOut,
      new THREE.Vector3(3, 1.6, -6),
      { refDistance: 2, maxDistance: 45, occlusionMix: 0.35 }
    );
    expect(engine.voiceCount).toBe(1);
    expect(engine.resonanceSourceCount).toBe(1);
    disconnectVoice();
    expect(engine.voiceCount).toBe(0);
    expect(engine.resonanceSourceCount).toBe(0);
  });

  it('preserves doorway diffraction, NativeAcoustics probes, and audibleGain attenuation alongside ResonanceAudio', async () => {
    const wall: MapBlockCollider = {
      id: 'b_tunnels_divider',
      minX: -12,
      maxX: 1.5,
      minY: 0,
      maxY: 4,
      minZ: -0.6,
      maxZ: 0.6,
      material: 'CONCRETE',
    };

    const ctx = createMockWebAudioContext();
    const masterOut = ctx.createGain();
    const engine = new SpatialAcousticsEngine();
    await engine.initResonanceAsync(ctx, masterOut);
    engine.obstructed = (from, to) =>
      !hasLineOfSight(
        { x: from.x, y: from.y, z: from.z },
        { x: to.x, y: to.y, z: to.z },
        [wall],
        []
      );

    // Synthetic 2-probe NativeAcoustics binary
    const buf = new ArrayBuffer(8 + 2 * 16 + 2);
    const dv = new DataView(buf);
    dv.setUint32(0, 2, true);
    dv.setUint32(4, 1, true);
    new Float32Array(buf, 8, 8).set([0, 1.6, -4, 0, 0, 1.6, 4, 0]);
    new Uint8Array(buf, 40, 1)[0] = 160;
    new Uint8Array(buf, 41, 1)[0] = 24;
    engine.native = new NativeAcoustics(buf);
    engine.useNativeProbes = true;

    const listener = new THREE.Vector3(0, 1.6, -4);
    const sourcePos = new THREE.Vector3(0, 1.6, 4);
    const diff = computeCornerDiffractionPath(listener, sourcePos, engine.obstructed);
    expect(diff.diffracted).toBe(true);
    expect(diff.apparentPosition.x).toBeGreaterThan(1.2);

    const voiceInput = ctx.createGain();
    const disconnect = engine.connect(ctx, voiceInput, masterOut, sourcePos, {
      refDistance: 1.5,
      maxDistance: 50,
    });

    const sourceSpy = vi.spyOn(engine.resonance!, 'setListenerPosition');
    ctx.currentTime = 2.0;
    engine.stepFrame(ctx, listener);

    expect(sourceSpy).toHaveBeenCalledWith(0, 1.6, -4);
    expect(audibleGain(0, { refDistance: 1, maxDistance: 50 })).toBe(1);
    expect(audibleGain(50, { refDistance: 1, maxDistance: 50 })).toBe(0);

    disconnect();
  });

  it('indexes canonical Valve CS2 sound event categories paired with local clips', () => {
    expect(CS2_SOUND_EVENT_CATALOG.weapon.fire.ak47).toContain('/audio/ak47_shot.mp3');
    expect(CS2_SOUND_EVENT_CATALOG.weapon.reload.ak47.length).toBeGreaterThan(0);
    expect(CS2_SOUND_EVENT_CATALOG.weapon.dryfire.rifle).toContain('/audio/low_ammo_click.mp3');
    expect(CS2_SOUND_EVENT_CATALOG.c4.plant).toContain('/audio/cs2go/bomb-plant.ogg');
    expect(CS2_SOUND_EVENT_CATALOG.c4.beep_a).toContain('/audio/cs2go/bomb-beep.ogg');
    expect(CS2_SOUND_EVENT_CATALOG.c4.beep_b).toContain('/audio/cs2go/bomb-beep-fast.ogg');
    expect(CS2_SOUND_EVENT_CATALOG.c4.defuse).toContain('/audio/cs2go/bomb-defuse.ogg');
    expect(CS2_SOUND_EVENT_CATALOG.c4.explode).toContain('/audio/cs2go/bomb-explode.ogg');
    expect(CS2_SOUND_EVENT_CATALOG.footsteps.concrete.length).toBe(4);
    expect(CS2_SOUND_EVENT_CATALOG.footsteps.sand.length).toBe(4);
    expect(CS2_SOUND_EVENT_CATALOG.footsteps.wood.length).toBeGreaterThan(0);
    expect(CS2_SOUND_EVENT_CATALOG.footsteps.metal.length).toBeGreaterThan(0);
    expect(CS2_SOUND_EVENT_CATALOG.footsteps.vent.length).toBeGreaterThan(0);
    expect(CS2_SOUND_EVENT_CATALOG.footsteps.water.length).toBeGreaterThan(0);
    expect(CS2_SOUND_EVENT_CATALOG.grenades.flash.length).toBeGreaterThan(0);
    expect(CS2_SOUND_EVENT_CATALOG.grenades.smoke.length).toBeGreaterThan(0);
    expect(CS2_SOUND_EVENT_CATALOG.grenades.he.length).toBeGreaterThan(0);
    expect(CS2_SOUND_EVENT_CATALOG.grenades.molotov.length).toBeGreaterThan(0);
    expect(CS2_SOUND_EVENT_CATALOG.radio_ui.radio).toContain('/audio/cs2go/ui-radio.ogg');

    const c4Beep = resolveCs2SoundEvent('C4.BeepB');
    expect(c4Beep?.protectedVoice).toBe(true);
    expect(Object.keys(CS2_CANONICAL_SOUND_EVENTS).length).toBeGreaterThanOrEqual(20);
  });
});
