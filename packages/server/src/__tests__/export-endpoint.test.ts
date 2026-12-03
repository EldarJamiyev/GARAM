import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import type { AddressInfo } from 'node:net';
import {
  EXPORT_ARCHIVE_FILENAME,
  EXPORT_PART_BYTES,
  handleExportRequest,
  resolveExportArchivePath,
} from '../exportRoute.js';

describe('GARAM Full Workspace Export HTTP Endpoint (/api/export/full)', () => {
  const servers: http.Server[] = [];
  let tempDir: string | null = null;
  let prevEnvPath: string | undefined;

  beforeAll(() => {
    prevEnvPath = process.env.GARAM_EXPORT_ARCHIVE_PATH;
    if (!resolveExportArchivePath()) {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'garam-export-endpoint-'));
      const syntheticArchive = path.join(tempDir, EXPORT_ARCHIVE_FILENAME);
      const headerGzip = zlib.gzipSync(Buffer.from('GARAM-ZERO-HOUR-EXPORT-TEST-HEADER', 'utf8'));
      const fd = fs.openSync(syntheticArchive, 'w');
      try {
        fs.writeSync(fd, headerGzip, 0, headerGzip.length, 0);
        const targetSize = 104 * 1024 * 1024 + 4096;
        fs.writeSync(fd, Buffer.from([0x00]), 0, 1, targetSize - 1);
      } finally {
        fs.closeSync(fd);
      }
      process.env.GARAM_EXPORT_ARCHIVE_PATH = syntheticArchive;
    }
  });

  afterAll(() => {
    if (prevEnvPath === undefined) {
      delete process.env.GARAM_EXPORT_ARCHIVE_PATH;
    } else {
      process.env.GARAM_EXPORT_ARCHIVE_PATH = prevEnvPath;
    }
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  afterEach(async () => {
    while (servers.length > 0) {
      const srv = servers.pop();
      if (srv) {
        await new Promise<void>((resolve) => srv.close(() => resolve()));
      }
    }
  });

  async function startTestServer(): Promise<string> {
    const srv = http.createServer(async (req, res) => {
      if (await handleExportRequest(req, res, '*')) return;
      res.writeHead(404);
      res.end();
    });
    servers.push(srv);
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
    const addr = srv.address() as AddressInfo;
    return `http://127.0.0.1:${addr.port}`;
  }

  it('resolves GARAM-ZERO-HOUR-FULL-EXPORT.tar.gz from repository root', () => {
    const resolved = resolveExportArchivePath();
    expect(resolved).not.toBeNull();
    expect(resolved?.endsWith(EXPORT_ARCHIVE_FILENAME)).toBe(true);
  });

  it('serves HEAD and Range GET on /api/export/full with gzip headers and 1f 8b magic bytes', async () => {
    const base = await startTestServer();

    const headResp = await fetch(`${base}/api/export/full`, { method: 'HEAD' });
    expect(headResp.status).toBe(200);
    expect(headResp.headers.get('content-type')).toBe('application/gzip');
    expect(headResp.headers.get('content-disposition')).toBe(
      `attachment; filename="${EXPORT_ARCHIVE_FILENAME}"`
    );
    expect(headResp.headers.get('cache-control')).toBe('no-store');
    expect(headResp.headers.get('accept-ranges')).toBe('bytes');
    expect(headResp.headers.get('x-accel-buffering')).toBe('no');

    const totalLen = Number(headResp.headers.get('content-length'));
    expect(totalLen).toBeGreaterThan(100 * 1024 * 1024);

    const rangeResp = await fetch(`${base}/api/export/full`, {
      headers: { Range: 'bytes=0-1023' },
    });
    expect(rangeResp.status).toBe(206);
    expect(rangeResp.headers.get('content-type')).toBe('application/gzip');
    expect(rangeResp.headers.get('content-range')).toBe(`bytes 0-1023/${totalLen}`);
    const slice = new Uint8Array(await rangeResp.arrayBuffer());
    expect(slice.byteLength).toBe(1024);
    expect(slice[0]).toBe(0x1f);
    expect(slice[1]).toBe(0x8b);
  });

  it('exposes /api/export/full/manifest and 16 MiB part streams under Cloud Run 32 MiB limit', async () => {
    const base = await startTestServer();
    const manifestResp = await fetch(`${base}/api/export/full/manifest`);
    expect(manifestResp.status).toBe(200);
    const manifest = (await manifestResp.json()) as {
      filename: string;
      sizeBytes: number;
      sha256: string;
      partSizeBytes: number;
      partCount: number;
    };
    expect(manifest.filename).toBe(EXPORT_ARCHIVE_FILENAME);
    expect(manifest.partSizeBytes).toBe(EXPORT_PART_BYTES);
    expect(manifest.partCount).toBe(Math.ceil(manifest.sizeBytes / EXPORT_PART_BYTES));
    expect(manifest.sha256).toMatch(/^[a-f0-9]{64}$/);

    const part0Head = await fetch(`${base}/api/export/full/part/0`, { method: 'HEAD' });
    expect(part0Head.status).toBe(200);
    expect(Number(part0Head.headers.get('content-length'))).toBe(EXPORT_PART_BYTES);
    expect(Number(part0Head.headers.get('content-length'))).toBeLessThan(32 * 1024 * 1024);
  });
});
