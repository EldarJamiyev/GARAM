#!/usr/bin/env node
/**
 * GARAM: ZERO HOUR — Reproducible Complete Workspace Export & Restore Tool
 *
 * Avoids browser ZIP memory limits and dotfile stripping by streaming a deterministic
 * tar.gz archive of all project files (including hidden directories `.agents/`,
 * `.github/`, `.gitignore`, `.gitattributes`, etc.), while omitting secrets (`.env`),
 * `node_modules/`, and ephemeral build/test caches.
 *
 * Usage:
 *   node scripts/export-workspace.mjs --archive [output.tar.gz]
 *   node scripts/export-workspace.mjs --verify-archive <archive.tar.gz>
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(ROOT, 'EXPORT_MANIFEST.json');

function getExportFileList() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    throw new Error('EXPORT_MANIFEST.json missing. Run `node scripts/export-audit.mjs --generate` first.');
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const included = manifest.files
    .filter((f) => f.exportDestination === 'git' || f.exportDestination === 'git-lfs')
    .map((f) => f.path);
  included.push('EXPORT_MANIFEST.json');
  included.sort();
  return included;
}

function createArchive(outFileArg) {
  const outPath = path.resolve(
    ROOT,
    outFileArg || path.join(os.tmpdir(), 'garam-complete-export.tar.gz')
  );
  const files = getExportFileList();
  const listFile = path.join(os.tmpdir(), `garam-export-files-${process.pid}.txt`);
  fs.writeFileSync(listFile, files.join('\n') + '\n', 'utf8');
  try {
    execFileSync(
      'tar',
      ['-czf', outPath, '-C', ROOT, '--files-from', listFile],
      { stdio: 'inherit' }
    );
  } finally {
    fs.rmSync(listFile, { force: true });
  }
  const bytes = fs.statSync(outPath).size;
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(outPath)).digest('hex');
  console.log(
    `[export-workspace] Created ${outPath}: ${files.length} files, ` +
      `${(bytes / (1024 * 1024)).toFixed(2)} MiB, sha256=${sha256}`
  );
}

function verifyArchive(archiveArg) {
  if (!archiveArg) {
    throw new Error('Pass archive path: --verify-archive <path.tar.gz>');
  }
  const archivePath = path.resolve(ROOT, archiveArg);
  const expected = new Set(getExportFileList());
  const out = execFileSync('tar', ['-tzf', archivePath], {
    maxBuffer: 64 * 1024 * 1024,
    encoding: 'utf8',
  });
  const archived = new Set(
    out
      .split('\n')
      .map((s) => s.trim().replace(/^\.\//, ''))
      .filter(Boolean)
  );
  const missing = [...expected].filter((p) => !archived.has(p));
  const extra = [...archived].filter((p) => !expected.has(p));
  if (missing.length > 0 || extra.length > 0) {
    console.error(`[export-workspace] Archive mismatch: missing=${missing.length}, extra=${extra.length}`);
    if (missing.length > 0) console.error('Sample missing:', missing.slice(0, 10));
    if (extra.length > 0) console.error('Sample extra:', extra.slice(0, 10));
    process.exit(1);
  }
  console.log(`[export-workspace] Verified archive ${archivePath}: ${archived.size}/${expected.size} files present (100%).`);
}

const mode = process.argv[2];
if (mode === '--archive') {
  createArchive(process.argv[3]);
} else if (mode === '--verify-archive') {
  verifyArchive(process.argv[3]);
} else {
  console.error('Usage: node scripts/export-workspace.mjs [--archive [out.tar.gz] | --verify-archive <out.tar.gz>]');
  process.exit(1);
}
