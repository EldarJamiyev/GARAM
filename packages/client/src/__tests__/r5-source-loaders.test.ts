import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import {
  SourceModelLoader,
  loadSourceMdl,
  parseSourceVmtText,
  parseSourceVtfBuffer,
  parseSourceBsp,
  parseSourceVpkDirectory,
  ValveKeyValueParser,
  pairs2obj,
} from '../render/SourceEngineLoaders.js';
import { AssetManager } from '../render/AssetManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../../..');

/**
 * Builds a minimal valid Valve VTF 7.2 RGBA8888 texture buffer (4x4, 1 mipmap).
 */
function buildSyntheticVtfBuffer(width = 4, height = 4): ArrayBuffer {
  const headerSize = 80;
  const pixelBytes = width * height * 4;
  const buf = new ArrayBuffer(headerSize + pixelBytes);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  // 'VTF\0'
  bytes[0] = 0x56;
  bytes[1] = 0x54;
  bytes[2] = 0x46;
  bytes[3] = 0x00;

  // version [7, 2]
  view.setUint32(4, 7, true);
  view.setUint32(8, 2, true);
  // headerSize
  view.setUint32(12, headerSize, true);
  // width, height
  view.setUint16(16, width, true);
  view.setUint16(18, height, true);
  // flags = 0, frames = 1, firstFrame = 0
  view.setUint32(20, 0, true);
  view.setUint16(24, 1, true);
  view.setUint16(26, 0, true);
  // bumpmapScale = 1.0
  view.setFloat32(48, 1.0, true);
  // highResImageFormat = 0 (RGBA8888)
  view.setUint32(52, 0, true);
  // mipmapCount = 1
  view.setUint8(56, 1);
  // lowResImageFormat = 0xFFFFFFFF (none), lowRes width/height = 0
  view.setUint32(57, 0xffffffff, true);
  view.setUint8(61, 0);
  view.setUint8(62, 0);
  // depth = 1
  view.setUint16(63, 1, true);

  for (let i = 0; i < pixelBytes; i += 4) {
    bytes[headerSize + i + 0] = 200;
    bytes[headerSize + i + 1] = 120;
    bytes[headerSize + i + 2] = 60;
    bytes[headerSize + i + 3] = 255;
  }

  return buf;
}

/**
 * Builds a minimal valid Valve VPK v2 directory buffer with signature 0x55AA1234,
 * a sample `.vmt` entry, chunk terminator `0xFFFF`, and empty-string tree terminators.
 */
function buildSyntheticVpkDirectoryBuffer(): ArrayBuffer {
  const chunks: number[] = [];
  const pushU32 = (v: number) => {
    chunks.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
  };
  const pushU16 = (v: number) => {
    chunks.push(v & 0xff, (v >>> 8) & 0xff);
  };
  const pushCString = (s: string) => {
    for (let i = 0; i < s.length; i++) chunks.push(s.charCodeAt(i) & 0xff);
    chunks.push(0);
  };

  // Tree entries first so we know treeSize
  const tree: number[] = [];
  const treePushU32 = (v: number) => {
    tree.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
  };
  const treePushU16 = (v: number) => {
    tree.push(v & 0xff, (v >>> 8) & 0xff);
  };
  const treePushCString = (s: string) => {
    for (let i = 0; i < s.length; i++) tree.push(s.charCodeAt(i) & 0xff);
    tree.push(0);
  };

  // Extension: "vmt" -> Dir: "materials/dev" -> File: "wall01"
  treePushCString('vmt');
  treePushCString('materials/dev');
  treePushCString('wall01');
  treePushU32(0x12345678); // crc
  treePushU16(0); // metadataSize
  treePushU16(0); // packFileIdx = 0
  treePushU32(512); // chunkOffset
  treePushU32(256); // chunkSize
  treePushU16(0xffff); // end of file chunks
  treePushCString(''); // end of files in dir
  treePushCString(''); // end of dirs in ext
  treePushCString(''); // end of extensions

  // VPK v2 Header (0x1C bytes)
  pushU32(0x55aa1234); // signature
  pushU32(2); // version
  pushU32(tree.length); // treeSize
  pushU32(0); // embeddedChunkSize (must be 0 for noclip)
  pushU32(0); // chunkHashesSize
  pushU32(0); // selfHashesSize
  pushU32(0); // signatureSize

  void pushCString;
  const out = new Uint8Array(chunks.length + tree.length);
  out.set(chunks, 0);
  out.set(tree, chunks.length);
  return out.buffer;
}

