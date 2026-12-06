import * as THREE from 'three';
import { MapBlockCollider, SpatialGrid, hasLineOfSight, intersectRayAABB } from '@garam/shared';
import { ProceduralAudioCS16 } from './ProceduralAudioCS16.js';
import {
  WEAPON_AUDIO_CATALOG,
  KNIFE_AUDIO_FAMILIES,
  FOOTSTEP_AUDIO_POOLS,
  EXTENDED_FOOTSTEP_POOLS,
  LANDING_AUDIO_POOLS,
  TACTICAL_AUDIO_POOLS,
  CORE_PREFETCH_AUDIO_PATHS,
  getWeaponPreloadPaths,
} from './CS2AudioCatalog.js';
import { getKutuzaKnifeSpec } from '../render/KutuzaAssetCatalog.js';
import { settingsStore } from '../core/SettingsStore.js';
import {
  NativeAcoustics,
  SpatialAcousticsEngine,
  SoundRange,
  classifyCalloutAcousticZone,
  preloadResonanceAudio,
} from './SpatialAcoustics.js';
import { KitMusicPlayer, MusicCueName } from './KitMusicPlayer.js';
import { fetchGzipped } from '../render/AssetManager.js';
import {
  CS2GO_WEAPON_AUDIO,
  CS2GO_SOURCE_AUDIO,
  getCs2goUtilityAudioUrl,
  resolveCs2goUrl,
} from '../render/CS2GoAssetCatalog.js';

function cs2goPool(paths: string | readonly string[] | undefined): string[] | undefined {
  if (!paths) return undefined;
  if (typeof paths === 'string') return [resolveCs2goUrl(paths)];
  return paths.map((p) => resolveCs2goUrl(p));
}

export type SurfaceMaterialType =
  | 'CONCRETE'
  | 'DRYWALL'
  | 'WOOD_THIN'
  | 'METAL_SHEET'
  | 'GLASS'
  | 'SNOW'
  | 'DIRT'
  | 'VENT_DUCT'
  | 'TILE'
  | 'LADDER';

const _listenerForward = new THREE.Vector3();
const _occDir = new THREE.Vector3();

const WEAPON_SAMPLE_MAP: Record<string, { url: string; volume: number }> = {
  'garam-47': { url: '/audio/ak47_shot.mp3', volume: 0.84 },
  'vanguard-m4': { url: '/audio/m4_suppressed.mp3', volume: 0.72 },
  'm4a4': { url: '/audio/m4a4_shot.mp3', volume: 0.80 },
  'mp9': { url: '/audio/mp9_shot.mp3', volume: 0.76 },
  'desert-eagle': { url: '/audio/deagle_shot.mp3', volume: 0.85 },
  'usp-s': { url: '/audio/usps_shot.mp3', volume: 0.68 },
  'glock-18': { url: '/audio/glock18_shot.mp3', volume: 0.74 },
  'sovereign-awp': { url: '/audio/awp_shot.mp3', volume: 0.95 },
};

