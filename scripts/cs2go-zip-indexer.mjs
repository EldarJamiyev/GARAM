/**
 * Indexes all 9 GitHub Release zip volumes of `cs2go-assets-v1` using HTTP Range requests
 * (reading only the End of Central Directory + Central Directory from the tail of each zip)
 * and writes `packages/assets/cs2go-zip-index.json`.
 *
 * Also exports `fetchCs2goFileFromZipIndex` for on-demand streaming extraction in Vite/Node
 * without needing to unpack all 13.5 GB to local disk up front.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const CS2GO_RELEASE_TAG = process.env.CS2GO_RELEASE_TAG || 'cs2go-assets-v1';
export const CS2GO_RELEASE_BASE = `https://github.com/EldarJamiyev/GARAM/releases/download/${CS2GO_RELEASE_TAG}`;
export const CS2GO_PART_COUNT = 9;

const EOCD_SIG = 0x06054b50;
const ZIP64_EOCD_LOC_SIG = 0x07064b50;
const ZIP64_EOCD_SIG = 0x06064b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

const resolvedPartUrls = new Map();

export async function resolvePartUrl(partNum) {
  if (resolvedPartUrls.has(partNum)) return resolvedPartUrls.get(partNum);
  const name = `cs2go-assets-part-${String(partNum).padStart(2, '0')}.zip`;
  const url = `${CS2GO_RELEASE_BASE}/${name}`;
  const resp = await fetch(url, { method: 'HEAD', redirect: 'follow' });
  if (!resp.ok) throw new Error(`HEAD ${url} failed: HTTP ${resp.status}`);
  const size = Number(resp.headers.get('content-length') || 0);
  const info = { name, url: resp.url || url, originalUrl: url, size };
  resolvedPartUrls.set(partNum, info);
  return info;
}

async function fetchRange(url, start, end, retries = 3) {
  let lastErr;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const resp = await fetch(url, {
        headers: { Range: `bytes=${start}-${end}` },
        redirect: 'follow',
      });
      if (resp.status === 206 || resp.status === 200) {
        return Buffer.from(await resp.arrayBuffer());
      }
      lastErr = new Error(`Range ${start}-${end} on ${url} failed: HTTP ${resp.status}`);
    } catch (err) {
      lastErr = err;
    }
    if (attempt < retries - 1) {
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
  }
  throw lastErr ?? new Error('Range fetch failed');
}

function findEocdOffset(buf) {
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      const commentLen = buf.readUInt16LE(i + 20);
      if (i + 22 + commentLen === buf.length) return i;
    }
  }
  return -1;
}

async function indexSinglePart(partNum) {
  const info = await resolvePartUrl(partNum);
  const tailSize = Math.min(info.size, 65536 + 128);
  const tailStart = info.size - tailSize;
  const tailBuf = await fetchRange(info.url, tailStart, info.size - 1);

  const eocdPos = findEocdOffset(tailBuf);
  if (eocdPos < 0) throw new Error(`EOCD not found in part ${partNum}`);

  let cdSize = tailBuf.readUInt32LE(eocdPos + 12);
  let cdOffset = tailBuf.readUInt32LE(eocdPos + 16);

  // Check Zip64 EOCD locator right before EOCD
  if (eocdPos >= 20 && tailBuf.readUInt32LE(eocdPos - 20) === ZIP64_EOCD_LOC_SIG) {
    const zip64EocdOffset = Number(tailBuf.readBigUInt64LE(eocdPos - 12));
    if (cdSize === 0xffffffff || cdOffset === 0xffffffff) {
      const z64Buf = await fetchRange(info.url, zip64EocdOffset, zip64EocdOffset + 55);
      if (z64Buf.readUInt32LE(0) === ZIP64_EOCD_SIG) {
        cdSize = Number(z64Buf.readBigUInt64LE(40));
        cdOffset = Number(z64Buf.readBigUInt64LE(48));
      }
    }
  }

  const cdBuf = await fetchRange(info.url, cdOffset, cdOffset + cdSize - 1);
  const entries = [];
  let pos = 0;
  while (pos + 46 <= cdBuf.length) {
    if (cdBuf.readUInt32LE(pos) !== CD_SIG) break;
    const method = cdBuf.readUInt16LE(pos + 10);
    let compSize = cdBuf.readUInt32LE(pos + 20);
    let uncompSize = cdBuf.readUInt32LE(pos + 24);
    const nameLen = cdBuf.readUInt16LE(pos + 28);
    const extraLen = cdBuf.readUInt16LE(pos + 30);
    const commentLen = cdBuf.readUInt16LE(pos + 32);
    let localOffset = cdBuf.readUInt32LE(pos + 42);

    const rawName = cdBuf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    // Parse Zip64 extra field if needed
    if (compSize === 0xffffffff || uncompSize === 0xffffffff || localOffset === 0xffffffff) {
      let epos = pos + 46 + nameLen;
      const eend = epos + extraLen;
      while (epos + 4 <= eend) {
        const headerId = cdBuf.readUInt16LE(epos);
        const dataSize = cdBuf.readUInt16LE(epos + 2);
        if (headerId === 0x0001) {
          let zpos = epos + 4;
          if (uncompSize === 0xffffffff) {
            uncompSize = Number(cdBuf.readBigUInt64LE(zpos));
            zpos += 8;
          }
          if (compSize === 0xffffffff) {
            compSize = Number(cdBuf.readBigUInt64LE(zpos));
            zpos += 8;
          }
          if (localOffset === 0xffffffff) {
            localOffset = Number(cdBuf.readBigUInt64LE(zpos));
          }
          break;
        }
        epos += 4 + dataSize;
      }
    }

    pos += 46 + nameLen + extraLen + commentLen;
    if (rawName.endsWith('/')) continue;
    const norm = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
    entries.push([norm, partNum, localOffset, compSize, uncompSize, method]);
  }
  return { partNum, name: info.name, size: info.size, entries };
}

export async function buildZipIndex(outPath) {
  const results = await Promise.all(
    Array.from({ length: CS2GO_PART_COUNT }, (_, i) => indexSinglePart(i + 1))
  );
  const files = {};
  const parts = [];
  let totalFiles = 0;
  let totalUncompressed = 0;
  for (const r of results) {
    parts.push({ part: r.partNum, name: r.name, size: r.size, count: r.entries.length });
    for (const [norm, partNum, localOffset, compSize, uncompSize, method] of r.entries) {
      files[norm] = [partNum, localOffset, compSize, uncompSize, method];
      totalFiles++;
      totalUncompressed += uncompSize;
    }
  }
  const index = {
    tag: CS2GO_RELEASE_TAG,
    releaseBase: CS2GO_RELEASE_BASE,
    totalFiles,
    totalUncompressed,
    parts,
    files,
  };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(index), 'utf8');
  return index;
}

export async function extractEntryFromRelease(entry) {
  const [partNum, localOffset, compSize, _uncompSize, method] = entry;
  let info = await resolvePartUrl(partNum);
  // Fetch local header + extra padding + compressed data in one shot
  const probeExtra = 512;
  const fetchEnd = Math.min(info.size - 1, localOffset + 30 + probeExtra + compSize - 1);
  let buf;
  try {
    buf = await fetchRange(info.url, localOffset, fetchEnd);
  } catch {
    resolvedPartUrls.delete(partNum);
    info = await resolvePartUrl(partNum);
    buf = await fetchRange(info.url, localOffset, fetchEnd);
  }
  if (buf.readUInt32LE(0) !== LFH_SIG) {
    // URL signed token might have expired; refresh once
    resolvedPartUrls.delete(partNum);
    info = await resolvePartUrl(partNum);
    buf = await fetchRange(info.url, localOffset, fetchEnd);
  }
  const nameLen = buf.readUInt16LE(26);
  const extraLen = buf.readUInt16LE(28);
  const dataOffset = 30 + nameLen + extraLen;
  if (buf.length < dataOffset + compSize) {
    const remaining = await fetchRange(
      info.url,
      localOffset + buf.length,
      localOffset + dataOffset + compSize - 1
    );
    buf = Buffer.concat([buf, remaining]);
  }
  const compressed = buf.subarray(dataOffset, dataOffset + compSize);
  if (method === 0) return compressed;
  if (method === 8) return zlib.inflateRawSync(compressed);
  throw new Error(`Unsupported ZIP compression method ${method}`);
}

const isMain =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isMain) {
  const root = path.resolve(import.meta.dirname, '..');
  const outPath = path.join(root, 'packages/assets/cs2go-zip-index.json');
  const idx = await buildZipIndex(outPath);
  console.log(
    `[cs2go-zip-indexer] Indexed ${idx.totalFiles} files (${(idx.totalUncompressed / (1024 * 1024 * 1024)).toFixed(2)} GB) across ${idx.parts.length} parts -> ${outPath}`
  );
  // Print top-level directory summary
  const byDir = new Map();
  for (const [rel, meta] of Object.entries(idx.files)) {
    const top = rel.split('/')[0];
    const cur = byDir.get(top) || { count: 0, bytes: 0 };
    cur.count++;
    cur.bytes += meta[3];
    byDir.set(top, cur);
  }
  for (const [dir, stat] of [...byDir.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    console.log(`  ${dir}: ${stat.count} files (${(stat.bytes / (1024 * 1024)).toFixed(1)} MB)`);
  }
}