/**
 * Builds a minimal valid Valve VBSP v20 buffer with header lumps, vertices,
 * planes, texinfo/texdata, face, solid leaf, visibility PVS, entities, and pakfile.
 */
function buildSyntheticVbsp20Buffer(): ArrayBuffer {
  const HEADER_SIZE = 8 + 64 * 16; // 1032 bytes
  const lumps = new Map<number, { data: Uint8Array; version: number }>();

  const setAsciiLump = (idx: number, text: string, version = 0) => {
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
    lumps.set(idx, { data: bytes, version });
  };

  // 0: ENTITIES
  setAsciiLump(
    0,
    '{\n"classname" "worldspawn"\n"mapversion" "1"\n}\n{\n"classname" "info_player_terrorist"\n"origin" "0 0 64"\n}\n\0'
  );

  // 1: PLANES (1 plane: normal (0, 0, 1), dist 0, type 0)
  {
    const buf = new ArrayBuffer(20);
    const dv = new DataView(buf);
    dv.setFloat32(0, 0, true);
    dv.setFloat32(4, 0, true);
    dv.setFloat32(8, 1, true);
    dv.setFloat32(12, 0, true);
    dv.setInt32(16, 0, true);
    lumps.set(1, { data: new Uint8Array(buf), version: 0 });
  }

  // 43: TEXDATA_STRING_DATA + 44: TEXDATA_STRING_TABLE + 2: TEXDATA
  setAsciiLump(43, 'concrete/concretefloor001a\0');
  {
    const buf = new ArrayBuffer(4);
    new DataView(buf).setUint32(0, 0, true);
    lumps.set(44, { data: new Uint8Array(buf), version: 0 });
  }
  {
    const buf = new ArrayBuffer(32);
    const dv = new DataView(buf);
    dv.setFloat32(0, 0.5, true);
    dv.setFloat32(4, 0.5, true);
    dv.setFloat32(8, 0.5, true);
    dv.setUint32(12, 0, true); // nameStringTableID
    dv.setUint32(16, 64, true);
    dv.setUint32(20, 64, true);
    dv.setUint32(24, 64, true);
    dv.setUint32(28, 64, true);
    lumps.set(2, { data: new Uint8Array(buf), version: 0 });
  }

  // 3: VERTEXES (4 vertices of a 128x128 Source floor quad at z = 0)
  {
    const verts = [
      [-64, -64, 0],
      [64, -64, 0],
      [64, 64, 0],
      [-64, 64, 0],
    ];
    const buf = new ArrayBuffer(verts.length * 12);
    const dv = new DataView(buf);
    verts.forEach(([x, y, z], idx) => {
      dv.setFloat32(idx * 12 + 0, x, true);
      dv.setFloat32(idx * 12 + 4, y, true);
      dv.setFloat32(idx * 12 + 8, z, true);
    });
    lumps.set(3, { data: new Uint8Array(buf), version: 0 });
  }

  // 4: VISIBILITY (2 clusters: cluster 0 sees {0, 1}, cluster 1 sees {1})
  {
    const buf = new ArrayBuffer(22);
    const dv = new DataView(buf);
    dv.setUint32(0, 2, true); // numclusters
    dv.setUint32(4, 20, true); // cluster 0 pvs
    dv.setUint32(8, 20, true); // cluster 0 pas
    dv.setUint32(12, 21, true); // cluster 1 pvs
    dv.setUint32(16, 21, true); // cluster 1 pas
    dv.setUint8(20, 0b11); // cluster 0 sees 0 and 1
    dv.setUint8(21, 0b10); // cluster 1 sees only 1
    lumps.set(4, { data: new Uint8Array(buf), version: 0 });
  }

  // 6: TEXINFO (72 bytes, NOLIGHT = 0x0400)
  {
    const buf = new ArrayBuffer(72);
    const dv = new DataView(buf);
    dv.setFloat32(0, 1 / 64, true); // s.x
    dv.setFloat32(20, 1 / 64, true); // t.y
    dv.setFloat32(32, 1 / 64, true); // lightmap s.x
    dv.setFloat32(52, 1 / 64, true); // lightmap t.y
    dv.setUint32(64, 0x0400, true); // NOLIGHT
    dv.setUint32(68, 0, true); // texdata = 0
    lumps.set(6, { data: new Uint8Array(buf), version: 0 });
  }

  // 7: FACES (version 1, 56 bytes)
  {
    const buf = new ArrayBuffer(56);
    const dv = new DataView(buf);
    dv.setUint16(0, 0, true); // planenum
    dv.setUint8(2, 0); // side
    dv.setUint8(3, 0); // onNode
    dv.setUint32(4, 0, true); // firstedge
    dv.setUint16(8, 4, true); // numedges
    dv.setUint16(10, 0, true); // texinfo
    dv.setInt16(12, -1, true); // dispinfo
    dv.setUint16(14, 0, true); // surfaceFogVolumeID
    dv.setUint8(16, 0); // style 0
    dv.setUint8(17, 0xff); // style end
    dv.setUint8(18, 0xff);
    dv.setUint8(19, 0xff);
    dv.setInt32(20, -1, true); // lightofs = -1
    dv.setFloat32(24, 16384, true); // area
    lumps.set(7, { data: new Uint8Array(buf), version: 1 });
  }

  // 10: LEAFS (version 0: 0x1E + 24 bytes ambient cube + 2 padding = 56 bytes)
  {
    const buf = new ArrayBuffer(56);
    const dv = new DataView(buf);
    dv.setUint32(0, 1, true); // contents = Solid (0x001)
    dv.setUint16(4, 0, true); // cluster = 0
    dv.setUint16(6, 0, true); // areaAndFlags
    dv.setInt16(8, -64, true); // bboxMinX
    dv.setInt16(10, -64, true); // bboxMinY
    dv.setInt16(12, -16, true); // bboxMinZ
    dv.setInt16(14, 64, true); // bboxMaxX
    dv.setInt16(16, 64, true); // bboxMaxY
    dv.setInt16(18, 0, true); // bboxMaxZ
    dv.setUint16(20, 0, true); // firstleafface
    dv.setUint16(22, 1, true); // numleaffaces
    dv.setUint16(24, 0, true); // firstleafbrush
    dv.setUint16(26, 0, true); // numleafbrushes
    dv.setInt16(28, -1, true); // leafwaterdata
    lumps.set(10, { data: new Uint8Array(buf), version: 0 });
  }

  // 12: EDGES + 13: SURFEDGES + 16: LEAFFACES
  {
    const edges = new Uint16Array([0, 1, 1, 2, 2, 3, 3, 0]);
    lumps.set(12, { data: new Uint8Array(edges.buffer), version: 0 });
    const surfedges = new Int32Array([0, 1, 2, 3]);
    lumps.set(13, { data: new Uint8Array(surfedges.buffer), version: 0 });
    const leaffaces = new Uint16Array([0]);
    lumps.set(16, { data: new Uint8Array(leaffaces.buffer), version: 0 });
  }

  // 14: MODELS (48 bytes)
  {
    const buf = new ArrayBuffer(48);
    const dv = new DataView(buf);
    dv.setFloat32(0, -64, true);
    dv.setFloat32(4, -64, true);
    dv.setFloat32(8, -16, true);
    dv.setFloat32(12, 64, true);
    dv.setFloat32(16, 64, true);
    dv.setFloat32(20, 0, true);
    dv.setUint32(36, 0, true); // headnode
    dv.setUint32(40, 0, true); // firstface
    dv.setUint32(44, 1, true); // numfaces
    lumps.set(14, { data: new Uint8Array(buf), version: 0 });
  }

  // 30: VERTNORMALS + 31: VERTNORMALINDICES
  {
    const normals = new Float32Array([0, 0, 1]);
    lumps.set(30, { data: new Uint8Array(normals.buffer), version: 0 });
    const normalIdx = new Uint16Array([0, 0, 0, 0]);
    lumps.set(31, { data: new Uint8Array(normalIdx.buffer), version: 0 });
  }

  // 35: GAME_LUMP (lumpCount = 0)
  lumps.set(35, { data: new Uint8Array(4), version: 0 });

  // 40: PAKFILE (minimal valid empty ZIP End-Of-Central-Directory: PK\x05\x06 + 18 zero bytes)
  {
    const eocd = new Uint8Array(22);
    eocd[0] = 0x50;
    eocd[1] = 0x4b;
    eocd[2] = 0x05;
    eocd[3] = 0x06;
    lumps.set(40, { data: eocd, version: 0 });
  }

  let totalSize = HEADER_SIZE;
  for (const { data } of lumps.values()) {
    totalSize += data.byteLength;
  }

  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);
  out[0] = 0x56; // V
  out[1] = 0x42; // B
  out[2] = 0x53; // S
  out[3] = 0x50; // P
  view.setInt32(4, 20, true); // VBSP version 20

  let cursor = HEADER_SIZE;
  for (const [lumpId, { data, version }] of lumps.entries()) {
    const dirOffs = 8 + lumpId * 16;
    view.setUint32(dirOffs + 0, cursor, true); // fileofs
    view.setUint32(dirOffs + 4, data.byteLength, true); // filelen
    view.setUint32(dirOffs + 8, version, true); // version
    view.setUint32(dirOffs + 12, 0, true); // uncompressedSize
    out.set(data, cursor);
    cursor += data.byteLength;
  }

  return out.buffer;
}