export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private effectsGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbGain: GainNode | null = null;
  private masterVolume = 0.85;
  private effectsVolume = settingsStore.settings.sfxVolume ?? 1.0;
  private musicVolume = settingsStore.settings.musicVolume ?? 0.35;
  public readonly spatialEngine = new SpatialAcousticsEngine();
  public readonly musicPlayer = new KitMusicPlayer();
  private acousticsBlocks: MapBlockCollider[] = [];
  private acousticsGrid?: SpatialGrid;
  private nativeAcousticsLoaded = false;
  private audioBufferCache: Map<string, AudioBuffer> = new Map();
  private rawSampleCache: Map<string, ArrayBuffer> = new Map();
  private decodingSamples: Set<string> = new Set();
  private inflightFetches: Set<string> = new Set();
  private failedSamples: Set<string> = new Set();
  private poolCursor: Map<string, number> = new Map();
  private preloadedWeapons: Set<string> = new Set();
  private sharedNoiseBuffer: AudioBuffer | null = null;
  private activeSpatialVoices: Array<{
    panner: PannerNode;
    gain: GainNode;
    filter: BiquadFilterNode;
    dist: number;
    endTime: number;
    protectedVoice: boolean;
    unregister: () => void;
  }> = [];
  private activeReloadNodes: Array<{ osc: OscillatorNode; gain: GainNode }> = [];
  private activeReloadBuffers: Array<{ src: AudioBufferSourceNode; gain: GainNode }> = [];

  constructor() {
    // Pre-fetch core cs2go-assets-v1 .ogg tactical & starter weapon pools without creating an AudioContext before user gesture
    const coreCs2go = [
      CS2GO_SOURCE_AUDIO.hit,
      CS2GO_SOURCE_AUDIO.headshot,
      CS2GO_SOURCE_AUDIO.knifeDeploy,
      CS2GO_SOURCE_AUDIO.bombBeep,
      CS2GO_SOURCE_AUDIO.bombPlant,
      CS2GO_SOURCE_AUDIO.uiClick,
      CS2GO_SOURCE_AUDIO.buy,
      ...CS2GO_SOURCE_AUDIO.stepConcrete,
      ...CS2GO_SOURCE_AUDIO.stepSand,
    ];
    for (const rel of coreCs2go) {
      void this.prefetchRawAudio(resolveCs2goUrl(rel));
    }
    for (const url of CORE_PREFETCH_AUDIO_PATHS) {
      void this.prefetchRawAudio(url);
    }
    this.preloadWeaponAudio('garam-47');
    this.preloadWeaponAudio('vanguard-m4');
    this.preloadWeaponAudio('usp-s');
    this.preloadWeaponAudio('glock-18');
    if (typeof window !== 'undefined') {
      void preloadResonanceAudio();
    }
  }

  public preloadWeaponAudio(weaponId: string): void {
    if (this.preloadedWeapons.has(weaponId)) return;
    this.preloadedWeapons.add(weaponId);
    const cs2goSpec = CS2GO_WEAPON_AUDIO[weaponId];
    if (cs2goSpec) {
      for (const rel of [
        cs2goSpec.fire,
        cs2goSpec.distant,
        cs2goSpec.draw,
        cs2goSpec.clipout,
        cs2goSpec.clipin,
        cs2goSpec.bolt,
        cs2goSpec.zoom,
      ]) {
        if (rel) void this.prefetchRawAudio(resolveCs2goUrl(rel));
      }
    }
    const urls = getWeaponPreloadPaths(weaponId);
    for (let i = 0; i < urls.length; i++) {
      void this.prefetchRawAudio(urls[i]);
    }
  }

  private async prefetchRawAudio(url: string): Promise<void> {
    if (
      this.rawSampleCache.has(url) ||
      this.audioBufferCache.has(url) ||
      this.inflightFetches.has(url) ||
      this.failedSamples.has(url)
    ) {
      return;
    }
    if (typeof fetch !== 'function') return;
    this.inflightFetches.add(url);
    try {
      const res = await fetch(url);
      if (!res.ok) {
        this.failedSamples.add(url);
        return;
      }
      const arrayBuf = await res.arrayBuffer();
      this.rawSampleCache.set(url, arrayBuf);
      if (this.ctx) {
        void this.decodeCachedSample(url);
      }
    } catch {
      this.failedSamples.add(url);
    } finally {
      this.inflightFetches.delete(url);
    }
  }

  private async decodeCachedSample(url: string): Promise<AudioBuffer | null> {
    if (this.audioBufferCache.has(url)) return this.audioBufferCache.get(url)!;
    if (!this.ctx || this.decodingSamples.has(url)) return null;
    const raw = this.rawSampleCache.get(url);
    if (!raw) return null;

    this.decodingSamples.add(url);
    try {
      const decoded = await this.ctx.decodeAudioData(raw.slice(0));
      let finalBuffer = decoded;

      // Downmix multi-channel audio to mono for pin-point HRTF panning and phase clarity
      if (decoded.numberOfChannels > 1) {
        const monoBuf = this.ctx.createBuffer(1, decoded.length, decoded.sampleRate);
        const monoData = monoBuf.getChannelData(0);
        const numChannels = decoded.numberOfChannels;
        for (let c = 0; c < numChannels; c++) {
          const chData = decoded.getChannelData(c);
          for (let i = 0; i < decoded.length; i++) {
            monoData[i] += chData[i] / numChannels;
          }
        }
        finalBuffer = monoBuf;
      }

      this.audioBufferCache.set(url, finalBuffer);
      this.rawSampleCache.delete(url);
      return finalBuffer;
    } catch {
      return null;
    } finally {
      this.decodingSamples.delete(url);
    }
  }

  public async preloadAudio(url: string): Promise<AudioBuffer | null> {
    if (this.audioBufferCache.has(url)) return this.audioBufferCache.get(url)!;
    await this.prefetchRawAudio(url);
    if (this.ctx) {
      return this.decodeCachedSample(url);
    }
    return null;
  }

  private playCachedBuffer(
    url: string,
    volume = 0.5,
    destination?: AudioNode,
    delaySeconds = 0,
    playbackRate = 1.0,
    trackReload = false
  ): boolean {
    const buf = this.audioBufferCache.get(url);
    if (!buf || !this.ctx || !this.masterGain) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    if (playbackRate !== 1.0) {
      src.playbackRate.setValueAtTime(playbackRate, this.ctx.currentTime + delaySeconds);
    }
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, this.ctx.currentTime + delaySeconds);
    src.connect(gain);
    gain.connect(destination || this.masterGain);

    const entry = trackReload ? { src, gain } : null;
    if (entry) {
      this.activeReloadBuffers.push(entry);
    }

    src.onended = () => {
      if (entry) {
        const idx = this.activeReloadBuffers.indexOf(entry);
        if (idx !== -1) this.activeReloadBuffers.splice(idx, 1);
      }
      try {
        src.disconnect();
        gain.disconnect();
      } catch {}
    };
    src.start(this.ctx.currentTime + Math.max(0, delaySeconds));
    return true;
  }

  /**
   * Plays a round-robin variant from a verified local .wav sample pool.
   * Lazily prefetches & decodes unseen variants in the background while falling back to
   * any already-decoded clip in the same pool (or returning false for seamless procedural DSP).
   */
  private playSamplePool(
    pool: readonly string[] | undefined,
    options: {
      volume?: number;
      destination?: AudioNode;
      delaySeconds?: number;
      pitchJitter?: number;
      playbackRate?: number;
      trackReload?: boolean;
    } = {}
  ): boolean {
    if (!pool || pool.length === 0 || !this.ctx || !this.masterGain) return false;
    const key = pool[0];
    const cursor = this.poolCursor.get(key) ?? 0;
    const idx = cursor % pool.length;
    this.poolCursor.set(key, cursor + 1);

    const primaryUrl = pool[idx];
    const nextUrl = pool[(idx + 1) % pool.length];
    const vol = options.volume ?? 0.65;
    const jitter = options.pitchJitter ?? 0.02;
    const baseRate = options.playbackRate ?? 1.0;
    const rate = jitter > 0 ? baseRate * (1 + (Math.random() * 2 - 1) * jitter) : baseRate;

    if (this.audioBufferCache.has(primaryUrl)) {
      if (nextUrl && nextUrl !== primaryUrl) {
        void this.prefetchRawAudio(nextUrl);
      }
      return this.playCachedBuffer(
        primaryUrl,
        vol,
        options.destination,
        options.delaySeconds ?? 0,
        rate,
        options.trackReload ?? false
      );
    }

    // Trigger lazy download + decode for primary clip
    void this.prefetchRawAudio(primaryUrl);

    // If any sibling variant in the pool is already decoded, play it immediately
    for (let i = 0; i < pool.length; i++) {
      const candidate = pool[i];
      if (this.audioBufferCache.has(candidate)) {
        return this.playCachedBuffer(
          candidate,
          vol,
          options.destination,
          options.delaySeconds ?? 0,
          rate,
          options.trackReload ?? false
        );
      }
    }

    return false;
  }

  private initContext() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Master Chain: Audio Nodes -> masterGain -> compressor -> destination
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-18, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(12, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.2, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.masterVolume, this.ctx.currentTime);

      this.effectsGain = this.ctx.createGain();
      this.effectsGain.gain.setValueAtTime(this.effectsVolume, this.ctx.currentTime);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.setValueAtTime(this.musicVolume, this.ctx.currentTime);
      this.musicPlayer.setVolume(this.masterVolume, this.musicVolume);

      // Procedural synthetic 0.38s concrete room impulse response for enclosed spaces
      const rate = this.ctx.sampleRate;
      const length = Math.floor(rate * 0.38);
      const impulse = this.ctx.createBuffer(2, length, rate);
      for (let channel = 0; channel < 2; channel++) {
        const channelData = impulse.getChannelData(channel);
        for (let i = 0; i < length; i++) {
          const t = i / rate;
          channelData[i] = (Math.random() * 2 - 1) * Math.exp(-t * 9.5);
        }
      }
      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = impulse;
      this.reverbGain = this.ctx.createGain();
      this.reverbGain.gain.setValueAtTime(0.05, this.ctx.currentTime); // Default dry outdoor slapback

      this.effectsGain.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.masterGain.connect(this.compressor);
      this.masterGain.connect(this.reverbNode);
      this.reverbNode.connect(this.reverbGain);
      this.reverbGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      this.spatialEngine.obstructed = (from, to) =>
        !hasLineOfSight(
          { x: from.x, y: from.y, z: from.z },
          { x: to.x, y: to.y, z: to.z },
          this.acousticsBlocks,
          [],
          this.acousticsGrid
        );
      this.spatialEngine.initResonance(this.ctx, this.effectsGain ?? this.masterGain ?? undefined);

      // Pre-allocate a single shared 2.0s white noise buffer for zero-allocation audio synthesis
      const noiseRate = this.ctx.sampleRate;
      const noiseLength = Math.floor(noiseRate * 2.0);
      this.sharedNoiseBuffer = this.ctx.createBuffer(1, noiseLength, noiseRate);
      const noiseData = this.sharedNoiseBuffer.getChannelData(0);
      for (let i = 0; i < noiseLength; i++) {
        noiseData[i] = Math.random() * 2 - 1;
      }

      // Decode any prefetched MP3 samples now that AudioContext is initialized after user interaction
      for (const url of this.rawSampleCache.keys()) {
        void this.decodeCachedSample(url);
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  /**
   * Adjusts acoustic reverb tail based on player location (enclosed indoor tunnels vs open courtyard)
   */
  public setIndoorZone(isIndoor: boolean): void {
    if (this.ctx && this.reverbGain) {
      this.reverbGain.gain.setTargetAtTime(isIndoor ? 0.38 : 0.05, this.ctx.currentTime, 0.12);
    }
  }

  public setAcousticCalloutZone(callout: string): void {
    const profile = classifyCalloutAcousticZone(callout);
    this.spatialEngine.setRoomZone(callout);
    if (this.ctx && this.reverbGain) {
      const targetSend = Math.min(0.48, profile.shortSend + profile.longSend * 0.5);
      this.reverbGain.gain.setTargetAtTime(targetSend, this.ctx.currentTime, 0.16);
    }
  }

  public setMasterVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setValueAtTime(this.masterVolume, this.ctx.currentTime);
    }
    this.musicPlayer.setVolume(this.masterVolume, this.musicVolume);
  }

  public setEffectsVolume(vol: number): void {
    this.effectsVolume = Math.max(0, Math.min(1, vol));
    if (this.ctx && this.effectsGain) {
      this.effectsGain.gain.setValueAtTime(this.effectsVolume, this.ctx.currentTime);
    }
  }

  public setMusicVolume(vol: number): void {
    this.musicVolume = Math.max(0, Math.min(1, vol));
    if (this.ctx && this.musicGain) {
      this.musicGain.gain.setValueAtTime(this.musicVolume, this.ctx.currentTime);
    }
    this.musicPlayer.setVolume(this.masterVolume, this.musicVolume);
  }

  public playMusicCue(cue: MusicCueName | null): void {
    this.musicPlayer.play(cue);
  }

  public setMusicKit(kitId: string): void {
    this.musicPlayer.setMusicKit(kitId);
  }

  public async previewMusicKit(kitId: string): Promise<void> {
    await this.musicPlayer.previewKit(kitId);
  }

  public setMapAcoustics(blocks: MapBlockCollider[], spatialGrid?: SpatialGrid): void {
    this.acousticsBlocks = blocks;
    this.acousticsGrid = spatialGrid;
  }

  public async loadMapAcousticsBinary(url = '/cs2go-assets/audio/acoustics/dust2-pathing.bin.gz'): Promise<boolean> {
    if (this.nativeAcousticsLoaded) return true;
    try {
      const buf = await fetchGzipped(url);
      if (!buf) return false;
      this.spatialEngine.native = new NativeAcoustics(buf);
      this.spatialEngine.useNativeProbes = true;
      this.nativeAcousticsLoaded = true;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Synchronizes Web Audio 3D AudioListener with the camera transform every frame
   * and cleanly reaps expired spatial voice nodes without JS timer allocations.
   */
  public updateListener(camera: THREE.Camera): void {
    if (!this.ctx) return;

    const p = camera.position;
    camera.getWorldDirection(_listenerForward);
    const up = camera.up;

    const listener = this.ctx.listener;
    if (listener.positionX) {
      listener.positionX.setValueAtTime(p.x, this.ctx.currentTime);
      listener.positionY.setValueAtTime(p.y, this.ctx.currentTime);
      listener.positionZ.setValueAtTime(p.z, this.ctx.currentTime);
      listener.forwardX.setValueAtTime(_listenerForward.x, this.ctx.currentTime);
      listener.forwardY.setValueAtTime(_listenerForward.y, this.ctx.currentTime);
      listener.forwardZ.setValueAtTime(_listenerForward.z, this.ctx.currentTime);
      listener.upX.setValueAtTime(up.x, this.ctx.currentTime);
      listener.upY.setValueAtTime(up.y, this.ctx.currentTime);
      listener.upZ.setValueAtTime(up.z, this.ctx.currentTime);
    } else {
      listener.setPosition(p.x, p.y, p.z);
      listener.setOrientation(_listenerForward.x, _listenerForward.y, _listenerForward.z, up.x, up.y, up.z);
    }

    this.spatialEngine.setListenerPose(p, _listenerForward, up);
    this.spatialEngine.stepFrame(this.ctx, p);

    const now = this.ctx.currentTime;
    for (let i = this.activeSpatialVoices.length - 1; i >= 0; i--) {
      const v = this.activeSpatialVoices[i];
      if (now >= v.endTime) {
        this.activeSpatialVoices.splice(i, 1);
        v.unregister();
      }
    }
  }

  private getWallOcclusionFilter(
    sourcePos: THREE.Vector3,
    listenerPos: THREE.Vector3,
    blocks: MapBlockCollider[]
  ): { cutoffHz: number; gainReduction: number } {
    _occDir.subVectors(listenerPos, sourcePos);
    const dist = _occDir.length();
    if (dist < 0.1) return { cutoffHz: 20000, gainReduction: 1.0 };
    _occDir.divideScalar(dist);

    const ray = {
      origin: { x: sourcePos.x, y: sourcePos.y, z: sourcePos.z },
      direction: { x: _occDir.x, y: _occDir.y, z: _occDir.z },
    };

    let walls = 0;
    for (const b of blocks) {
      const res = intersectRayAABB(ray, b.minX, b.maxX, b.minY, b.maxY, b.minZ, b.maxZ);
      if (res.hit && res.tNear > 0.05 && res.tNear < dist - 0.05) {
        walls++;
        if (walls >= 2) break;
      }
    }

    if (walls === 0) return { cutoffHz: 20000, gainReduction: 1.0 };
    if (walls === 1) return { cutoffHz: 750, gainReduction: 0.55 };
    return { cutoffHz: 320, gainReduction: 0.25 };
  }

  /**
   * Creates an HRTF/equalpower spatial panner + occlusion filter node chain
   * with voice limiting and dynamic distance tiering.
   */
  private createSpatialRoute(
    worldPos: THREE.Vector3,
    listenerPos?: THREE.Vector3,
    blocks: MapBlockCollider[] = [],
    options: { protectedVoice?: boolean; range?: SoundRange } = {}
  ): { input: AudioNode; output: AudioNode } {
    this.initContext();
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    const dist = listenerPos ? worldPos.distanceTo(listenerPos) : 0;

    // Spatial Voice Budget: Cap active 3D voices at 20 while protecting critical tactical cues
    if (this.activeSpatialVoices.length >= 20) {
      let maxDist = -1;
      let maxIdx = -1;
      for (let i = 0; i < this.activeSpatialVoices.length; i++) {
        const candidate = this.activeSpatialVoices[i];
        if (candidate.protectedVoice) continue;
        if (candidate.dist > maxDist) {
          maxDist = candidate.dist;
          maxIdx = i;
        }
      }
      if (maxIdx < 0 && !options.protectedVoice) {
        return { input: this.effectsGain ?? this.masterGain!, output: this.effectsGain ?? this.masterGain! };
      }
      if (maxIdx >= 0) {
        const evicted = this.activeSpatialVoices.splice(maxIdx, 1)[0];
        evicted.unregister();
      }
    }

    const panner = ctx.createPanner();
    panner.panningModel = dist <= 28.0 ? 'HRTF' : 'equalpower';
    panner.distanceModel = 'inverse';
    const range = options.range ?? { refDistance: 3.0, maxDistance: 85.0 };
    panner.refDistance = range.refDistance;
    panner.maxDistance = range.maxDistance;
    panner.rolloffFactor = 1.15;
    panner.coneInnerAngle = 360;

    if (panner.positionX) {
      panner.positionX.setValueAtTime(worldPos.x, t);
      panner.positionY.setValueAtTime(worldPos.y, t);
      panner.positionZ.setValueAtTime(worldPos.z, t);
    } else {
      panner.setPosition(worldPos.x, worldPos.y, worldPos.z);
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';

    const occlusion = listenerPos
      ? this.getWallOcclusionFilter(worldPos, listenerPos, blocks)
      : { cutoffHz: 20000, gainReduction: 1.0 };

    filter.frequency.setValueAtTime(occlusion.cutoffHz, t);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(occlusion.gainReduction, t);

    const effectsOutput = this.effectsGain ?? this.masterGain!;
    filter.connect(gain);

    const resonanceSource = this.spatialEngine.isResonanceActive
      ? this.spatialEngine.createResonanceSource({
          position: [worldPos.x, worldPos.y, worldPos.z],
          minDistance: range.refDistance,
          maxDistance: range.maxDistance,
          rolloff: range.curve ? 'none' : 'logarithmic',
        })
      : null;

    if (resonanceSource) {
      gain.connect(resonanceSource.input);
    } else {
      gain.connect(panner);
      panner.connect(effectsOutput);
      this.spatialEngine.connectRoom(ctx, panner, effectsOutput);
    }

    const unregister = this.spatialEngine.registerVoice({
      position: worldPos.clone(),
      filter,
      gain,
      panner,
      nextCheck: 0,
      sourceProbe: this.spatialEngine.useNativeProbes
        ? (this.spatialEngine.native?.nearest(worldPos) ?? -1)
        : -1,
      range,
      protectedVoice: options.protectedVoice,
      resonanceSource,
    });

    const voiceEntry = {
      panner,
      gain,
      filter,
      dist,
      endTime: t + 3.5,
      protectedVoice: !!options.protectedVoice,
      unregister,
    };
    this.activeSpatialVoices.push(voiceEntry);

    return { input: filter, output: panner };
  }

  // --- Gunfire DSP ---
  public playGunshot(
    weaponType = 'garam-47',
    worldPos?: THREE.Vector3,
    listenerPos?: THREE.Vector3,
    blocks: MapBlockCollider[] = [],
    isSilenced = true
  ): void {
    this.initContext();
    if (!this.ctx) return;

    const destinationNode = worldPos
      ? this.createSpatialRoute(worldPos, listenerPos, blocks).input
      : this.masterGain!;

    const dist = worldPos && listenerPos ? worldPos.distanceTo(listenerPos) : 0;

    // 0. Prioritize cs2go-assets-v1 native .ogg weapon audio FIRST
    const cs2goSpec = CS2GO_WEAPON_AUDIO[weaponType];
    if (cs2goSpec) {
      const useDistant = dist > 28 && !!cs2goSpec.distant;
      const unsilencedOverride =
        !isSilenced && weaponType === 'vanguard-m4'
          ? '/audio/m4a1-1.ogg'
          : !isSilenced && weaponType === 'usp-s'
            ? '/audio/hkp2000-1.ogg'
            : undefined;
      const rel = useDistant
        ? cs2goSpec.distant!
        : unsilencedOverride ?? cs2goSpec.fire;
      const vol = useDistant ? 0.72 : isSilenced && (weaponType === 'vanguard-m4' || weaponType === 'usp-s') ? 0.72 : 0.84;
      if (this.playSamplePool(cs2goPool(rel), { volume: vol, destination: destinationNode, pitchJitter: 0.025 })) {
        return;
      }
    }

    // 1. Play authentic multi-variant CS2 local .wav weapon gunshot (close, distant, or unsilenced)
    const wavSpec = WEAPON_AUDIO_CATALOG[weaponType];
    if (wavSpec) {
      const useDistant = dist > 28 && wavSpec.distantShots && wavSpec.distantShots.length > 0;
      const useUnsilenced = !isSilenced && wavSpec.unsilencedShots && wavSpec.unsilencedShots.length > 0;
      const pool = useDistant
        ? wavSpec.distantShots!
        : useUnsilenced
          ? wavSpec.unsilencedShots!
          : wavSpec.shots;
      const vol = useDistant
        ? (wavSpec.distantVolume ?? wavSpec.volume * 0.85)
        : useUnsilenced
          ? (wavSpec.unsilencedVolume ?? wavSpec.volume)
          : wavSpec.volume;

      if (this.playSamplePool(pool, { volume: vol, destination: destinationNode, pitchJitter: 0.025 })) {
        return;
      }
    }

    // 2. When M4A1-S or USP-S has its suppressor detached, synthesize crisp unsilenced report while decoding
    if (!isSilenced && (weaponType === 'vanguard-m4' || weaponType === 'usp-s') && this.sharedNoiseBuffer) {
      if (ProceduralAudioCS16.playWeaponSynth(this.ctx, destinationNode, this.sharedNoiseBuffer, weaponType, false)) {
        return;
      }
    }

    // 3. Fallback to bundled MP3 sample if already decoded
    const sample = WEAPON_SAMPLE_MAP[weaponType];
    if (sample && this.playCachedBuffer(sample.url, sample.volume, destinationNode)) {
      return;
    }

    // 4. Fallback procedural synth while .wav decodes
    if (
      this.sharedNoiseBuffer &&
      ProceduralAudioCS16.playWeaponSynth(this.ctx, destinationNode, this.sharedNoiseBuffer, weaponType, isSilenced)
    ) {
      return;
    }

    const t = this.ctx.currentTime;
    const isSuppressed = weaponType === 'vanguard-m4' || weaponType === 'usp-s';
    const isUSPS = weaponType === 'usp-s';
    const isGlock = weaponType === 'glock-18';
    const isMP9 = weaponType === 'mp9';
    const isM4A4 = weaponType === 'm4a4';
    const isAWP = weaponType === 'sovereign-awp';
    const isDeagle = weaponType === 'desert-eagle';

    // 1. Sub-bass punch oscillator
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();

    osc.type = isAWP ? 'sawtooth' : isMP9 ? 'square' : 'triangle';
    const startFreq = isAWP
      ? 180
      : isDeagle
        ? 150
        : isUSPS
          ? 110
          : isSuppressed
            ? 90
            : isMP9
              ? 165
              : isGlock
                ? 175
                : isM4A4
                  ? 145
                  : 130;
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + (isAWP ? 0.25 : isMP9 ? 0.055 : isGlock ? 0.065 : 0.09));

    const peakGain = isAWP
      ? 1.0
      : isDeagle
        ? 0.9
        : isUSPS
          ? 0.28
          : isSuppressed
            ? 0.35
            : isMP9
              ? 0.56
              : isGlock
                ? 0.52
                : isM4A4
                  ? 0.78
                  : 0.8;
    const oscDecay = isAWP ? 0.28 : isUSPS ? 0.07 : isMP9 ? 0.08 : isGlock ? 0.095 : 0.16;
    oscGain.gain.setValueAtTime(peakGain, t);
    oscGain.gain.exponentialRampToValueAtTime(0.001, t + oscDecay);

    osc.connect(oscGain);
    oscGain.connect(destinationNode);
    osc.start(t);
    osc.stop(t + oscDecay);

    // 2. High-frequency gunpowder blast & crack (Zero-allocation via shared noise buffer)
    const dur = isAWP ? 0.35 : isUSPS ? 0.032 : isSuppressed ? 0.04 : isMP9 ? 0.075 : isGlock ? 0.085 : 0.14;
    const whiteNoise = this.ctx.createBufferSource();
    if (this.sharedNoiseBuffer) {
      whiteNoise.buffer = this.sharedNoiseBuffer;
    } else {
      const bufferSize = Math.floor(this.ctx.sampleRate * dur);
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      whiteNoise.buffer = noiseBuffer;
    }

    const filter = this.ctx.createBiquadFilter();
    filter.type = isAWP ? 'lowpass' : 'bandpass';
    filter.frequency.setValueAtTime(
      isUSPS ? 1150 : isSuppressed ? 700 : isAWP ? 2600 : isMP9 ? 2350 : isGlock ? 2200 : isM4A4 ? 2100 : 1800,
      t
    );
    filter.Q.setValueAtTime(isAWP ? 1.2 : isUSPS ? 3.2 : 2.5, t);

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(isAWP ? 0.9 : peakGain * 0.8, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    whiteNoise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(destinationNode);

    const offset = Math.random() * Math.max(0, 2.0 - dur);
    whiteNoise.start(t, offset);
    whiteNoise.stop(t + dur);

    // 3. Crisp mechanical hammer / bolt-carrier slap transient
    const clickOsc = this.ctx.createOscillator();
    const clickGain = this.ctx.createGain();
    clickOsc.type = 'square';
    clickOsc.frequency.setValueAtTime(
      isUSPS ? 1900 : isSuppressed ? 1600 : isAWP ? 4200 : isMP9 ? 3800 : isM4A4 ? 3600 : 3400,
      t
    );
    clickOsc.frequency.exponentialRampToValueAtTime(380, t + 0.024);
    clickGain.gain.setValueAtTime(isSuppressed ? 0.16 : isMP9 || isGlock ? 0.34 : 0.48, t);
    clickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
    clickOsc.connect(clickGain);
    clickGain.connect(destinationNode);
    clickOsc.start(t);
    clickOsc.stop(t + 0.028);

    // 4. Outdoor supersonic canyon crack tail for unsuppressed high-caliber rifles
    if (!isSuppressed && !isGlock && this.sharedNoiseBuffer) {
      const tail = this.ctx.createBufferSource();
      tail.buffer = this.sharedNoiseBuffer;
      const tailFilter = this.ctx.createBiquadFilter();
      tailFilter.type = 'bandpass';
      tailFilter.frequency.setValueAtTime(isAWP ? 950 : isMP9 ? 1600 : 1250, t + 0.03);
      tailFilter.frequency.exponentialRampToValueAtTime(320, t + (isAWP ? 0.52 : isMP9 ? 0.18 : 0.28));
      tailFilter.Q.setValueAtTime(1.4, t + 0.03);
      const tailGain = this.ctx.createGain();
      tailGain.gain.setValueAtTime(isAWP ? 0.36 : isMP9 ? 0.14 : 0.22, t + 0.025);
      tailGain.gain.exponentialRampToValueAtTime(0.001, t + (isAWP ? 0.54 : isMP9 ? 0.19 : 0.30));
      tail.connect(tailFilter);
      tailFilter.connect(tailGain);
      tailGain.connect(destinationNode);
      tail.start(t + 0.025, Math.random() * 1.2);
      tail.stop(t + (isAWP ? 0.54 : isMP9 ? 0.19 : 0.30));
    }
  }

  // --- Tactical Foley Suite ---
  public playFootstep(surface: SurfaceMaterialType = 'CONCRETE', worldPos?: THREE.Vector3, listenerPos?: THREE.Vector3, blocks: MapBlockCollider[] = []): void {
    this.initContext();
    if (!this.ctx) return;

    const t = this.ctx.currentTime;
    const destinationNode = worldPos
      ? this.createSpatialRoute(worldPos, listenerPos, blocks).input
      : this.masterGain!;

    const cs2goFootPool = cs2goPool(
      surface === 'DIRT' || surface === 'SNOW'
        ? CS2GO_SOURCE_AUDIO.stepSand
        : CS2GO_SOURCE_AUDIO.stepConcrete
    );
    if (
      this.playSamplePool(cs2goFootPool, {
        volume: worldPos ? 0.54 : 0.36,
        destination: destinationNode,
        pitchJitter: 0.045,
      })
    ) {
      return;
    }

    const footPool = FOOTSTEP_AUDIO_POOLS[surface] || FOOTSTEP_AUDIO_POOLS.CONCRETE;
    if (
      this.playSamplePool(footPool, {
        volume: worldPos ? 0.56 : 0.36,
        destination: destinationNode,
        pitchJitter: 0.045,
      })
    ) {
      // Subtle CS2 low-end step weight + tactical suit/gear rustle layer
      this.playSamplePool(EXTENDED_FOOTSTEP_POOLS.bassLayer, {
        volume: worldPos ? 0.16 : 0.10,
        destination: destinationNode,
        pitchJitter: 0.04,
      });
      const suitPool =
        settingsStore.settings.faction === 'Syndicate'
          ? EXTENDED_FOOTSTEP_POOLS.suitT
          : EXTENDED_FOOTSTEP_POOLS.suitCT;
      this.playSamplePool(suitPool, {
        volume: worldPos ? 0.14 : 0.09,
        destination: destinationNode,
        pitchJitter: 0.05,
      });
      return;
    }

    if (this.sharedNoiseBuffer) {
      ProceduralAudioCS16.playSurfaceFootstep(this.ctx, destinationNode, this.sharedNoiseBuffer, surface);
      return;
    }

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    if (surface === 'METAL_SHEET') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, t);
      osc.frequency.exponentialRampToValueAtTime(140, t + 0.08);
      gain.gain.setValueAtTime(0.35, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    } else if (surface === 'WOOD_THIN') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160, t);
      osc.frequency.exponentialRampToValueAtTime(50, t + 0.06);
      gain.gain.setValueAtTime(0.4, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    } else {
      // CONCRETE (Crisp low thud)
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(110, t);
      osc.frequency.exponentialRampToValueAtTime(35, t + 0.05);
      gain.gain.setValueAtTime(0.3, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    }

    osc.connect(gain);
    gain.connect(destinationNode);
    osc.start(t);
    osc.stop(t + 0.12);

    // Subtle limestone gravel / boot tread friction transient
    if (this.sharedNoiseBuffer) {
      const grit = this.ctx.createBufferSource();
      grit.buffer = this.sharedNoiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(
        surface === 'METAL_SHEET' ? 2400 : surface === 'WOOD_THIN' ? 1150 : 1750,
        t
      );
      filter.Q.setValueAtTime(2.6, t);
      const gGain = this.ctx.createGain();
      gGain.gain.setValueAtTime(0.085, t);
      gGain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      grit.connect(filter);
      filter.connect(gGain);
      gGain.connect(destinationNode);
      grit.start(t, Math.random() * 1.6);
      grit.stop(t + 0.055);
    }
  }

  public cancelReloadAudio(): void {
    if (this.activeReloadNodes.length > 0) {
      for (const node of this.activeReloadNodes) {
        try {
          node.osc.stop();
          node.osc.disconnect();
          node.gain.disconnect();
        } catch {}
      }
      this.activeReloadNodes = [];
    }
    if (this.activeReloadBuffers.length > 0) {
      for (const entry of this.activeReloadBuffers) {
        try {
          entry.src.stop();
          entry.src.disconnect();
          entry.gain.disconnect();
        } catch {}
      }
      this.activeReloadBuffers = [];
    }
  }

  public playReload(isEmpty = false, weaponId?: string): void {
    this.cancelReloadAudio();
    this.initContext();
    const cs2goSpec = weaponId ? CS2GO_WEAPON_AUDIO[weaponId] : undefined;
    if (cs2goSpec) {
      const playedOut = cs2goSpec.clipout
        ? this.playSamplePool(cs2goPool(cs2goSpec.clipout), {
            volume: 0.54,
            delaySeconds: 0.0,
            pitchJitter: 0.015,
            trackReload: true,
          })
        : false;
      const playedIn = cs2goSpec.clipin
        ? this.playSamplePool(cs2goPool(cs2goSpec.clipin), {
            volume: 0.58,
            delaySeconds: 0.48,
            pitchJitter: 0.015,
            trackReload: true,
          })
        : false;
      const playedBolt =
        isEmpty && cs2goSpec.bolt
          ? this.playSamplePool(cs2goPool(cs2goSpec.bolt), {
              volume: 0.56,
              delaySeconds: 0.96,
              pitchJitter: 0.015,
              trackReload: true,
            })
          : false;
      if (playedOut || playedIn || playedBolt) {
        if (!playedOut && cs2goSpec.clipout) this.playMagOut();
        if (!playedIn && cs2goSpec.clipin) this.playMagIn(0.45);
        if (isEmpty && !playedBolt) this.playBoltRack(0.95);
        return;
      }
    }
    const spec = weaponId ? WEAPON_AUDIO_CATALOG[weaponId] : undefined;
    if (spec) {
      const playedOut = this.playSamplePool(spec.clipOut, {
        volume: 0.54,
        delaySeconds: 0.0,
        pitchJitter: 0.015,
        trackReload: true,
      });
      const playedIn = this.playSamplePool(spec.clipIn, {
        volume: 0.58,
        delaySeconds: 0.48,
        pitchJitter: 0.015,
        trackReload: true,
      });
      if (spec.clipHit?.length) {
        this.playSamplePool(spec.clipHit, {
          volume: 0.44,
          delaySeconds: 0.34,
          pitchJitter: 0.02,
          trackReload: true,
        });
      }
      if (isEmpty && spec.boltRack) {
        const playedBolt = this.playSamplePool(spec.boltRack, {
          volume: 0.56,
          delaySeconds: 0.96,
          pitchJitter: 0.015,
          trackReload: true,
        });
        if (!playedBolt) this.playBoltRack(0.95);
      }
      if (!playedOut) this.playMagOut();
      if (!playedIn) this.playMagIn(0.45);
      return;
    }

    this.playMagOut();
    this.playMagIn(0.45);
    if (isEmpty) {
      this.playBoltRack(0.95);
    }
  }

  public playWeaponDraw(weaponId: string): void {
    this.preloadWeaponAudio(weaponId);
    if (weaponId === 'garam-karambit') {
      this.playKnifeDraw();
      return;
    }
    this.initContext();
    if (weaponId === 'smoke-grenade') {
      if (this.playSamplePool([getCs2goUtilityAudioUrl('smoke', 'draw')], { volume: 0.48, pitchJitter: 0.02 })) return;
      this.playSamplePool(TACTICAL_AUDIO_POOLS.smokeDraw, { volume: 0.48, pitchJitter: 0.02 });
      return;
    }
    if (weaponId === 'flashbang') {
      if (this.playSamplePool([getCs2goUtilityAudioUrl('flash', 'draw')], { volume: 0.48, pitchJitter: 0.02 })) return;
      this.playSamplePool(TACTICAL_AUDIO_POOLS.flashDraw, { volume: 0.48, pitchJitter: 0.02 });
      return;
    }
    if (weaponId === 'he-grenade') {
      if (this.playSamplePool([getCs2goUtilityAudioUrl('he', 'draw')], { volume: 0.48, pitchJitter: 0.02 })) return;
      this.playSamplePool(TACTICAL_AUDIO_POOLS.heDraw, { volume: 0.48, pitchJitter: 0.02 });
      return;
    }
    if (weaponId === 'molotov') {
      if (this.playSamplePool([getCs2goUtilityAudioUrl('molotov', 'draw')], { volume: 0.48, pitchJitter: 0.02 })) return;
      this.playSamplePool(TACTICAL_AUDIO_POOLS.molotovDraw, { volume: 0.48, pitchJitter: 0.02 });
      return;
    }
    if (weaponId === 'incendiary') {
      if (this.playSamplePool([getCs2goUtilityAudioUrl('incendiary', 'draw')], { volume: 0.48, pitchJitter: 0.02 })) return;
      this.playSamplePool(TACTICAL_AUDIO_POOLS.incDraw, { volume: 0.48, pitchJitter: 0.02 });
      return;
    }
    if (weaponId === 'decoy') {
      if (this.playSamplePool([getCs2goUtilityAudioUrl('decoy', 'draw')], { volume: 0.48, pitchJitter: 0.02 })) return;
      this.playSamplePool(TACTICAL_AUDIO_POOLS.decoyDraw, { volume: 0.48, pitchJitter: 0.02 });
      return;
    }
    if (weaponId === 'pulse-core') {
      if (this.playSamplePool(cs2goPool(CS2GO_SOURCE_AUDIO.bombDraw), { volume: 0.50, pitchJitter: 0.01 })) return;
      this.playSamplePool(TACTICAL_AUDIO_POOLS.c4Draw, { volume: 0.50, pitchJitter: 0.01 });
      return;
    }
    const cs2goSpec = CS2GO_WEAPON_AUDIO[weaponId];
    if (cs2goSpec?.draw && this.playSamplePool(cs2goPool(cs2goSpec.draw), { volume: 0.46, pitchJitter: 0.02 })) {
      return;
    }
    const spec = WEAPON_AUDIO_CATALOG[weaponId];
    if (spec?.draw?.length) {
      this.playSamplePool(spec.draw, { volume: 0.46, pitchJitter: 0.02 });
    }
  }

  public playWeaponInspect(weaponId: string): void {
    this.initContext();
    if (weaponId === 'garam-karambit') {
      const fam = getKutuzaKnifeSpec(settingsStore.settings.preferredKnifeId).audioFamily;
      const set = KNIFE_AUDIO_FAMILIES[fam] ?? KNIFE_AUDIO_FAMILIES.default;
      this.playSamplePool(set.inspect, { volume: 0.54, pitchJitter: 0.02 });
      return;
    }
    const spec = WEAPON_AUDIO_CATALOG[weaponId];
    if (spec?.inspectFx?.length) {
      this.playSamplePool(spec.inspectFx, { volume: 0.52, pitchJitter: 0.02 });
    }
  }

  public playFireModeSwitch(): void {
    this.initContext();
    this.playSamplePool(TACTICAL_AUDIO_POOLS.fireModeSwitch, { volume: 0.48, pitchJitter: 0.02 });
  }

  public playScopeZoom(isZoomIn: boolean, weaponId?: string): void {
    this.initContext();
    const cs2goZoom = (weaponId ? CS2GO_WEAPON_AUDIO[weaponId]?.zoom : undefined) ?? CS2GO_SOURCE_AUDIO.zoom;
    if (this.playSamplePool(cs2goPool(cs2goZoom), { volume: 0.48, pitchJitter: 0.01 })) {
      return;
    }
    const spec = weaponId ? WEAPON_AUDIO_CATALOG[weaponId] : WEAPON_AUDIO_CATALOG['sovereign-awp'];
    const pool = isZoomIn
      ? (spec?.zoomIn ?? WEAPON_AUDIO_CATALOG['sovereign-awp'].zoomIn)
      : (spec?.zoomOut ?? WEAPON_AUDIO_CATALOG['sovereign-awp'].zoomOut);
    this.playSamplePool(pool, { volume: 0.48, pitchJitter: 0.01 });
  }

  private registerReloadNode(osc: OscillatorNode, gain: GainNode): void {
    const entry = { osc, gain };
    this.activeReloadNodes.push(entry);
    osc.onended = () => {
      const idx = this.activeReloadNodes.indexOf(entry);
      if (idx !== -1) this.activeReloadNodes.splice(idx, 1);
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {}
    };
  }

  public playMagOut(): void {
    this.initContext();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(145, t + 0.085);
    gain.gain.setValueAtTime(0.32, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    this.registerReloadNode(osc, gain);
    osc.start(t);
    osc.stop(t + 0.095);

    // Metallic magazine catch latch click
    const latch = this.ctx.createOscillator();
    const lGain = this.ctx.createGain();
    latch.type = 'square';
    latch.frequency.setValueAtTime(2150, t);
    latch.frequency.exponentialRampToValueAtTime(720, t + 0.025);
    lGain.gain.setValueAtTime(0.14, t);
    lGain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    latch.connect(lGain);
    lGain.connect(this.masterGain!);
    this.registerReloadNode(latch, lGain);
    latch.start(t);
    latch.stop(t + 0.03);
  }

  public playMagIn(delaySeconds = 0): void {
    this.initContext();
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delaySeconds;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(195, t);
    osc.frequency.exponentialRampToValueAtTime(58, t + 0.12);
    gain.gain.setValueAtTime(0.46, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    this.registerReloadNode(osc, gain);
    osc.start(t);
    osc.stop(t + 0.14);

    // Crisp magazine lock-in snap
    const snap = this.ctx.createOscillator();
    const sGain = this.ctx.createGain();
    snap.type = 'triangle';
    snap.frequency.setValueAtTime(1680, t + 0.035);
    snap.frequency.exponentialRampToValueAtTime(540, t + 0.075);
    sGain.gain.setValueAtTime(0.22, t + 0.035);
    sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    snap.connect(sGain);
    sGain.connect(this.masterGain!);
    this.registerReloadNode(snap, sGain);
    snap.start(t + 0.035);
    snap.stop(t + 0.08);
  }

  public playBoltRack(delaySeconds = 0): void {
    this.initContext();
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delaySeconds;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(680, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.075);
    gain.gain.setValueAtTime(0.36, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    this.registerReloadNode(osc, gain);
    osc.start(t);
    osc.stop(t + 0.085);

    // Bolt carrier forward return slam
    const slam = this.ctx.createOscillator();
    const slGain = this.ctx.createGain();
    slam.type = 'square';
    slam.frequency.setValueAtTime(1420, t + 0.085);
    slam.frequency.exponentialRampToValueAtTime(310, t + 0.145);
    slGain.gain.setValueAtTime(0.28, t + 0.085);
    slGain.gain.exponentialRampToValueAtTime(0.001, t + 0.155);
    slam.connect(slGain);
    slGain.connect(this.masterGain!);
    this.registerReloadNode(slam, slGain);
    slam.start(t + 0.085);
    slam.stop(t + 0.155);
  }

  public playBodyHitCrunch(
    worldPos?: THREE.Vector3,
    listenerPos?: THREE.Vector3,
    blocks: MapBlockCollider[] = [],
    hasArmor = true
  ): void {
    this.initContext();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const dest = worldPos
      ? this.createSpatialRoute(worldPos, listenerPos, blocks, {
          protectedVoice: true,
          range: { refDistance: 4.5, maxDistance: 120, occlusionMix: 0.35 },
        }).input
      : this.masterGain!;

    if (this.playSamplePool(cs2goPool(CS2GO_SOURCE_AUDIO.hit), { volume: 0.62, destination: dest, pitchJitter: 0.04 })) {
      return;
    }
    const hitPool = hasArmor ? TACTICAL_AUDIO_POOLS.bodyHitKevlar : TACTICAL_AUDIO_POOLS.bodyHitFlesh;
    if (this.playSamplePool(hitPool, { volume: 0.62, destination: dest, pitchJitter: 0.04 })) {
      return;
    }

    // Low fleshy impact thump
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.08);
    oscGain.gain.setValueAtTime(0.55, t);
    oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(oscGain);
    oscGain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.09);

    // Kevlar crunch grit
    const noise = this.ctx.createBufferSource();
    if (this.sharedNoiseBuffer) {
      noise.buffer = this.sharedNoiseBuffer;
    }
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(950, t);
    filter.Q.setValueAtTime(3.0, t);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.3, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(dest);
    noise.start(t, Math.random() * 1.5);
    noise.stop(t + 0.07);
  }

  public playDryFire(weaponId?: string): void {
    this.initContext();
    if (!this.ctx) return;
    const isPistol = weaponId ? !!WEAPON_AUDIO_CATALOG[weaponId]?.isPistol : false;
    const pool = isPistol ? TACTICAL_AUDIO_POOLS.dryFirePistol : TACTICAL_AUDIO_POOLS.dryFireRifle;
    if (this.playSamplePool(pool, { volume: 0.48, pitchJitter: 0.02 })) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(800, t);
    osc.frequency.exponentialRampToValueAtTime(300, t + 0.03);
    gain.gain.setValueAtTime(0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.04);
  }

  public playHeadshotDink(hasHelmet = true): void {
    this.initContext();
    if (!this.ctx) return;
    if (this.playSamplePool(cs2goPool(CS2GO_SOURCE_AUDIO.headshot), { volume: 0.78, pitchJitter: 0.025 })) return;
    const hsPool = hasHelmet ? TACTICAL_AUDIO_POOLS.headshotArmor : TACTICAL_AUDIO_POOLS.headshotNoArmor;
    if (this.playSamplePool(hsPool, { volume: 0.78, pitchJitter: 0.025 })) return;
    if (this.playCachedBuffer('/audio/headshot_dink.mp3', 0.82)) return;
    const t = this.ctx.currentTime;

    // Dual-harmonic CS2 metallic helmet dink + crunch confirm
    const freqs = [2850, 4420];
    for (let i = 0; i < freqs.length; i++) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freqs[i], t);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.48, t + 0.16);
      gain.gain.setValueAtTime(i === 0 ? 0.52 : 0.34, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.21);
    }
  }

  /**
   * CS2 ascending harmonic kill chime scaling across round kills 1..5,
   * with a crisp upper shimmer on headshot eliminations.
   */
  public playKillChime(killIndex: number, isHeadshot: boolean): void {
    this.initContext();
    if (!this.ctx || !this.masterGain) return;
    this.playSamplePool(TACTICAL_AUDIO_POOLS.killConfirm, { volume: 0.42, pitchJitter: 0.02 });
    const t = this.ctx.currentTime;
    const scaleHz = [523.25, 659.25, 783.99, 987.77, 1174.66];
    const idx = Math.max(0, Math.min(scaleHz.length - 1, Math.round(killIndex) - 1));
    const baseFreq = scaleHz[idx];

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.02, t + 0.16);
    gain.gain.setValueAtTime(0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.23);

    if (isHeadshot) {
      const shimmer = this.ctx.createOscillator();
      const sGain = this.ctx.createGain();
      shimmer.type = 'triangle';
      shimmer.frequency.setValueAtTime(baseFreq * 2.0, t + 0.025);
      shimmer.frequency.exponentialRampToValueAtTime(baseFreq * 2.5, t + 0.19);
      sGain.gain.setValueAtTime(0.14, t + 0.025);
      sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      shimmer.connect(sGain);
      sGain.connect(this.masterGain);
      shimmer.start(t + 0.025);
      shimmer.stop(t + 0.25);
    }
  }

  public playShellClink(delaySeconds = 0.42, isShotgun = false): void {
    this.initContext();
    if (!this.ctx || !this.masterGain) return;
    const pool = isShotgun ? TACTICAL_AUDIO_POOLS.shotgunShellClink : TACTICAL_AUDIO_POOLS.shellClink;
    if (this.playSamplePool(pool, { volume: 0.24, delaySeconds, pitchJitter: 0.06 })) {
      return;
    }
    const t = this.ctx.currentTime + delaySeconds;
    const baseFreq = 5200 + Math.random() * 1400;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.72, t + 0.045);
    gain.gain.setValueAtTime(0.055, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.05);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  public playSurfaceImpact(
    surface: SurfaceMaterialType,
    worldPos?: THREE.Vector3,
    listenerPos?: THREE.Vector3,
    blocks: MapBlockCollider[] = []
  ): void {
    this.initContext();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const dest = worldPos
      ? this.createSpatialRoute(worldPos, listenerPos, blocks, {
          protectedVoice: true,
          range: { refDistance: 4.5, maxDistance: 120, occlusionMix: 0.35 },
        }).input
      : this.masterGain!;

    if (surface === 'METAL_SHEET' || surface === 'CONCRETE') {
      if (
        this.playSamplePool(TACTICAL_AUDIO_POOLS.ricochet, {
          volume: surface === 'METAL_SHEET' ? 0.34 : 0.22,
          destination: dest,
          pitchJitter: 0.08,
        })
      ) {
        return;
      }
    }

    if (surface === 'METAL_SHEET') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(2100 + Math.random() * 700, t);
      osc.frequency.exponentialRampToValueAtTime(680, t + 0.11);
      gain.gain.setValueAtTime(0.24, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.12);
      return;
    }

    if (this.sharedNoiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.sharedNoiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(surface === 'WOOD_THIN' ? 780 : 1450, t);
      filter.Q.setValueAtTime(surface === 'WOOD_THIN' ? 2.4 : 1.6, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      src.start(t, Math.random() * 1.5);
      src.stop(t + 0.065);
    }
  }

  public playKnifeSlash(isHeavyStab = false): void {
    this.initContext();
    if (!this.ctx) return;
    const cs2goKnife = isHeavyStab ? CS2GO_SOURCE_AUDIO.knifeStab : CS2GO_SOURCE_AUDIO.knifeSwing;
    if (this.playSamplePool(cs2goPool(cs2goKnife), { volume: 0.56, pitchJitter: 0.04 })) return;
    const fam = getKutuzaKnifeSpec(settingsStore.settings.preferredKnifeId).audioFamily;
    const famSet = KNIFE_AUDIO_FAMILIES[fam];
    const pool = isHeavyStab
      ? (famSet?.attack?.length ? famSet.attack : TACTICAL_AUDIO_POOLS.knifeStab)
      : (famSet?.attack?.length ? famSet.attack : TACTICAL_AUDIO_POOLS.knifeSlash);
    if (this.playSamplePool(pool, { volume: 0.56, pitchJitter: 0.04 })) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, t);
    osc.frequency.exponentialRampToValueAtTime(220, t + 0.095);
    gain.gain.setValueAtTime(0.32, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.105);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.105);

    // High-velocity Karambit blade air-whip + subtle steel ring
    if (this.sharedNoiseBuffer) {
      const whip = this.ctx.createBufferSource();
      whip.buffer = this.sharedNoiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2650, t);
      filter.frequency.exponentialRampToValueAtTime(920, t + 0.11);
      filter.Q.setValueAtTime(3.2, t);
      const wGain = this.ctx.createGain();
      wGain.gain.setValueAtTime(0.24, t);
      wGain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      whip.connect(filter);
      filter.connect(wGain);
      wGain.connect(this.masterGain!);
      whip.start(t, Math.random() * 1.5);
      whip.stop(t + 0.12);
    }
  }

  public playBombBeep(
    worldPos?: THREE.Vector3,
    listenerPos?: THREE.Vector3,
    blocks: MapBlockCollider[] = [],
    isUrgent = false,
    bombSite: 'A' | 'B' = 'A'
  ): void {
    this.initContext();
    if (!this.ctx) return;
    const dest = worldPos
      ? this.createSpatialRoute(worldPos, listenerPos, blocks, {
          protectedVoice: true,
          range: { refDistance: 4.5, maxDistance: 120, occlusionMix: 0.35 },
        }).input
      : this.masterGain!;
    // Authentic CS2 Site A (higher crisp 1.0x pitch) vs Site B (lower 0.74x deeper pulse)
    const siteRate = bombSite === 'B' ? 0.74 : 1.0;
    const cs2goBeep = isUrgent ? CS2GO_SOURCE_AUDIO.bombBeepFast : CS2GO_SOURCE_AUDIO.bombBeep;
    if (
      this.playSamplePool(cs2goPool(cs2goBeep), {
        volume: 0.58,
        destination: dest,
        pitchJitter: 0,
        playbackRate: siteRate,
      })
    )
      return;
    const beepPool = isUrgent ? TACTICAL_AUDIO_POOLS.c4BeepUrgent : TACTICAL_AUDIO_POOLS.c4Beep;
    if (
      this.playSamplePool(beepPool, {
        volume: 0.58,
        destination: dest,
        pitchJitter: 0,
        playbackRate: siteRate,
      })
    )
      return;
    if (this.playCachedBuffer('/audio/c4_beep.mp3', 0.58, dest, 0, siteRate)) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(bombSite === 'B' ? 1320 : 1820, t);
    gain.gain.setValueAtTime(0.4, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  /**
   * CS2 10-Second Bomb Defuse Threshold Warning Cue:
   * Signals that no-kit defusal (10.0s) is closing and only a Defuse Kit (5.0s) can succeed after this mark.
   */
  public playTenSecondBombWarning(): void {
    this.initContext();
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const dest = this.musicGain ?? this.masterGain;
    for (let i = 0; i < 2; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const start = t + i * 0.18;
      osc.frequency.setValueAtTime(i === 0 ? 587.33 : 880.0, start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.22, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.15);
      osc.connect(g);
      g.connect(dest);
      osc.start(start);
      osc.stop(start + 0.16);
    }
  }

  public playGrenadeExplosion(worldPos?: THREE.Vector3, listenerPos?: THREE.Vector3, blocks: MapBlockCollider[] = []): void {
    this.initContext();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const dest = worldPos
      ? this.createSpatialRoute(worldPos, listenerPos, blocks, {
          protectedVoice: true,
          range: { refDistance: 4.5, maxDistance: 120, occlusionMix: 0.35 },
        }).input
      : this.masterGain!;

    if (this.playSamplePool([getCs2goUtilityAudioUrl('he', 'explode')], { volume: 0.88, destination: dest, pitchJitter: 0.03 })) {
      return;
    }
    const dist = worldPos && listenerPos ? worldPos.distanceTo(listenerPos) : 0;
    const pool = dist > 28 ? TACTICAL_AUDIO_POOLS.heDistant : TACTICAL_AUDIO_POOLS.heDetonate;
    if (this.playSamplePool(pool, { volume: 0.88, destination: dest, pitchJitter: 0.03 })) {
      return;
    }

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(20, t + 0.6);
    gain.gain.setValueAtTime(1.0, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.7);
  }

  public playMolotovDetonate(
    worldPos?: THREE.Vector3,
    listenerPos?: THREE.Vector3,
    blocks: MapBlockCollider[] = [],
    isIncendiary = false
  ): void {
    this.initContext();
    if (!this.ctx) return;
    const dest = worldPos
      ? this.createSpatialRoute(worldPos, listenerPos, blocks, {
          protectedVoice: true,
          range: { refDistance: 4.5, maxDistance: 120, occlusionMix: 0.35 },
        }).input
      : this.masterGain!;
    if (
      this.playSamplePool([getCs2goUtilityAudioUrl(isIncendiary ? 'incendiary' : 'molotov', 'explode')], {
        volume: 0.78,
        destination: dest,
        pitchJitter: 0.03,
      })
    ) {
      return;
    }
    if (isIncendiary) {
      this.playSamplePool(TACTICAL_AUDIO_POOLS.molotovIgnite, { volume: 0.56, destination: dest, pitchJitter: 0.04 });
      if (this.playSamplePool(TACTICAL_AUDIO_POOLS.incDetonate, { volume: 0.78, destination: dest, pitchJitter: 0.03 })) {
        return;
      }
    } else {
      this.playSamplePool(TACTICAL_AUDIO_POOLS.molotovSmash, { volume: 0.62, destination: dest, pitchJitter: 0.04 });
      this.playSamplePool(TACTICAL_AUDIO_POOLS.molotovIgnite, { volume: 0.48, destination: dest, pitchJitter: 0.04 });
      if (this.playSamplePool(TACTICAL_AUDIO_POOLS.molotovDetonate, { volume: 0.78, destination: dest, pitchJitter: 0.03 })) {
        return;
      }
    }
    this.playGrenadeExplosion(worldPos, listenerPos, blocks);
  }

  public playMolotovExtinguish(
    worldPos?: THREE.Vector3,
    listenerPos?: THREE.Vector3,
    blocks: MapBlockCollider[] = []
  ): void {
    this.initContext();
    if (!this.ctx) return;
    const dest = worldPos
      ? this.createSpatialRoute(worldPos, listenerPos, blocks, {
          protectedVoice: true,
          range: { refDistance: 4.5, maxDistance: 120, occlusionMix: 0.35 },
        }).input
      : this.masterGain!;
    this.playSamplePool(TACTICAL_AUDIO_POOLS.molotovExtinguish, { volume: 0.74, destination: dest, pitchJitter: 0.02 });
  }

  public playGrenadeBounce(
    type: 'smoke-grenade' | 'flashbang' | 'he-grenade' | 'molotov' | 'incendiary' | 'decoy' = 'he-grenade',
    worldPos?: THREE.Vector3,
    listenerPos?: THREE.Vector3,
    blocks: MapBlockCollider[] = []
  ): void {
    this.initContext();
    if (!this.ctx) return;
    const dest = worldPos
      ? this.createSpatialRoute(worldPos, listenerPos, blocks, {
          protectedVoice: true,
          range: { refDistance: 4.5, maxDistance: 120, occlusionMix: 0.35 },
        }).input
      : this.masterGain!;
    const cs2goBounceKind =
      type === 'smoke-grenade'
        ? 'smoke'
        : type === 'flashbang'
          ? 'flash'
          : type === 'molotov'
            ? 'molotov'
            : type === 'incendiary'
              ? 'incendiary'
              : type === 'decoy'
                ? 'decoy'
                : 'he';
    if (
      this.playSamplePool([getCs2goUtilityAudioUrl(cs2goBounceKind, 'bounce')], {
        volume: 0.45,
        destination: dest,
        pitchJitter: 0.06,
      })
    ) {
      return;
    }
    const pool =
      type === 'smoke-grenade'
        ? TACTICAL_AUDIO_POOLS.smokeBounce
        : type === 'flashbang'
          ? TACTICAL_AUDIO_POOLS.flashBounce
          : type === 'incendiary'
            ? TACTICAL_AUDIO_POOLS.incBounce
            : TACTICAL_AUDIO_POOLS.heBounce;
    if (this.playSamplePool(pool, { volume: 0.45, destination: dest, pitchJitter: 0.06 })) {
      return;
    }
    this.playFootstep('CONCRETE', worldPos, listenerPos, blocks);
  }

  public playGrenadeThrow(type?: string): void {
    this.initContext();
    if (!this.ctx) return;
    const kind =
      type === 'smoke-grenade'
        ? 'smoke'
        : type === 'flashbang'
          ? 'flash'
          : type === 'molotov'
            ? 'molotov'
            : type === 'incendiary'
              ? 'incendiary'
              : type === 'decoy'
                ? 'decoy'
                : 'he';
    if (this.playSamplePool([getCs2goUtilityAudioUrl(kind, 'throw')], { volume: 0.52, pitchJitter: 0.04 })) {
      return;
    }
    const pool =
      type === 'incendiary'
        ? TACTICAL_AUDIO_POOLS.incThrow
        : type === 'decoy'
          ? TACTICAL_AUDIO_POOLS.decoyThrow
          : TACTICAL_AUDIO_POOLS.grenadeThrow;
    this.playSamplePool(pool, { volume: 0.52, pitchJitter: 0.04 });
  }

  public playLanding(surface: SurfaceMaterialType = 'CONCRETE', impactSpeed = 4.5): void {
    this.initContext();
    if (!this.ctx) return;
    const vol = Math.min(0.75, Math.max(0.28, impactSpeed * 0.09));
    if (this.playSamplePool(cs2goPool(CS2GO_SOURCE_AUDIO.land), { volume: vol, pitchJitter: 0.04 })) return;
    const pool = LANDING_AUDIO_POOLS[surface] || LANDING_AUDIO_POOLS.CONCRETE;
    this.playSamplePool(pool, { volume: vol, pitchJitter: 0.04 });
  }

  public playJumpLaunch(): void {
    this.initContext();
    if (!this.ctx) return;
    if (this.playSamplePool(cs2goPool(CS2GO_SOURCE_AUDIO.jump), { volume: 0.34, pitchJitter: 0.03 })) return;
    this.playSamplePool(EXTENDED_FOOTSTEP_POOLS.jumpLaunch, { volume: 0.34, pitchJitter: 0.03 });
  }

  public playZeusShot(hitTarget: boolean): void {
    this.initContext();
    if (!this.ctx) return;
    const spec = WEAPON_AUDIO_CATALOG['zeus-x27'];
    this.playSamplePool(spec.shots, { volume: 0.88, pitchJitter: 0.02 });
    if (hitTarget && spec.specialFx?.[0]) {
      this.playSamplePool([spec.specialFx[0]], { volume: 0.82, delaySeconds: 0.04, pitchJitter: 0.02 });
      this.playSamplePool(TACTICAL_AUDIO_POOLS.deathTaserMale, { volume: 0.65, delaySeconds: 0.06, pitchJitter: 0.03 });
    }
  }

  public playHealthshot(): void {
    this.initContext();
    if (!this.ctx) return;
    this.playSamplePool(TACTICAL_AUDIO_POOLS.respawn, { volume: 0.64, pitchJitter: 0.02 });
  }

  public playPlayerPain(isBurn = false): void {
    this.initContext();
    if (!this.ctx) return;
    if (this.playSamplePool(cs2goPool(CS2GO_SOURCE_AUDIO.damage), { volume: 0.52, pitchJitter: 0.04 })) return;
    const pool = isBurn ? TACTICAL_AUDIO_POOLS.burnDamage : TACTICAL_AUDIO_POOLS.painMale;
    this.playSamplePool(pool, { volume: 0.52, pitchJitter: 0.04 });
  }

  public playPlayerDeath(isTaser = false): void {
    this.initContext();
    if (!this.ctx) return;
    if (!isTaser && this.playSamplePool(cs2goPool(CS2GO_SOURCE_AUDIO.death), { volume: 0.62, pitchJitter: 0.03 })) return;
    const pool = isTaser ? TACTICAL_AUDIO_POOLS.deathTaserMale : TACTICAL_AUDIO_POOLS.deathMale;
    this.playSamplePool(pool, { volume: 0.62, pitchJitter: 0.03 });
  }

  public playC4Initiate(worldPos?: THREE.Vector3): void {
    this.initContext();
    const dest = worldPos ? this.createSpatialRoute(worldPos).input : this.masterGain ?? undefined;
    if (this.playSamplePool(cs2goPool(CS2GO_SOURCE_AUDIO.bombInitiate), { volume: 0.65, destination: dest, pitchJitter: 0 })) return;
    this.playSamplePool(['/audio/weapons/c4/c4_initiate.wav'], {
      volume: 0.65,
      destination: dest,
      pitchJitter: 0,
    });
  }

  public playC4KeyPress(stepIndex = 1, worldPos?: THREE.Vector3): void {
    this.initContext();
    const dest = worldPos ? this.createSpatialRoute(worldPos).input : this.masterGain ?? undefined;
    const cs2goKeys = CS2GO_SOURCE_AUDIO.bombKeys;
    const cs2goClip = cs2goKeys[Math.max(0, Math.min(cs2goKeys.length - 1, stepIndex - 1))];
    if (this.playSamplePool(cs2goPool(cs2goClip), { volume: 0.62, destination: dest, pitchJitter: 0.01 })) return;
    const pool = TACTICAL_AUDIO_POOLS.c4KeyPress;
    const clampedIdx = Math.max(0, Math.min(pool.length - 1, stepIndex - 1));
    const clip = pool[clampedIdx];
    this.playSamplePool([clip], {
      volume: 0.62,
      destination: dest,
      pitchJitter: 0.01,
    });
  }

  public playC4Click(worldPos?: THREE.Vector3): void {
    this.initContext();
    const dest = worldPos ? this.createSpatialRoute(worldPos).input : this.masterGain ?? undefined;
    if (this.playSamplePool(cs2goPool(CS2GO_SOURCE_AUDIO.uiClick), { volume: 0.64, destination: dest, pitchJitter: 0 })) return;
    this.playSamplePool(['/audio/weapons/c4/c4_click.wav'], {
      volume: 0.64,
      destination: dest,
      pitchJitter: 0,
    });
  }

  public playC4Plant(worldPos?: THREE.Vector3): void {
    this.initContext();
    const dest = worldPos ? this.createSpatialRoute(worldPos).input : this.masterGain ?? undefined;
    if (this.playSamplePool(cs2goPool(CS2GO_SOURCE_AUDIO.bombPlant), { volume: 0.68, destination: dest, pitchJitter: 0 })) return;
    this.playSamplePool(TACTICAL_AUDIO_POOLS.c4Plant, { volume: 0.68, destination: dest, pitchJitter: 0 });
  }

  public playC4DisarmStart(worldPos?: THREE.Vector3): void {
    this.initContext();
    const dest = worldPos ? this.createSpatialRoute(worldPos).input : this.masterGain ?? undefined;
    if (this.playSamplePool(cs2goPool(CS2GO_SOURCE_AUDIO.bombDefuseStart), { volume: 0.68, destination: dest, pitchJitter: 0 })) return;
    this.playSamplePool(TACTICAL_AUDIO_POOLS.c4DisarmStart, { volume: 0.68, destination: dest, pitchJitter: 0 });
  }

  public playC4DisarmFinish(worldPos?: THREE.Vector3): void {
    this.initContext();
    const dest = worldPos ? this.createSpatialRoute(worldPos).input : this.masterGain ?? undefined;
    if (this.playSamplePool(cs2goPool(CS2GO_SOURCE_AUDIO.bombDefuse), { volume: 0.72, destination: dest, pitchJitter: 0 })) return;
    this.playSamplePool(TACTICAL_AUDIO_POOLS.c4DisarmFinish, { volume: 0.72, destination: dest, pitchJitter: 0 });
  }

  public playC4Explode(worldPos?: THREE.Vector3): void {
    this.initContext();
    const dest = worldPos ? this.createSpatialRoute(worldPos).input : this.masterGain ?? undefined;
    if (this.playSamplePool(cs2goPool(CS2GO_SOURCE_AUDIO.bombExplode), { volume: 0.92, destination: dest, pitchJitter: 0 })) return;
    this.playSamplePool(TACTICAL_AUDIO_POOLS.c4Explode, { volume: 0.92, destination: dest, pitchJitter: 0 });
    this.playSamplePool(TACTICAL_AUDIO_POOLS.c4Debris, { volume: 0.55, destination: dest, delaySeconds: 0.35, pitchJitter: 0.04 });
  }

  public playSmokeDeploy(): void {
    this.initContext();
    if (!this.ctx) return;
    if (this.playSamplePool([getCs2goUtilityAudioUrl('smoke', 'explode')], { volume: 0.64, pitchJitter: 0.02 })) {
      return;
    }
    if (this.playSamplePool(TACTICAL_AUDIO_POOLS.smokeDeploy, { volume: 0.64, pitchJitter: 0.02 })) {
      return;
    }
    const t = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    if (this.sharedNoiseBuffer) {
      noise.buffer = this.sharedNoiseBuffer;
    } else {
      const bufferSize = Math.floor(this.ctx.sampleRate * 1.2);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      noise.buffer = buffer;
    }
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, t);
    filter.frequency.exponentialRampToValueAtTime(300, t + 1.2);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.5, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 1.2);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain!);
    const offset = Math.random() * Math.max(0, 2.0 - 1.2);
    noise.start(t, offset);
    noise.stop(t + 1.2);
  }

  public playFlashbangDetonate(): void {
    this.initContext();
    if (!this.ctx) return;
    if (this.playSamplePool([getCs2goUtilityAudioUrl('flash', 'explode')], { volume: 0.82, pitchJitter: 0.02 })) {
      return;
    }
    if (this.playSamplePool(TACTICAL_AUDIO_POOLS.flashDetonate, { volume: 0.82, pitchJitter: 0.02 })) {
      return;
    }
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(450, t);
    osc.frequency.exponentialRampToValueAtTime(80, t + 0.15);
    gain.gain.setValueAtTime(0.8, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.2);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.2);

    const ring = this.ctx.createOscillator();
    const ringGain = this.ctx.createGain();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(3400, t);
    ringGain.gain.setValueAtTime(0.35, t);
    ringGain.gain.exponentialRampToValueAtTime(0.001, t + 2.5);
    ring.connect(ringGain);
    ringGain.connect(this.masterGain!);
    ring.start(t);
    ring.stop(t + 2.5);
  }

  public playKnifeDraw(): void {
    this.initContext();
    const prefKnife = settingsStore.settings.preferredKnifeId;
    const cs2goDeploy = prefKnife === 'butterfly' ? CS2GO_SOURCE_AUDIO.butterflyDeploy : CS2GO_SOURCE_AUDIO.knifeDeploy;
    if (this.playSamplePool(cs2goPool(cs2goDeploy), { volume: 0.56, pitchJitter: 0.02 })) return;
    const fam = getKutuzaKnifeSpec(prefKnife).audioFamily;
    const famSet = KNIFE_AUDIO_FAMILIES[fam];
    if (famSet?.deploy?.length && this.playSamplePool(famSet.deploy, { volume: 0.56, pitchJitter: 0.02 })) return;
    if (this.playSamplePool(TACTICAL_AUDIO_POOLS.knifeDeploy, { volume: 0.56, pitchJitter: 0.02 })) return;
    if (this.playCachedBuffer('/audio/knife_draw.mp3', 0.6)) return;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    // Resonant metallic ring
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2200, t);
    osc.frequency.exponentialRampToValueAtTime(3200, t + 0.12);
    gain.gain.setValueAtTime(0.35, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);

    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.42);

    // Subtle blade-swish air friction (zero-allocation)
    const noise = this.ctx.createBufferSource();
    if (this.sharedNoiseBuffer) {
      noise.buffer = this.sharedNoiseBuffer;
    } else {
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.15);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      noise.buffer = buffer;
    }
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400, t);
    filter.Q.setValueAtTime(4.0, t);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.2, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain!);
    const offset = Math.random() * Math.max(0, 2.0 - 0.15);
    noise.start(t, offset);
    noise.stop(t + 0.15);
  }

  public playLowAmmoClick(): void {
    this.initContext();
    if (this.playSamplePool(TACTICAL_AUDIO_POOLS.lowAmmo, { volume: 0.48, pitchJitter: 0.02 })) return;
    if (this.playCachedBuffer('/audio/low_ammo_click.mp3', 0.5)) return;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2600, t);
    osc.frequency.exponentialRampToValueAtTime(1400, t + 0.035);

    gain.gain.setValueAtTime(0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);

    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.04);
  }

  public playBuyRejection(): void {
    this.initContext();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // Double error tone
    for (let i = 0; i < 2; i++) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, t + i * 0.08);

      gain.gain.setValueAtTime(0.2, t + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.08 + 0.05);

      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t + i * 0.08);
      osc.stop(t + i * 0.08 + 0.05);
    }
  }

  public playWeaponPickup(): void {
    this.initContext();
    if (!this.ctx) return;
    if (this.playSamplePool(TACTICAL_AUDIO_POOLS.weaponPickup, { volume: 0.44, pitchJitter: 0.03 })) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(800, t);
    osc.frequency.exponentialRampToValueAtTime(1400, t + 0.08);

    gain.gain.setValueAtTime(0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);

    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  /**
   * Tactical military headset radio squelch & chirp (clean-room Web Audio DSP)
   */
  public playRadioChirp(): void {
    this.initContext();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    // Dual-tone radio frequency handshake tone
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2400, t);
    osc.frequency.exponentialRampToValueAtTime(1600, t + 0.045);

    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);

    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.05);

    // Subtle radio static squelch click
    const noise = this.ctx.createBufferSource();
    if (this.sharedNoiseBuffer) {
      noise.buffer = this.sharedNoiseBuffer;
    }
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2800, t);
    filter.Q.setValueAtTime(3.5, t);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.12, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain!);
    noise.start(t, Math.random() * 1.5);
    noise.stop(t + 0.04);
  }

  public playGlassShatter(worldPos?: THREE.Vector3, listenerPos?: THREE.Vector3, blocks: MapBlockCollider[] = []): void {
    this.initContext();
    if (!this.ctx || !this.sharedNoiseBuffer) return;
    const dest = worldPos ? this.createSpatialRoute(worldPos, listenerPos, blocks).input : this.masterGain!;
    ProceduralAudioCS16.playGlassShatter(this.ctx, dest, this.sharedNoiseBuffer);
  }

  public playBulletWhiz(distMeters: number): void {
    this.initContext();
    if (!this.ctx || !this.sharedNoiseBuffer || !this.masterGain) return;
    const vol = Math.max(0.16, Math.min(0.68, 1.0 - distMeters / 8.0));
    if (this.playSamplePool(TACTICAL_AUDIO_POOLS.bulletWhiz, { volume: vol, pitchJitter: 0.05 })) {
      return;
    }
    ProceduralAudioCS16.playBulletWhiz(this.ctx, this.masterGain, this.sharedNoiseBuffer, distMeters);
  }

  public playFlashTinnitus(durationSec: number): void {
    this.initContext();
    if (!this.ctx || !this.masterGain) return;
    if (this.playSamplePool(TACTICAL_AUDIO_POOLS.flashRing, { volume: Math.min(0.55, 0.25 + durationSec * 0.12), pitchJitter: 0 })) {
      return;
    }
    ProceduralAudioCS16.playFlashTinnitus(this.ctx, this.masterGain, durationSec);
  }

  public playSprayAerosol(): void {
    this.initContext();
    if (!this.ctx || !this.sharedNoiseBuffer || !this.masterGain) return;
    this.playSamplePool(TACTICAL_AUDIO_POOLS.sprayShake, { volume: 0.44, pitchJitter: 0.04 });
    if (this.playSamplePool(TACTICAL_AUDIO_POOLS.spray, { volume: 0.58, delaySeconds: 0.12, pitchJitter: 0.03 })) {
      return;
    }
    ProceduralAudioCS16.playSprayAerosol(this.ctx, this.masterGain, this.sharedNoiseBuffer);
  }

  public playSilencerToggle(attach: boolean, weaponId?: string): void {
    this.initContext();
    if (!this.ctx || !this.masterGain) return;
    const spec = weaponId ? WEAPON_AUDIO_CATALOG[weaponId] : WEAPON_AUDIO_CATALOG['vanguard-m4'];
    const pool = attach ? spec?.silencerOn : spec?.silencerOff;
    if (spec?.silencerScrew?.length) {
      this.playSamplePool(spec.silencerScrew, { volume: 0.42, delaySeconds: 0.22, pitchJitter: 0.02 });
      this.playSamplePool(spec.silencerScrew, { volume: 0.42, delaySeconds: 0.52, pitchJitter: 0.02 });
    }
    if (this.playSamplePool(pool, { volume: 0.55, pitchJitter: 0.01 })) {
      return;
    }
    ProceduralAudioCS16.playSilencerToggle(this.ctx, this.masterGain, attach);
  }

  public playNvgToggle(active: boolean): void {
    this.initContext();
    if (!this.ctx || !this.masterGain) return;
    ProceduralAudioCS16.playNvgToggle(this.ctx, this.masterGain, active);
  }

  public playShieldRicochet(): void {
    this.initContext();
    if (!this.ctx || !this.masterGain) return;
    if (this.playSamplePool(TACTICAL_AUDIO_POOLS.ricochet, { volume: 0.56, pitchJitter: 0.06 })) {
      return;
    }
    ProceduralAudioCS16.playShieldRicochet(this.ctx, this.masterGain);
  }

  public playRadioClick(voiceText?: string, voicePitch = 1.0): void {
    this.initContext();
    if (!this.ctx || !this.sharedNoiseBuffer || !this.masterGain) return;
    ProceduralAudioCS16.playRadioClick(this.ctx, this.masterGain, this.sharedNoiseBuffer, voiceText, voicePitch);
  }
}
