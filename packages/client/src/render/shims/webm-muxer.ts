/**
 * Lightweight stub for `webm-muxer` (only imported by noclip's Studio video recorder,
 * which is never instantiated by BSPFile / VPK / VMT parsers).
 */
export class ArrayBufferTarget {
  public buffer: ArrayBuffer = new ArrayBuffer(0);
}

export class Muxer {
  public constructor(_options?: unknown) {}
  public addVideoChunk(_chunk: unknown, _meta?: unknown): void {}
  public finalize(): void {}
}
