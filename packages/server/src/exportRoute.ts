import crypto from 'crypto';
import fs from 'fs';
import type http from 'http';
import path from 'path';
import { pipeline } from 'stream/promises';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const EXPORT_ARCHIVE_FILENAME = 'GARAM-ZERO-HOUR-FULL-EXPORT.tar.gz';
// Stay strictly below Cloud Run's 32 MiB HTTP/1.1 response limit per chunk
export const EXPORT_PART_BYTES = 16 * 1024 * 1024; // 16 MiB

let cachedHashKey = '';
let cachedHashValue = '';
let pendingHashPromise: Promise<string> | null = null;

export function resolveExportArchivePath(): string | null {
  const candidates: string[] = [];
  if (process.env.GARAM_EXPORT_ARCHIVE_PATH) {
    candidates.push(process.env.GARAM_EXPORT_ARCHIVE_PATH);
  }
  candidates.push(
    path.resolve(__dirname, '../../../', EXPORT_ARCHIVE_FILENAME),
    path.resolve(__dirname, '../../', EXPORT_ARCHIVE_FILENAME)
  );

  // Walk upward from process.cwd() so backend works regardless of whether CWD is repo root or packages/server
  let dir = process.cwd();
  for (let depth = 0; depth < 6; depth++) {
    candidates.push(path.join(dir, EXPORT_ARCHIVE_FILENAME));
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (seen.has(candidate)) continue;
    seen.add(candidate);
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

async function computeArchiveSha256(archivePath: string, stat: fs.Stats): Promise<string> {
  const key = `${archivePath}:${stat.size}:${stat.mtimeMs}`;
  if (cachedHashKey === key && cachedHashValue) {
    return cachedHashValue;
  }
  if (pendingHashPromise) {
    return pendingHashPromise;
  }
  pendingHashPromise = (async () => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(archivePath, { highWaterMark: 1024 * 1024 });
    for await (const chunk of stream) {
      hash.update(chunk);
    }
    const digest = hash.digest('hex');
    cachedHashKey = key;
    cachedHashValue = digest;
    return digest;
  })().finally(() => {
    pendingHashPromise = null;
  });
  return pendingHashPromise;
}

function parseSingleByteRange(
  rangeHeader: string,
  totalSize: number
): { start: number; end: number } | 'unsatisfiable' | null {
  if (!rangeHeader.startsWith('bytes=')) return null;
  const spec = rangeHeader.slice('bytes='.length).split(',')[0]?.trim();
  if (!spec || !spec.includes('-')) return null;

  const [rawStart, rawEnd] = spec.split('-', 2);
  let start: number;
  let end: number;

  if (rawStart === '') {
    const suffixLen = Number(rawEnd);
    if (!Number.isInteger(suffixLen) || suffixLen <= 0) return 'unsatisfiable';
    start = Math.max(0, totalSize - suffixLen);
    end = totalSize - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd === '' ? totalSize - 1 : Number(rawEnd);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end) {
      return 'unsatisfiable';
    }
    end = Math.min(end, totalSize - 1);
  }

  if (start >= totalSize || start > end) return 'unsatisfiable';
  return { start, end };
}

function buildDownloaderHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>GARAM Full Workspace Export Downloader</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0d1117; color: #e6edf3; margin: 0; padding: 32px; }
    .card { max-width: 680px; margin: 0 auto; background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: 24px; }
    h1 { font-size: 20px; margin: 0 0 8px; }
    p { color: #8b949e; line-height: 1.5; }
    code { background: #0d1117; padding: 2px 6px; border-radius: 4px; color: #79c0ff; }
    button { background: #238636; color: #fff; border: 0; border-radius: 6px; padding: 12px 18px; font-size: 15px; font-weight: 600; cursor: pointer; }
    button:disabled { opacity: 0.5; cursor: wait; }
    progress { width: 100%; height: 14px; margin: 16px 0 8px; }
    #status { font-family: ui-monospace, monospace; font-size: 13px; color: #a5d6ff; white-space: pre-wrap; }
  </style>
</head>
<body>
  <div class="card">
    <h1>GARAM: ZERO HOUR — Chunked Workspace Export</h1>
    <p>Streams <code>GARAM-ZERO-HOUR-FULL-EXPORT.tar.gz</code> in 16 MiB parts over same-origin Preview (under Cloud Run&rsquo;s 32 MiB HTTP/1.1 cap) and writes the verified archive directly to disk.</p>
    <button id="btn">Download GARAM-ZERO-HOUR-FULL-EXPORT.tar.gz</button>
    <progress id="bar" value="0" max="100"></progress>
    <div id="status">Loading manifest...</div>
  </div>
  <script>
    const btn = document.getElementById('btn');
    const bar = document.getElementById('bar');
    const statusEl = document.getElementById('status');
    let manifest = null;

    fetch('/api/export/full/manifest', { cache: 'no-store' })
      .then((r) => r.json())
      .then((m) => {
        manifest = m;
        statusEl.textContent = 'Ready: ' + m.filename + ' (' + m.sizeBytes + ' bytes, ' + m.partCount + ' x 16 MiB parts)\\nSHA-256: ' + m.sha256;
      })
      .catch((err) => { statusEl.textContent = 'Manifest error: ' + err; });

    btn.addEventListener('click', async () => {
      if (!manifest) return;
      btn.disabled = true;
      try {
        let writable = null;
        const chunks = [];
        if ('showSaveFilePicker' in window) {
          const handle = await window.showSaveFilePicker({
            suggestedName: manifest.filename,
            types: [{ description: 'Gzipped tar archive', accept: { 'application/gzip': ['.tar.gz'] } }]
          });
          writable = await handle.createWritable();
        }
        let received = 0;
        for (let i = 0; i < manifest.partCount; i++) {
          const resp = await fetch('/api/export/full/part/' + i, { cache: 'no-store' });
          if (!resp.ok) throw new Error('Part ' + i + ' failed with HTTP ' + resp.status);
          const buf = await resp.arrayBuffer();
          if (writable) {
            await writable.write(buf);
          } else {
            chunks.push(buf);
          }
          received += buf.byteLength;
          bar.value = Math.round((received / manifest.sizeBytes) * 100);
          statusEl.textContent = 'Downloaded part ' + (i + 1) + '/' + manifest.partCount + ' (' + received + ' / ' + manifest.sizeBytes + ' bytes)';
        }
        if (writable) {
          await writable.close();
          statusEl.textContent = 'Saved ' + manifest.filename + ' (' + received + ' bytes).\\nExpected SHA-256: ' + manifest.sha256;
        } else {
          const blob = new Blob(chunks, { type: 'application/gzip' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = manifest.filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 60000);
          statusEl.textContent = 'Triggered save for ' + manifest.filename + ' (' + received + ' bytes).\\nExpected SHA-256: ' + manifest.sha256;
        }
      } catch (err) {
        statusEl.textContent = 'Download error: ' + (err && err.message ? err.message : err);
      } finally {
        btn.disabled = false;
      }
    });
  </script>
</body>
</html>`;
}

async function streamFileSlice(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  archivePath: string,
  start: number,
  end: number,
  headers: Record<string, string>
): Promise<void> {
  req.setTimeout(0);
  res.setTimeout(0);

  res.writeHead(headers['Content-Range'] ? 206 : 200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const readStream = fs.createReadStream(archivePath, {
    start,
    end,
    highWaterMark: 256 * 1024,
  });

  try {
    await pipeline(readStream, res);
  } catch (err) {
    readStream.destroy();
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== 'ERR_STREAM_PREMATURE_CLOSE' && code !== 'ECONNRESET') {
      console.error('[GARAM Server] Error streaming export archive:', err);
    }
    if (!res.headersSent) {
      res.writeHead(500, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify({ error: 'Failed to stream export archive' }));
    } else if (!res.destroyed) {
      res.destroy();
    }
  }
}

export async function handleExportRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  corsOrigin = '*'
): Promise<boolean> {
  const reqPath = (req.url || '/').split('?')[0];
  if (
    reqPath !== '/api/export/full' &&
    reqPath !== '/api/export/full/manifest' &&
    reqPath !== '/api/export/full/download' &&
    !reqPath.startsWith('/api/export/full/part/')
  ) {
    return false;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {
      Allow: 'GET, HEAD, OPTIONS',
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': corsOrigin,
    });
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return true;
  }

  if (reqPath === '/api/export/full/download') {
    const html = buildDownloaderHtml();
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': String(Buffer.byteLength(html)),
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': corsOrigin,
    });
    if (req.method === 'HEAD') res.end();
    else res.end(html);
    return true;
  }

  const archivePath = resolveExportArchivePath();
  if (!archivePath) {
    res.writeHead(404, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': corsOrigin,
    });
    res.end(JSON.stringify({ error: 'Export archive not found' }));
    return true;
  }

  let stat: fs.Stats;
  try {
    stat = await fs.promises.stat(archivePath);
    if (!stat.isFile() || stat.size <= 0) throw new Error('Invalid export archive file');
  } catch {
    res.writeHead(404, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': corsOrigin,
    });
    res.end(JSON.stringify({ error: 'Export archive not accessible' }));
    return true;
  }

  if (reqPath === '/api/export/full/manifest') {
    const sha256 = await computeArchiveSha256(archivePath, stat);
    const partCount = Math.ceil(stat.size / EXPORT_PART_BYTES);
    const payload = JSON.stringify({
      filename: EXPORT_ARCHIVE_FILENAME,
      sizeBytes: stat.size,
      sha256,
      partSizeBytes: EXPORT_PART_BYTES,
      partCount,
      directUrl: '/api/export/full',
      downloaderUrl: '/api/export/full/download',
    });
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Content-Length': String(Buffer.byteLength(payload)),
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': corsOrigin,
    });
    if (req.method === 'HEAD') res.end();
    else res.end(payload);
    return true;
  }

  if (reqPath.startsWith('/api/export/full/part/')) {
    const partCount = Math.ceil(stat.size / EXPORT_PART_BYTES);
    const rawIdx = reqPath.slice('/api/export/full/part/'.length);
    const partIndex = Number(rawIdx);
    if (!/^\d+$/.test(rawIdx) || !Number.isInteger(partIndex) || partIndex < 0 || partIndex >= partCount) {
      res.writeHead(400, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': corsOrigin,
      });
      res.end(JSON.stringify({ error: 'Invalid export part index', partCount }));
      return true;
    }

    const start = partIndex * EXPORT_PART_BYTES;
    const end = Math.min(stat.size - 1, start + EXPORT_PART_BYTES - 1);
    const length = end - start + 1;

    await streamFileSlice(req, res, archivePath, start, end, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${EXPORT_ARCHIVE_FILENAME}.part${String(partIndex).padStart(3, '0')}"`,
      'Content-Length': String(length),
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
      'X-Content-Type-Options': 'nosniff',
      'X-Export-Part-Index': String(partIndex),
      'X-Export-Part-Count': String(partCount),
      'Access-Control-Allow-Origin': corsOrigin,
    });
    return true;
  }

  // Primary endpoint: GET / HEAD /api/export/full (full stream or RFC 9110 Range 206 Partial Content)
  const rawRange = typeof req.headers.range === 'string' ? req.headers.range : null;
  if (rawRange) {
    const parsedRange = parseSingleByteRange(rawRange, stat.size);
    if (parsedRange === 'unsatisfiable') {
      res.writeHead(416, {
        'Content-Range': `bytes */${stat.size}`,
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': corsOrigin,
      });
      res.end();
      return true;
    }
    if (parsedRange) {
      const length = parsedRange.end - parsedRange.start + 1;
      await streamFileSlice(req, res, archivePath, parsedRange.start, parsedRange.end, {
        'Content-Type': 'application/gzip',
        'Content-Disposition': `attachment; filename="${EXPORT_ARCHIVE_FILENAME}"`,
        'Content-Length': String(length),
        'Content-Range': `bytes ${parsedRange.start}-${parsedRange.end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
        'X-Accel-Buffering': 'no',
        'X-Content-Type-Options': 'nosniff',
        'Access-Control-Allow-Origin': corsOrigin,
        'Access-Control-Expose-Headers':
          'Content-Length, Content-Disposition, Content-Range, Accept-Ranges',
      });
      return true;
    }
  }

  await streamFileSlice(req, res, archivePath, 0, stat.size - 1, {
    'Content-Type': 'application/gzip',
    'Content-Disposition': `attachment; filename="${EXPORT_ARCHIVE_FILENAME}"`,
    'Content-Length': String(stat.size),
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'X-Accel-Buffering': 'no',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': corsOrigin,
    'Access-Control-Expose-Headers':
      'Content-Length, Content-Disposition, Content-Range, Accept-Ranges',
  });
  return true;
}
