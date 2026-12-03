#!/usr/bin/env node
/**
 * GARAM: ZERO HOUR — Complete Workspace Export Inventory & Integrity Verifier
 *
 * Scans the workspace recursively (including hidden directories such as
 * `.agents/`, `.github/`, root dotfiles, `apps/`, `docs/`, `packages/`,
 * `patches/`, `public/`, `scripts/`), computes SHA-256 checksums and metadata,
 * evaluates `.gitignore` and `.gitattributes` (Git LFS) rules, and either
 * writes `EXPORT_MANIFEST.json` (--generate) or verifies workspace
 * completeness against it (--verify).
 *
 * Usage:
 *   node scripts/export-audit.mjs --generate
 *   node scripts/export-audit.mjs --verify
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MANIFEST_FILENAME = 'EXPORT_MANIFEST.json';
const MANIFEST_PATH = path.join(ROOT, MANIFEST_FILENAME);

// Non-source container / tool-scratch directories that never belong in exports
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.gemini',
  '.claude',
  '.aistudio',
  '.playwright-cli',
  '.playwright-mcp',
  '.vitest',
  '.turbo',
  'logs',
  'artifacts',
]);

// Extensions tracked via Git LFS in `.gitattributes`
const LFS_EXTENSIONS = new Set([
  '.glb',
  '.gltf',
  '.glb.gz',
  '.bin.gz',
  '.bin',
  '.blend',
  '.hdr',
  '.exr',
  '.dds',
  '.ktx2',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.tga',
  '.wav',
  '.ogg',
  '.mp3',
  '.flac',
  '.mp4',
  '.webm',
  '.woff2',
  '.woff',
  '.ttf',
  '.otf',
  '.wasm',
]);

function toPosix(relPath) {
  return relPath.split(path.sep).join('/');
}

function walkWorkspace(dir, relPrefix = '') {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  const files = [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const nextAbs = path.join(dir, entry.name);
      const nextRel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      files.push(...walkWorkspace(nextAbs, nextRel));
    } else if (entry.isFile()) {
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (
        rel === MANIFEST_FILENAME ||
        rel === 'GARAM-ZERO-HOUR-FULL-EXPORT.tar.gz' ||
        rel === 'GARAM-ZERO-HOUR-FULL-EXPORT.inventory.json'
      ) {
        continue;
      }
      files.push({
        abs: path.join(dir, entry.name),
        rel: toPosix(rel),
      });
    }
  }
  return files;
}

function getCompoundExtension(relPath) {
  const base = path.posix.basename(relPath);
  if (base.endsWith('.glb.gz')) return '.glb.gz';
  if (base.endsWith('.bin.gz')) return '.bin.gz';
  if (base.endsWith('.d.ts.map')) return '.d.ts.map';
  if (base.endsWith('.d.ts')) return '.d.ts';
  if (base.endsWith('.d.mts')) return '.d.mts';
  if (base.endsWith('.js.map')) return '.js.map';
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return '(none)';
  return base.slice(dot).toLowerCase();
}

function isHiddenPath(relPath) {
  return relPath.split('/').some((seg) => seg.startsWith('.'));
}

function isSecretFile(relPath) {
  const base = path.posix.basename(relPath);
  if (base === '.env.example') return false;
  return base === '.env' || base.startsWith('.env.') || base.endsWith('.env');
}

function isBuildOutput(relPath) {
  return (
    relPath.startsWith('packages/shared/dist/') ||
    relPath.startsWith('packages/client/dist/') ||
    relPath.startsWith('packages/server/dist/') ||
    relPath.startsWith('apps/game/dist/') ||
    relPath.includes('/dist/')
  );
}

function classifyRequiredFor(relPath) {
  if (isSecretFile(relPath)) return ['local-env-secret'];
  if (isBuildOutput(relPath)) return ['generated-build-output'];
  if (relPath.startsWith('.github/workflows/') || relPath.startsWith('.github/')) {
    return ['ci-cd', 'development'];
  }
  if (relPath.startsWith('.agents/')) return ['development', 'documentation'];
  if (relPath.startsWith('docs/')) return ['documentation'];
  if (relPath.startsWith('patches/')) return ['build', 'development'];
  if (relPath.startsWith('scripts/')) return ['build', 'development', 'testing'];
  if (
    relPath.includes('/__tests__/') ||
    relPath.endsWith('.test.ts') ||
    relPath.endsWith('.spec.ts') ||
    relPath === 'vitest.config.ts'
  ) {
    return ['testing', 'development'];
  }
  if (
    relPath.startsWith('packages/assets/public/') ||
    relPath.startsWith('packages/client/public/') ||
    relPath.startsWith('public/') ||
    relPath.endsWith('.glb') ||
    relPath.endsWith('.glb.gz') ||
    relPath.endsWith('.bin.gz')
  ) {
    return ['runtime', 'build'];
  }
  if (
    relPath.startsWith('packages/shared/src/') ||
    relPath.startsWith('packages/client/src/') ||
    relPath.startsWith('packages/server/src/') ||
    relPath.startsWith('apps/')
  ) {
    return ['development', 'build', 'runtime'];
  }
  if (
    relPath === 'package.json' ||
    relPath === 'bun.lock' ||
    relPath === 'bunfig.toml' ||
    relPath.startsWith('tsconfig') ||
    relPath === 'turbo.json' ||
    relPath === 'Dockerfile' ||
    relPath.startsWith('.')
  ) {
    return ['development', 'build'];
  }
  return ['documentation', 'development'];
}

function readCanonicalBytes(absPath, normalizeLf) {
  const buf = fs.readFileSync(absPath);
  if (!normalizeLf || buf.includes(0)) return buf;
  let hasCrLf = false;
  for (let i = 0; i + 1 < buf.length; i++) {
    if (buf[i] === 0x0d && buf[i + 1] === 0x0a) {
      hasCrLf = true;
      break;
    }
  }
  if (!hasCrLf) return buf;
  return Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
}

function parseLfsPointer(absPath) {
  try {
    const stat = fs.statSync(absPath);
    if (stat.size > 512) return null;
    const text = fs.readFileSync(absPath, 'utf8');
    if (!text.startsWith('version https://git-lfs.github.com/spec/v1')) return null;
    const oidMatch = text.match(/^oid sha256:([a-f0-9]{64})$/m);
    const sizeMatch = text.match(/^size (\d+)$/m);
    if (!oidMatch || !sizeMatch) return null;
    return { sha256: oidMatch[1], sizeBytes: Number(sizeMatch[1]) };
  } catch {
    return null;
  }
}

function sha256AndSize(absPath, normalizeLf) {
  const lfs = !normalizeLf ? parseLfsPointer(absPath) : null;
  if (lfs) return lfs;
  const buf = readCanonicalBytes(absPath, normalizeLf);
  const hash = crypto.createHash('sha256');
  hash.update(buf);
  return { sha256: hash.digest('hex'), sizeBytes: buf.length };
}

function computeGitIgnoreSet(rootDir) {
  const tmpGit = fs.mkdtempSync(path.join(os.tmpdir(), 'garam-git-check-'));
  try {
    execFileSync('git', ['init', '--bare', tmpGit], { stdio: 'ignore' });
    const out = execFileSync(
      'git',
      ['ls-files', '-o', '--ignored', '--exclude-standard'],
      {
        cwd: rootDir,
        env: {
          ...process.env,
          GIT_DIR: tmpGit,
          GIT_WORK_TREE: rootDir,
        },
        maxBuffer: 64 * 1024 * 1024,
        encoding: 'utf8',
      }
    );
    return new Set(
      out
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
    );
  } finally {
    fs.rmSync(tmpGit, { recursive: true, force: true });
  }
}

function readExternalPackSummary() {
  const releasePacksPath = path.join(ROOT, 'packages/assets/release-packs.json');
  const zipIndexPath = path.join(ROOT, 'packages/assets/cs2go-zip-index.json');
  const summary = {
    releaseTag: null,
    releasePartsCount: 0,
    releaseCompressedBytes: 0,
    releaseFileCount: 0,
    zipIndexEntriesCount: 0,
  };
  if (fs.existsSync(releasePacksPath)) {
    const j = JSON.parse(fs.readFileSync(releasePacksPath, 'utf8'));
    summary.releaseTag = j.tag ?? null;
    if (Array.isArray(j.parts)) {
      summary.releasePartsCount = j.parts.length;
      for (const p of j.parts) {
        summary.releaseCompressedBytes += Number(p.bytes || 0);
        summary.releaseFileCount += Number(p.files || 0);
      }
    }
  }
  if (fs.existsSync(zipIndexPath)) {
    const j = JSON.parse(fs.readFileSync(zipIndexPath, 'utf8'));
    const entries = j.entries || j.files || j;
    summary.zipIndexEntriesCount = Array.isArray(entries)
      ? entries.length
      : Object.keys(entries || {}).length;
  }
  return summary;
}

function buildManifest() {
  const scanned = walkWorkspace(ROOT);
  const ignoredSet = computeGitIgnoreSet(ROOT);

  const records = [];
  const summary = {
    totalWorkspaceFiles: 0,
    totalWorkspaceBytes: 0,
    hiddenFilesCount: 0,
    gitTrackedTextFilesCount: 0,
    gitTrackedTextBytes: 0,
    gitLfsFilesCount: 0,
    gitLfsBytes: 0,
    excludedSecretFilesCount: 0,
    excludedBuildOutputFilesCount: 0,
    excludedBuildOutputBytes: 0,
    excludedRuntimeAssetsCount: 0,
    largestFilePath: null,
    largestFileBytes: 0,
  };

  for (const item of scanned) {
    const stat = fs.statSync(item.abs);
    const sizeBytes = stat.size;
    const ext = getCompoundExtension(item.rel);
    const hidden = isHiddenPath(item.rel);
    const secret = isSecretFile(item.rel);
    const gitIgnored = ignoredSet.has(item.rel);
    const isLfs = !secret && !gitIgnored && LFS_EXTENSIONS.has(ext);
    const requiredFor = classifyRequiredFor(item.rel);

    let exportDestination = 'git';
    if (secret) exportDestination = 'excluded-secret';
    else if (gitIgnored && isBuildOutput(item.rel)) exportDestination = 'excluded-build-output';
    else if (gitIgnored) exportDestination = 'excluded-other';
    else if (isLfs) exportDestination = 'git-lfs';

    const normalizeLf = exportDestination === 'git' && !LFS_EXTENSIONS.has(ext);
    const skipHash = secret || exportDestination === 'excluded-build-output';
    const computed = skipHash ? { sha256: null, sizeBytes: stat.size } : sha256AndSize(item.abs, normalizeLf);
    const effectiveSize = computed.sizeBytes;

    const record = {
      path: item.rel,
      sizeBytes: effectiveSize,
      fileType: ext,
      // Never hash or expose secrets inside the exported manifest
      sha256: computed.sha256,
      requiredFor,
      hidden,
      gitIgnored,
      exportDestination,
    };

    records.push(record);

    summary.totalWorkspaceFiles++;
    summary.totalWorkspaceBytes += effectiveSize;
    if (hidden) summary.hiddenFilesCount++;
    if (effectiveSize > summary.largestFileBytes) {
      summary.largestFileBytes = effectiveSize;
      summary.largestFilePath = item.rel;
    }

    if (exportDestination === 'excluded-secret') {
      summary.excludedSecretFilesCount++;
    } else if (exportDestination === 'excluded-build-output') {
      summary.excludedBuildOutputFilesCount++;
      summary.excludedBuildOutputBytes += effectiveSize;
    } else if (exportDestination === 'excluded-other') {
      summary.excludedRuntimeAssetsCount++;
    } else if (exportDestination === 'git-lfs') {
      summary.gitLfsFilesCount++;
      summary.gitLfsBytes += effectiveSize;
    } else {
      summary.gitTrackedTextFilesCount++;
      summary.gitTrackedTextBytes += effectiveSize;
    }
  }

  return {
    schemaVersion: 1,
    project: 'GARAM: ZERO HOUR',
    manifestPath: MANIFEST_FILENAME,
    excludedTransientDirectories: [...SKIP_DIRS],
    summary,
    githubQuotas: {
      singleGitBlobHardLimitBytes: 100 * 1024 * 1024,
      largestWorkspaceFileBytes: summary.largestFileBytes,
      exceedsSingleBlobLimit: summary.largestFileBytes >= 100 * 1024 * 1024,
      freeLfsStorageQuotaBytes: 1024 * 1024 * 1024,
      currentWorkspaceLfsBytes: summary.gitLfsBytes,
      fitsFreeLfsStorageQuota: summary.gitLfsBytes <= 1024 * 1024 * 1024,
      externalReleases: readExternalPackSummary(),
    },
    files: records,
  };
}

function runGenerate() {
  const manifest = buildManifest();
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(
    `[export-audit] Generated ${MANIFEST_FILENAME}: ` +
      `${manifest.summary.totalWorkspaceFiles} files ` +
      `(${(manifest.summary.totalWorkspaceBytes / (1024 * 1024)).toFixed(2)} MiB), ` +
      `git=${manifest.summary.gitTrackedTextFilesCount}, ` +
      `git-lfs=${manifest.summary.gitLfsFilesCount} ` +
      `(${(manifest.summary.gitLfsBytes / (1024 * 1024)).toFixed(2)} MiB), ` +
      `hidden=${manifest.summary.hiddenFilesCount}, ` +
      `excludedRuntimeAssets=${manifest.summary.excludedRuntimeAssetsCount}`
  );
}

function runVerify() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    console.error(`[export-audit] Missing ${MANIFEST_FILENAME}. Run --generate first.`);
    process.exit(1);
  }
  const recorded = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const current = buildManifest();

  const recordedByPath = new Map(recorded.files.map((f) => [f.path, f]));
  const currentByPath = new Map(current.files.map((f) => [f.path, f]));
  const errors = [];

  // 1. Check required hidden directories and root dotfiles
  for (const requiredPrefix of [
    '.agents/',
    '.github/',
    'apps/',
    'docs/',
    'packages/',
    'patches/',
    'public/',
    'scripts/',
  ]) {
    const count = current.files.filter((f) => f.path.startsWith(requiredPrefix)).length;
    if (count === 0) {
      errors.push(`Missing required workspace directory contents: ${requiredPrefix}`);
    }
  }

  // 2. Check no runtime assets are silently excluded by .gitignore
  const wronglyIgnored = current.files.filter((f) => f.exportDestination === 'excluded-other');
  if (wronglyIgnored.length > 0) {
    errors.push(
      `${wronglyIgnored.length} non-build/non-secret workspace files are excluded by .gitignore (sample: ${wronglyIgnored
        .slice(0, 5)
        .map((x) => x.path)
        .join(', ')})`
    );
  }

  // 3. Ensure .env remains excluded if present
  const envFile = currentByPath.get('.env');
  if (envFile && envFile.exportDestination !== 'excluded-secret') {
    errors.push('.env file is NOT excluded from export/Git tracking!');
  }

  // 4. Verify all manifested non-build files exist with identical size & SHA-256
  for (const [p, rec] of recordedByPath) {
    if (rec.exportDestination === 'excluded-build-output') continue;
    if (rec.exportDestination === 'excluded-secret') continue;
    const cur = currentByPath.get(p);
    if (!cur) {
      errors.push(`Missing manifested file: ${p}`);
      continue;
    }
    if (cur.sizeBytes !== rec.sizeBytes) {
      errors.push(`Size mismatch for ${p}: expected ${rec.sizeBytes}, got ${cur.sizeBytes}`);
    } else if (cur.sha256 !== rec.sha256) {
      errors.push(`SHA-256 mismatch for ${p}: expected ${rec.sha256}, got ${cur.sha256}`);
    }
    if (cur.exportDestination !== rec.exportDestination) {
      errors.push(
        `Export destination mismatch for ${p}: expected ${rec.exportDestination}, got ${cur.exportDestination}`
      );
    }
  }

  // 5. Check for unmanifested non-build files on disk (and verify any dist/ files are properly ignored)
  for (const [p, cur] of currentByPath) {
    if (isBuildOutput(p)) {
      if (cur.exportDestination !== 'excluded-build-output') {
        errors.push(`Generated build output is not ignored by .gitignore: ${p}`);
      }
      continue;
    }
    if (cur.exportDestination === 'excluded-secret') continue;
    if (!recordedByPath.has(p)) {
      errors.push(`Unmanifested file on disk (run --generate after edits): ${p}`);
    }
  }

  if (errors.length > 0) {
    console.error(`[export-audit] VERIFICATION FAILED (${errors.length} errors):`);
    for (const err of errors.slice(0, 25)) console.error(`  - ${err}`);
    process.exit(1);
  }

  console.log(
    `[export-audit] VERIFIED ${recorded.files.length} workspace files ` +
      `(${current.summary.gitTrackedTextFilesCount} git, ` +
      `${current.summary.gitLfsFilesCount} git-lfs, ` +
      `${current.summary.hiddenFilesCount} hidden, 0 omitted runtime assets).`
  );
}

const arg = process.argv[2];
if (arg === '--generate') {
  runGenerate();
} else if (arg === '--verify') {
  runVerify();
} else {
  console.error('Usage: node scripts/export-audit.mjs [--generate | --verify]');
  process.exit(1);
}