describe('Sprint R5 Source Engine Loaders & Source2Viewer CLI Pipeline', () => {
  it('instantiates SourceModelLoader, parses synthetic VMT/VTF, and forwards load errors cleanly', async () => {
    const manager = new THREE.LoadingManager();
    const loader = new SourceModelLoader(manager);
    expect(loader).toBeInstanceOf(SourceModelLoader);
    expect(loader.manager).toBe(manager);

    const vmtMat = parseSourceVmtText(
      `VertexLitGeneric\n{\n"$color2" "[0.5 0.5 0.5]"\n"$phong" "1"\n}`,
      '/materials/models/props/crate.vmt',
      manager
    );
    expect(vmtMat).toBeInstanceOf(THREE.Material);
    vmtMat.dispose();

    const parsedVtf = parseSourceVtfBuffer(buildSyntheticVtfBuffer(4, 4), manager);
    expect(parsedVtf.width).toBe(4);
    expect(parsedVtf.height).toBe(4);
    expect(parsedVtf.mipmapCount).toBe(1);
    expect(parsedVtf.mipmaps[0].data.byteLength).toBe(64);

    // ValveKeyValueParser from noclip-source-engine
    const [rootKey, pairs] = new ValveKeyValueParser(
      '"LightmappedGeneric" { "$basetexture" "concrete/floor01" }'
    ).pair();
    expect(rootKey.toLowerCase()).toBe('lightmappedgeneric');
    const obj = pairs2obj(pairs as never);
    expect(obj['$basetexture']).toBe('concrete/floor01');

    // Verify loadSourceMdl rejects cleanly on missing model URLs
    await expect(
      loadSourceMdl('/nonexistent-source-model-path/test_prop')
    ).rejects.toThrow();
  });

  it('parses synthetic Valve VBSP v20 via noclip BSPFile into Three.js meshes, colliders, brushes, entities, and PVS', () => {
    const bspBuffer = buildSyntheticVbsp20Buffer();
    const parsed = parseSourceBsp(bspBuffer, 'de_synthetic_r5');

    expect(parsed.version).toBe(20);
    expect(parsed.mapName).toBe('de_synthetic_r5');
    expect(parsed.entities.length).toBe(2);
    expect(parsed.entities[0].classname).toBe('worldspawn');
    expect(parsed.entities[1].classname).toBe('info_player_terrorist');

    // PVS clusters
    expect(parsed.pvs.numClusters).toBe(2);
    expect(parsed.pvs.isClusterVisible(0, 1)).toBe(true);
    expect(parsed.pvs.isClusterVisible(1, 0)).toBe(false);
    expect(parsed.pvs.isClusterVisible(1, 1)).toBe(true);

    // Three.js surface mesh
    expect(parsed.surfaces.length).toBe(1);
    expect(parsed.group.children.length).toBe(1);
    const mesh = parsed.group.children[0] as THREE.Mesh;
    expect(mesh.isMesh).toBe(true);
    expect(mesh.geometry.getAttribute('position').count).toBe(4);
    expect(mesh.geometry.getIndex()?.count).toBe(6);

    // Extracted MapBlockCollider[] & @unsurf/cs-movement Brush[]
    expect(parsed.colliders.length).toBeGreaterThanOrEqual(1);
    expect(parsed.colliders[0].material).toBe('CONCRETE');
    expect(parsed.unsurfBrushes.length).toBe(parsed.colliders.length);

    // Explicit GPU disposal succeeds cleanly
    parsed.dispose();
  });

  it('parses synthetic VPK v2 directory header & file tree via noclip parseVPKDirectory', () => {
    const vpkDirBuffer = buildSyntheticVpkDirectoryBuffer();
    const parsedVpk = parseSourceVpkDirectory(vpkDirBuffer);

    expect(parsedVpk.fileCount).toBe(1);
    expect(parsedVpk.maxPackFile).toBe(0);
    expect(parsedVpk.listFiles()).toEqual(['materials/dev/wall01.vmt']);

    const entry = parsedVpk.entries.get('materials/dev/wall01.vmt');
    expect(entry).toBeDefined();
    expect(entry?.crc).toBe(0x12345678);
    expect(entry?.chunkCount).toBe(1);
    expect(entry?.totalBytes).toBe(256);
  });

  it('registers additive Source loader methods on AssetManager while preserving existing CS2 GLB assets', () => {
    const assets = AssetManager.getInstance();
    expect(typeof assets.loadSourceMdl).toBe('function');
    expect(typeof assets.loadSourceBsp).toBe('function');
    expect(typeof assets.parseSourceBspBuffer).toBe('function');
    expect(typeof assets.loadSourceVpkDirectory).toBe('function');
    expect(typeof assets.parseSourceVpkDirectoryBuffer).toBe('function');

    const parsedBsp = assets.parseSourceBspBuffer(buildSyntheticVbsp20Buffer(), 'am_test');
    expect(parsedBsp.version).toBe(20);
    parsedBsp.dispose();

    const parsedVpk = assets.parseSourceVpkDirectoryBuffer(buildSyntheticVpkDirectoryBuffer());
    expect(parsedVpk.fileCount).toBe(1);

    // Ensure core CS2 GLB assets remain intact in packages/client/public/models/
    const modelsDir = path.join(REPO_ROOT, 'packages', 'client', 'public', 'models');
    for (const glb of ['cs2_fps_arms.glb', 'garam47.glb', 'awp.glb', 'operator_vanguard.glb']) {
      expect(fs.existsSync(path.join(modelsDir, glb))).toBe(true);
    }
  });

  it('exposes Source2Viewer-CLI wrapper script with --dry-run and usage help', () => {
    const scriptPath = path.join(REPO_ROOT, 'scripts', 'import-source2-map.mjs');
    expect(fs.existsSync(scriptPath)).toBe(true);

    const out = execFileSync(
      process.execPath,
      [scriptPath, '-i', 'maps/de_example.vmap_c', '--gltf_export_format', 'glb', '--dry-run'],
      { cwd: REPO_ROOT, encoding: 'utf8' }
    );
    const parsed = JSON.parse(out);
    expect(parsed.args).toContain('--gltf_export_format');
    expect(parsed.args).toContain('glb');
    expect(parsed.args).toContain('--output');
  });
});
