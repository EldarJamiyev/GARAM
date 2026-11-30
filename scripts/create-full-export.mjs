#!/usr/bin/env node
/**
 * GARAM: ZERO HOUR — Complete Full-Workspace Export Archive Builder & SHA-256 Verifier
 *
 * Walks the actual filesystem from project root (NOT `.gitignore`), includes all
 * source code, apps, packages, docs, public assets, patches, scripts, hidden
 * project directories (`.agents/`, `.github/`, root dotfiles including `.env.example`),
 * binary assets, AND existing `dist/` directories, excluding ONLY:
 *   - `node_modules/` directories
 *   - `.git/` metadata
 *   - Real `.env` secret files (while retaining `.env.example`)
 *   - Temporary caches and disposable execution artifacts
 *
 * Writes `GARAM-ZERO-HOUR-FULL-EXPORT.tar.gz` and
 * `GARAM-ZERO-HOUR-FULL-EXPORT.inventory.json` to the project root, extracts
 * the archive into an isolated temp directory, and verifies 100% file path
 * and SHA-256 parity for every included file before cleaning only the temp dir.
 *
 * Usage:
 *   node scripts/create-full-export.mjs
 *   node scripts/create-full-export.mjs --verify-only
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const ARCHIVE_FILENAME = 'GARAM-ZERO-HOUR-FULL-EXPORT.tar.gz';
const INVENTORY_FILENAME = 'GARAM-ZERO-HOUR-FULL-EXPORT.inventory.json';
const ARCHIVE_PATH = path.join(ROOT, ARCHIVE_FILENAME);
const INVENTORY_PATH = path.join(ROOT, INVENTORY_FILENAME);

const EXCLUDED_DIR_NAMES = new Set([
  'node_modules',
  '.git',
  '.aistudio',
  '.playwright-cli',
  '.playwright-mcp',
  '.vitest',
  '.turbo',
  '.cache',
  '.tmp_sketchfab',
  '.tmp_release_packs',
  'test-results',
  'playwright-report',
  'artifacts',
]);

const EXCLUDED_OUTPUT_FILES = new Set([ARCHIVE_FILENAME, INVENTORY_FILENAME]);

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function isSecretEnvFile(filename) {
  if (filename === '.env.example') return false;
  return (
    filename === '.env' ||
    filename.startsWith('.env.') ||
    filename.endsWith('.env')
  );
}

function isDisposableFile(filename) {
  return filename.endsWith('.log') || filename.endsWith('.tmp');
}

function sha256File(absPath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(absPath, 'r');
  const buf = Buffer.allocUnsafe(1024 * 1024);
  try {
    let bytesRead = 0;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(bytesRead === buf.length ? buf : buf.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function walkFilesystem() {
  const included = [];
  const excluded = [];

  function walkExcludedTree(absDir, relPrefix, reason) {
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const abs = path.join(absDir, entry.name);
      const rel = toPosix(relPrefix ? `${relPrefix}/${entry.name}` : entry.name);
      if (entry.isDirectory()) {
        walkExcludedTree(abs, rel, reason);
      } else if (entry.isFile() || entry.isSymbolicLink()) {
        const sizeBytes = entry.isSymbolicLink() ? 0 : fs.statSync(abs).size;
        excluded.push({ path: rel, sizeBytes, reason });
      }
    }
  }

  function walkDir(absDir, relPrefix = '') {
    const entries = fs.readdirSync(absDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const abs = path.join(absDir, entry.name);
      const rel = toPosix(relPrefix ? `${relPrefix}/${entry.name}` : entry.name);

      if (entry.isDirectory()) {
        if (entry.name === 'node_modules') {
          walkExcludedTree(abs, rel, 'node_modules');
          continue;
        }
        if (entry.name === '.git') {
          walkExcludedTree(abs, rel, 'git-metadata');
          continue;
        }
        if (EXCLUDED_DIR_NAMES.has(entry.name)) {
          walkExcludedTree(abs, rel, 'temp-cache-or-artifact');
          continue;
        }
        walkDir(abs, rel);
      } else if (entry.isFile()) {
        const sizeBytes = fs.statSync(abs).size;
        if (relPrefix === '' && EXCLUDED_OUTPUT_FILES.has(entry.name)) {
          excluded.push({ path: rel, sizeBytes, reason: 'export-output-self' });
          continue;
        }
        if (isSecretEnvFile(entry.name)) {
          excluded.push({ path: rel, sizeBytes, reason: 'secret-env' });
          continue;
        }
        if (isDisposableFile(entry.name)) {
          excluded.push({ path: rel, sizeBytes, reason: 'disposable-temp-log' });
          continue;
        }
        included.push({
          path: rel,
          sizeBytes,
          sha256: sha256File(abs),
        });
      }
    }
  }

  walkDir(ROOT);
  return { included, excluded };
}

function verifyArchiveAgainstInventory(inventory) {
  if (!fs.existsSync(ARCHIVE_PATH)) {
    throw new Error(`Archive not found at ${ARCHIVE_PATH}`);
  }

  // 1. Check archive listing with tar -tzf
  const rawList = execFileSync('tar', ['-tzf', ARCHIVE_PATH], {
    maxBuffer: 128 * 1024 * 1024,
    encoding: 'utf8',
  });
  const listedSet = new Set(
    rawList
      .split('\n')
      .map((s) => s.trim().replace(/^\.\//, ''))
      .filter(Boolean)
  );

  const expectedByPath = new Map(inventory.includedFiles.map((f) => [f.path, f]));
  const missingInTarList = [];
  const extraInTarList = [];

  for (const p of expectedByPath.keys()) {
    if (!listedSet.has(p)) missingInTarList.push(p);
  }
  for (const p of listedSet) {
    if (!expectedByPath.has(p)) extraInTarList.push(p);
  }
  if (missingInTarList.length > 0 || extraInTarList.length > 0) {
    throw new Error(
      `Archive listing mismatch: missing=${missingInTarList.length} (${missingInTarList.slice(0, 5).join(', ')}), ` +
        `extra=${extraInTarList.length} (${extraInTarList.slice(0, 5).join(', ')})`
    );
  }

  // 2. Full extraction and per-file byte + SHA-256 verification
  const extractDir = fs.mkdtempSync(path.join(os.tmpdir(), 'garam-full-export-verify-'));
  try {
    execFileSync('tar', ['-xzf', ARCHIVE_PATH, '-C', extractDir], {
      stdio: 'inherit',
    });

    const extractedFiles = new Map();
    function walkExtracted(absDir, relPrefix = '') {
      for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
        const abs = path.join(absDir, entry.name);
        const rel = toPosix(relPrefix ? `${relPrefix}/${entry.name}` : entry.name);
        if (entry.isDirectory()) {
          walkExtracted(abs, rel);
        } else if (entry.isFile()) {
          extractedFiles.set(rel, {
            abs,
            sizeBytes: fs.statSync(abs).size,
          });
        }
      }
    }
    walkExtracted(extractDir);

    const errors = [];
    for (const [rel, expected] of expectedByPath) {
      const actual = extractedFiles.get(rel);
      if (!actual) {
        errors.push(`Missing after extraction: ${rel}`);
        continue;
      }
      if (actual.sizeBytes !== expected.sizeBytes) {
        errors.push(`Size mismatch for ${rel}: expected ${expected.sizeBytes}, got ${actual.sizeBytes}`);
        continue;
      }
      const actualHash = sha256File(actual.abs);
      if (actualHash !== expected.sha256) {
        errors.push(`SHA-256 mismatch for ${rel}: expected ${expected.sha256}, got ${actualHash}`);
      }
    }
    for (const rel of extractedFiles.keys()) {
      if (!expectedByPath.has(rel)) {
        errors.push(`Unexpected extra file extracted: ${rel}`);
      }
    }

    if (errors.length > 0) {
      throw new Error(
        `Archive SHA-256 extraction verification failed (${errors.length} errors):\n` +
          errors.slice(0, 20).join('\n')
      );
    }
  } finally {
    fs.rmSync(extractDir, { recursive: true, force: true });
  }
}

function main() {
  const verifyOnly = process.argv.includes('--verify-only');

  if (verifyOnly) {
    if (!fs.existsSync(INVENTORY_PATH)) {
      throw new Error(`Missing inventory ${INVENTORY_PATH}`);
    }
    const inventory = JSON.parse(fs.readFileSync(INVENTORY_PATH, 'utf8'));
    verifyArchiveAgainstInventory(inventory);
    console.log(
      `[create-full-export] VERIFIED ${ARCHIVE_FILENAME}: ` +
        `${inventory.summary.includedFileCount} files, ` +
        `${inventory.summary.archiveBytes} bytes, ` +
        `sha256=${inventory.summary.archiveSha256}`
    );
    return;
  }

  console.log('[create-full-export] Walking actual workspace filesystem...');
  const { included, excluded } = walkFilesystem();

  const totalIncludedBytes = included.reduce((s, f) => s + f.sizeBytes, 0);
  const excludedByReason = {};
  for (const ex of excluded) {
    if (!excludedByReason[ex.reason]) {
      excludedByReason[ex.reason] = { count: 0, bytes: 0 };
    }
    excludedByReason[ex.reason].count++;
    excludedByReason[ex.reason].bytes += ex.sizeBytes;
  }

  // Write null-delimited file list so filenames containing spaces are handled safely
  const listPath = path.join(os.tmpdir(), `garam-full-export-paths-${process.pid}.nul`);
  fs.writeFileSync(listPath, included.map((f) => f.path).join('\0') + '\0');

  // Remove only a previous export tarball before writing fresh one (never touches project files)
  if (fs.existsSync(ARCHIVE_PATH)) {
    fs.unlinkSync(ARCHIVE_PATH);
  }

  console.log(`[create-full-export] Creating ${ARCHIVE_FILENAME} (${included.length} files)...`);
  try {
    execFileSync(
      'tar',
      ['-czf', ARCHIVE_PATH, '-C', ROOT, '--null', '--files-from', listPath],
      { cwd: ROOT, stdio: 'inherit' }
    );
  } finally {
    fs.rmSync(listPath, { force: true });
  }

  const archiveBytes = fs.statSync(ARCHIVE_PATH).size;
  const archiveSha256 = sha256File(ARCHIVE_PATH);

  const inventory = {
    schemaVersion: 1,
    archiveFile: ARCHIVE_FILENAME,
    generatedAt: new Date().toISOString(),
    summary: {
      archiveBytes,
      archiveMiB: Number((archiveBytes / (1024 * 1024)).toFixed(2)),
      archiveSha256,
      includedFileCount: included.length,
      includedUncompressedBytes: totalIncludedBytes,
      includedUncompressedMiB: Number((totalIncludedBytes / (1024 * 1024)).toFixed(2)),
      excludedFileCount: excluded.length,
      excludedByReason,
    },
    includedFiles: included,
    excludedFilesSummary: excluded.filter((e) => e.reason !== 'node_modules'),
  };

  fs.writeFileSync(INVENTORY_PATH, JSON.stringify(inventory, null, 2) + '\n', 'utf8');

  console.log('[create-full-export] Extracting and verifying 100% of SHA-256 checksums...');
  verifyArchiveAgainstInventory(inventory);

  console.log(
    `[create-full-export] SUCCESS:\n` +
      `  Archive:   ${ARCHIVE_PATH}\n` +
      `  Inventory: ${INVENTORY_PATH}\n` +
      `  Size:      ${archiveBytes} bytes (${inventory.summary.archiveMiB} MiB)\n` +
      `  SHA-256:   ${archiveSha256}\n` +
      `  Included:  ${included.length} files (${inventory.summary.includedUncompressedMiB} MiB uncompressed)\n` +
      `  Excluded:  ${excluded.length} files (${JSON.stringify(excludedByReason)})`
  );
}

main();
