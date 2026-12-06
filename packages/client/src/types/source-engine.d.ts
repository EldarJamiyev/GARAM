declare module 'noclip-rust-support' {
  export class ConvexHull {
    free(): void;
    copy(): ConvexHull;
    js_clear(): void;
    js_push_plane(x: number, y: number, z: number, d: number): void;
    js_intersect_aabb(
      minX: number,
      minY: number,
      minZ: number,
      maxX: number,
      maxY: number,
      maxZ: number
    ): boolean;
    js_contains_aabb(
      minX: number,
      minY: number,
      minZ: number,
      maxX: number,
      maxY: number,
      maxZ: number
    ): boolean;
    js_contains_sphere(x: number, y: number, z: number, radius: number): boolean;
    js_contains_point(v: Float32Array): boolean;
    js_transform(m: Float32Array): void;
  }
  export default function init(): Promise<void>;
}

declare module 'webm-muxer' {
  export class ArrayBufferTarget {
    buffer: ArrayBuffer;
  }
  export class Muxer<T = ArrayBufferTarget> {
    constructor(options?: Record<string, unknown>);
    addVideoChunk(chunk: unknown, meta?: unknown): void;
    finalize(): void;
  }
}

declare module '*third_party/source-engine-model-loader/src/SourceModelLoader.js' {
  export interface SourceModelLoadResult {
    group: import('three').Group;
    materials: import('three').Material[];
    mdl: {
      header: { checksum: number; name?: string };
      numbodyparts: number;
      bones: Array<{
        pos: import('three').Vector3;
        quaternion: import('three').Quaternion;
        parent: number;
        name?: string;
      }>;
      textures: string[];
      textureDirectories: string[];
      skinsTable: number[][];
    };
    vvd: {
      header: { checksum: number };
      attributes: Record<
        string,
        import('three').BufferAttribute | import('three').InterleavedBufferAttribute
      >;
    };
    vtx: {
      header: { checksum: number };
      numBodyParts: number;
    };
  }

  export class SourceModelLoader {
    manager: import('three').LoadingManager;
    constructor(manager?: import('three').LoadingManager);
    load(
      url: string,
      onLoad: (result: SourceModelLoadResult) => void,
      onProgress?: (event: ProgressEvent) => void,
      onError?: (error: unknown) => void
    ): void;
  }
}

declare module '*third_party/source-engine-model-loader/src/VMTLoader.js' {
  export class VMTLoader {
    manager: import('three').LoadingManager;
    path: string;
    constructor(manager?: import('three').LoadingManager);
    load(
      url: string,
      onLoad: (material: import('three').Material) => void,
      onProgress?: (event: ProgressEvent) => void,
      onError?: (error: unknown) => void
    ): void;
    parse(text: string, url: string): import('three').Material;
  }
}

declare module '*third_party/source-engine-model-loader/src/VTFLoader.js' {
  export interface ParsedVtfMipmap {
    format: number;
    data: Uint8Array;
    width: number;
    height: number;
  }

  export interface ParsedVtfResult {
    mipmaps: ParsedVtfMipmap[];
    width: number;
    height: number;
    format: number;
    mipmapCount: number;
  }

  export class VTFLoader extends import('three').CompressedTextureLoader {
    constructor(manager?: import('three').LoadingManager);
    parse(buffer: ArrayBuffer): ParsedVtfResult;
  }
}

declare module '*third_party/source-engine-model-loader/src/MDLLoader.js' {
  export class MDLLoader {
    manager: import('three').LoadingManager;
    constructor(manager?: import('three').LoadingManager);
    load(
      url: string,
      onLoad: (data: unknown) => void,
      onProgress?: (event: ProgressEvent) => void,
      onError?: (error: unknown) => void
    ): void;
    parse(buffer: ArrayBuffer): unknown;
  }
}
