declare module 'resonance-audio' {
  export type ResonanceMaterialName =
    | 'transparent'
    | 'acoustic-ceiling-tiles'
    | 'brick-bare'
    | 'brick-painted'
    | 'concrete-block-coarse'
    | 'concrete-block-painted'
    | 'curtain-heavy'
    | 'fiber-glass-insulation'
    | 'glass-thin'
    | 'glass-thick'
    | 'grass'
    | 'linoleum-on-concrete'
    | 'marble'
    | 'metal'
    | 'parquet-on-concrete'
    | 'plaster-rough'
    | 'plaster-smooth'
    | 'plywood-panel'
    | 'polished-concrete-or-tile'
    | 'sheet-rock'
    | 'water-or-ice-surface'
    | 'wood-ceiling'
    | 'wood-panel'
    | 'uniform';

  export interface ResonanceRoomDimensions {
    width: number;
    height: number;
    depth: number;
  }

  export interface ResonanceRoomMaterials {
    left: ResonanceMaterialName;
    right: ResonanceMaterialName;
    front: ResonanceMaterialName;
    back: ResonanceMaterialName;
    down: ResonanceMaterialName;
    up: ResonanceMaterialName;
  }

  export type ResonanceRolloffModel = 'logarithmic' | 'linear' | 'none';

  export interface ResonanceAudioOptions {
    ambisonicOrder?: number;
    listenerPosition?: Float32Array | number[];
    listenerForward?: Float32Array | number[];
    listenerUp?: Float32Array | number[];
    dimensions?: ResonanceRoomDimensions;
    materials?: ResonanceRoomMaterials;
    speedOfSound?: number;
  }

  export interface ResonanceSourceOptions {
    position?: Float32Array | number[];
    forward?: Float32Array | number[];
    up?: Float32Array | number[];
    minDistance?: number;
    maxDistance?: number;
    rolloff?: ResonanceRolloffModel;
    gain?: number;
    alpha?: number;
    sharpness?: number;
    sourceWidth?: number;
  }

  export interface ResonanceSource {
    readonly input: AudioNode & { gain: AudioParam };
    setPosition(x: number, y: number, z: number): void;
    setOrientation(
      forwardX: number,
      forwardY: number,
      forwardZ: number,
      upX: number,
      upY: number,
      upZ: number
    ): void;
    setFromMatrix(matrix: { elements: ArrayLike<number> }): void;
    setRolloff(rolloff: ResonanceRolloffModel): void;
    setMinDistance(minDistance: number): void;
    setMaxDistance(maxDistance: number): void;
    setGain(gain: number): void;
    setDirectivityPattern(alpha: number, sharpness: number): void;
    setSourceWidth(sourceWidth: number): void;
  }

  export class ResonanceAudio {
    readonly output: GainNode;
    readonly ambisonicInput: GainNode;
    readonly ambisonicOutput: GainNode;

    constructor(context: AudioContext, options?: ResonanceAudioOptions);
    createSource(options?: ResonanceSourceOptions): ResonanceSource;
    setAmbisonicOrder(ambisonicOrder: number): void;
    setRoomProperties(
      dimensions: ResonanceRoomDimensions,
      materials: ResonanceRoomMaterials
    ): void;
    setListenerPosition(x: number, y: number, z: number): void;
    setListenerOrientation(
      forwardX: number,
      forwardY: number,
      forwardZ: number,
      upX: number,
      upY: number,
      upZ: number
    ): void;
    setListenerFromMatrix(matrix: { elements: ArrayLike<number> }): void;
    setSpeedOfSound(speedOfSound: number): void;
  }
}
