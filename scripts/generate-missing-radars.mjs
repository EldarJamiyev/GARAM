#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { MAP_REGISTRY } from '../packages/shared/dist/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CS2GO_DIR = path.join(ROOT, 'packages', 'client', 'public', 'maps', 'cs2go');
const OUT_DIR = path.join(ROOT, 'packages', 'client', 'public', 'maps', 'radars');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderMapRadarPng(mapDesc, lowerLayer = false) {
  const size = 512;
  const rgba = Buffer.alloc(size * size * 4);
  // Dark CS2 Simple-Radar navy backdrop
  for (let i = 0; i < size * size; i++) {
    const o = i * 4;
    rgba[o] = 15;
    rgba[o + 1] = 22;
    rgba[o + 2] = 34;
    rgba[o + 3] = 255;
  }

  const { minX, maxX, minZ, maxZ } = mapDesc.bounds;
  const spanX = Math.max(10, maxX - minX);
  const spanZ = Math.max(10, maxZ - minZ);
  const span = Math.max(spanX, spanZ) + 8;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const toPx = (wx, wz) => ({
    px: Math.round(((wx - cx) / span + 0.5) * size),
    py: Math.round(((wz - cz) / span + 0.5) * size),
  });

  const fillRect = (x0, y0, x1, y1, r, g, b, alpha = 255) => {
    const sx = Math.max(0, Math.min(size - 1, Math.min(x0, x1)));
    const ex = Math.max(0, Math.min(size - 1, Math.max(x0, x1)));
    const sy = Math.max(0, Math.min(size - 1, Math.min(y0, y1)));
    const ey = Math.max(0, Math.min(size - 1, Math.max(y0, y1)));
    const a = alpha / 255;
    for (let y = sy; y <= ey; y++) {
      for (let x = sx; x <= ex; x++) {
        const o = (y * size + x) * 4;
        rgba[o] = Math.round(rgba[o] * (1 - a) + r * a);
        rgba[o + 1] = Math.round(rgba[o + 1] * (1 - a) + g * a);
        rgba[o + 2] = Math.round(rgba[o + 2] * (1 - a) + b * a);
      }
    }
  };

  // Floor walkable footprint + elevation walls sorted bottom-up
  const sorted = [...mapDesc.blocks]
    .filter((b) => (lowerLayer ? b.maxY <= 2.5 : b.minY < 16))
    .sort((a, b) => a.maxY - b.maxY);

  for (const b of sorted) {
    const p0 = toPx(b.minX, b.minZ);
    const p1 = toPx(b.maxX, b.maxZ);
    const height = b.maxY - b.minY;
    if (height < 0.6 && b.maxY <= 0.6) {
      fillRect(p0.px, p0.py, p1.px, p1.py, 44, 58, 78, 220);
    } else {
      const shade = Math.min(180, Math.round(78 + b.maxY * 8));
      fillRect(p0.px, p0.py, p1.px, p1.py, shade, shade + 6, shade + 16, 230);
    }
  }

  // Paint Bombsite A (Amber) & B (Gold/Emerald) tactical zones
  const drawSite = (site, col) => {
    if (!site) return;
    const c = toPx(site.center.x, site.center.z);
    const rPx = Math.max(10, Math.round((site.radius / span) * size));
    for (let dy = -rPx; dy <= rPx; dy++) {
      for (let dx = -rPx; dx <= rPx; dx++) {
        if (dx * dx + dy * dy > rPx * rPx) continue;
        const x = c.px + dx;
        const y = c.py + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const o = (y * size + x) * 4;
        rgba[o] = Math.round(rgba[o] * 0.55 + col[0] * 0.45);
        rgba[o + 1] = Math.round(rgba[o + 1] * 0.55 + col[1] * 0.45);
        rgba[o + 2] = Math.round(rgba[o + 2] * 0.55 + col[2] * 0.45);
      }
    }
  };
  drawSite(mapDesc.bombsites?.A, [234, 179, 8]);
  drawSite(mapDesc.bombsites?.B, [56, 189, 248]);

  return {
    png: encodeRgbaPng(size, size, rgba),
    coords: {
      pos_x: minX - 4,
      pos_y: maxZ + 4,
      scale: Number((span / 1024).toFixed(4)),
      minX,
      maxX,
      minZ,
      maxZ,
    },
  };
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const copyMap = {
    de_dust2: 'dust2-radar.png',
    cs2_dust2: 'dust2-radar.png',
    de_mirage: 'mirage-radar.png',
    de_inferno: 'inferno-radar.png',
    cs2_inferno: 'inferno-radar.png',
    de_nuke: 'nuke-radar.png',
    cs2_nuke: 'nuke-radar.png',
    de_vertigo: 'vertigo-radar.png',
    de_cache: 'cache-radar.png',
  };

  const overviewCoords = {};
  let copied = 0;
  let generated = 0;

  for (const [mapId, desc] of Object.entries(MAP_REGISTRY)) {
    const outFile = path.join(OUT_DIR, `${mapId}.png`);
    const existingSrc = copyMap[mapId] ? path.join(CS2GO_DIR, copyMap[mapId]) : null;
    const baked = renderMapRadarPng(desc, false);
    overviewCoords[mapId] = baked.coords;

    if (existingSrc && fs.existsSync(existingSrc)) {
      fs.copyFileSync(existingSrc, outFile);
      copied++;
    } else {
      fs.writeFileSync(outFile, baked.png);
      generated++;
    }
  }

  for (const [lowerName, srcName, mapId] of [
    ['de_nuke_lower.png', 'nuke-lower-radar.png', 'de_nuke'],
    ['cs2_nuke_lower.png', 'nuke-lower-radar.png', 'cs2_nuke'],
    ['de_vertigo_lower.png', 'vertigo-lower-radar.png', 'de_vertigo'],
  ]) {
    const src = path.join(CS2GO_DIR, srcName);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(OUT_DIR, lowerName));
    } else if (MAP_REGISTRY[mapId]) {
      fs.writeFileSync(path.join(OUT_DIR, lowerName), renderMapRadarPng(MAP_REGISTRY[mapId], true).png);
    }
  }
  if (MAP_REGISTRY.de_anubis) {
    fs.writeFileSync(
      path.join(OUT_DIR, 'de_anubis_lower.png'),
      renderMapRadarPng(MAP_REGISTRY.de_anubis, true).png
    );
    generated++;
  }

  fs.writeFileSync(
    path.join(OUT_DIR, 'overview-coords.json'),
    JSON.stringify(overviewCoords, null, 2) + '\n',
    'utf8'
  );
  console.log(
    `[radars] Populated ${Object.keys(overviewCoords).length} map radars (copied=${copied}, generated=${generated}) in packages/client/public/maps/radars/`
  );
}

main();
