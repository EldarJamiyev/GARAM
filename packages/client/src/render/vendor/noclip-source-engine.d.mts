// SPDX-License-Identifier: MIT
// Type declarations for bundled noclip-source-engine BSP / VPK / VMT parsers

import type { vec3 } from 'gl-matrix';

export class ArrayBufferSlice {
  public readonly arrayBuffer: ArrayBufferLike;
  public readonly byteOffset: number;
  public readonly byteLength: number;
  constructor(arrayBuffer: ArrayBufferLike, byteOffset?: number, byteLength?: number);
  public static fromView(view: ArrayBufferView): ArrayBufferSlice;
  public destroy(): void;
  public slice(begin: number, end?: number): ArrayBufferSlice;
  public subarray(begin: number, byteLength?: number, end?: number): ArrayBufferSlice;
  public createDataView(offs?: number, length?: number): DataView;
  public createTypedArray<T extends ArrayBufferView>(
    clazz: { new (buffer: ArrayBufferLike, byteOffset: number, length?: number): T; readonly BYTES_PER_ELEMENT: number },
    offs?: number,
    length?: number
  ): T;
}

export interface BSPEntity {
  classname: string;
  [k: string]: string;
}

export interface BSPBox {
  min: vec3;
  max: vec3;
}

export interface BSPSurface {
  texName: string;
  startIndex: number;
  indexCount: number;
  center: vec3 | null;
  wantsTexCoord0Scale: boolean;
  lightmapPackerPageIndex: number;
  faceList: number[];
  bbox: BSPBox;
}

export interface BSPLeaf {
  bbox: BSPBox;
  area: number;
  cluster: number;
  faces: number[];
  leafwaterdata: number;
  contents: number;
}

export interface BSPModel {
  bbox: BSPBox;
  headnode: number;
  surfaces: number[];
}

export interface BSPBitMap {
  numBits: number;
  getBit(bit: number): boolean;
  setBit(bit: number, value: boolean): void;
}

export interface BSPVisibility {
  numclusters: number;
  pvs: BSPBitMap[];
}

export enum BSPFileVariant {
  Default = 0,
  Left4Dead2 = 1,
}

export class BSPFile {
  public version: number;
  public usingHDR: boolean;
  public mapname: string;
  public entities: BSPEntity[];
  public surfaces: BSPSurface[];
  public models: BSPModel[];
  public leaflist: BSPLeaf[];
  public visibility: BSPVisibility | null;
  public indexData: ArrayBuffer;
  public vertexData: ArrayBuffer;
  constructor(buffer: ArrayBufferSlice, mapname: string, variant?: BSPFileVariant);
  public queryPoint(p: Float32Array | number[], nodeid?: number): BSPLeaf | null;
  public destroy(): void;
}

export interface VPKFileEntryChunk {
  packFileIdx: number;
  chunkOffset: number;
  chunkSize: number;
}

export interface VPKFileEntry {
  path: string;
  crc: number;
  chunks: VPKFileEntryChunk[];
  metadataChunk: ArrayBufferSlice | null;
}

export interface VPKDirectory {
  entries: Map<string, VPKFileEntry>;
  maxPackFile: number;
}

export function parseVPKDirectory(buffer: ArrayBufferSlice): VPKDirectory;

export class VPKMount {
  constructor(basePath: string, dir: VPKDirectory);
}

export type VKFPairUnit = string | number | VKFPair[];
export type VKFPair<T extends VKFPairUnit = VKFPairUnit> = [string, T];

export class ValveKeyValueParser {
  constructor(S: string);
  public hastok(): boolean;
  public skipwhite(): void;
  public pair<T extends VKFPairUnit = VKFPairUnit>(): VKFPair<T>;
  public unit(): VKFPairUnit;
}

export function pairs2obj(pairs: VKFPair[], allowDuplicates?: boolean): Record<string, unknown>;
export function vmtParseVector(S: string): number[];
export function vmtParseNumber(S: string | undefined, fallback: number): number;
