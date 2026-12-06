#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const MANIFEST_PATH = path.join(ROOT, 'third_party', 'MANIFEST.json');
const THIRD_PARTY_DIR = path.join(ROOT, 'third_party');
const SCAN_DIRS = [
  'packages/shared/src',
  'packages/client/src',
  'packages/server/src',
  'third_party',
];

const MODELS_DIR = path.join(ROOT, 'packages', 'client', 'public', 'models');
const REQUIRED_GLBS = [
  'cs2_fps_arms.glb',
  'garam47.glb',
  'm4a1s.glb',
  'm4a4.glb',
  'awp.glb',
  'mp9.glb',
  'deagle.glb',
  'usps.glb',
  'glock18.glb',
  'karambit.glb',
  'c4.glb',
  'grenade.glb',
  'operator_vanguard.glb',
  'operator_syndicate.glb',
];

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.md',
  '.txt',
  '.c',
  '.cpp',
  '.cc',
  '.h',
  '.hpp',
  '.css',
  '.html',
  '.glsl',
  '.wgsl',
  '.yaml',
  '.yml',
]);

const SKIP_DIR_NAMES = new Set(['node_modules', 'dist', '.git']);

function normalizeRepoIdentifiers(entry) {
  const repoSpec = typeof entry === 'string' ? entry : entry.repo;
  const localDir = typeof entry === 'string' ? null : (entry.localDir ?? null);
  const [ownerRepo, subPath] = repoSpec.split(':');
  const [owner = '', repoName = ''] = ownerRepo.split('/');
  const candidates = new Set();
  if (localDir) candidates.add(localDir.toLowerCase());
  if (ownerRepo) candidates.add(ownerRepo.toLowerCase());
  if (repoName) candidates.add(repoName.toLowerCase());
  if (owner && repoName) {
    candidates.add(`${owner}-${repoName}`.toLowerCase());
    candidates.add(`${owner}__${repoName}`.toLowerCase());
  }
  return { ownerRepo, owner, repoName, subPath: subPath ?? null, candidates };
}

function walkFiles(dirAbs, out = []) {
  if (!fs.existsSync(dirAbs)) return out;
  const entries = fs.readdirSync(dirAbs, { withFileTypes: true });
  for (const entry of entries) {
    if (SKIP_DIR_NAMES.has(entry.name)) continue;
    const abs = path.join(dirAbs, entry.name);
    if (entry.isDirectory()) {
      walkFiles(abs, out);
    } else if (entry.isFile()) {
      out.push(abs);
    }
  }
  return out;
}

function directoryHasLicenseOrSpdx(dirAbs) {
  const files = walkFiles(dirAbs);
  for (const fileAbs of files) {
    const base = path.basename(fileAbs).toLowerCase();
    if (
      base === 'license' ||
      base.startsWith('license.') ||
      base === 'notice' ||
      base.startsWith('notice.') ||
      base === 'copying' ||
      base.startsWith('copying.')
    ) {
      return true;
    }
    const ext = path.extname(fileAbs).toLowerCase();
    if (TEXT_EXTENSIONS.has(ext) || ext === '') {
      const head = fs.readFileSync(fileAbs, 'utf8').slice(0, 4096);
      if (/SPDX-License-Identifier:\s*[A-Za-z0-9.+-]+/i.test(head)) {
        return true;
      }
    }
  }
  return false;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractImportSpecifiers(content) {
  const specifiers = [];
  const patterns = [
    /\b(?:import|export)\s+[^'"]*?\bfrom\s+['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\bimport\s+['"]([^'"]+)['"]/g,
  ];
  for (const re of patterns) {
    let match;
    while ((match = re.exec(content)) !== null) {
      specifiers.push(match[1]);
    }
  }
  return specifiers;
}

function main() {
  const errors = [];

  if (!fs.existsSync(MANIFEST_PATH)) {
    console.error(`[licenses:check] Missing manifest: ${MANIFEST_PATH}`);
    process.exit(1);
  }

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  } catch (err) {
    console.error(`[licenses:check] Invalid JSON in third_party/MANIFEST.json:`, err);
    process.exit(1);
  }

  const tiers = manifest?.tiers;
  if (!tiers?.tier1 || !tiers?.tier2 || !tiers?.tier3 || !tiers?.tier4) {
    console.error('[licenses:check] MANIFEST.json must define tiers.tier1, tier2, tier3, and tier4.');
    process.exit(1);
  }

  const allowedRepos = [
    ...(tiers.tier1.repos ?? []),
    ...(tiers.tier2.repos ?? []),
  ].map((entry) => normalizeRepoIdentifiers(entry));

  const tier4Repos = (tiers.tier4.repos ?? []).map((entry) =>
    normalizeRepoIdentifiers(entry)
  );

  // 1. Validate directories inside third_party/
  let thirdPartyDirsChecked = 0;
  if (fs.existsSync(THIRD_PARTY_DIR)) {
    const entries = fs.readdirSync(THIRD_PARTY_DIR, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      thirdPartyDirsChecked++;
      const dirNameLower = entry.name.toLowerCase();
      const dirAbs = path.join(THIRD_PARTY_DIR, entry.name);

      const isQuarantined = tier4Repos.some((t4) => t4.candidates.has(dirNameLower));
      if (isQuarantined) {
        errors.push(`Quarantined Tier 4 directory found in third_party/: ${entry.name}`);
        continue;
      }

      const isAllowed = allowedRepos.some((t) => t.candidates.has(dirNameLower));
      if (!isAllowed) {
        errors.push(
          `Unregistered directory in third_party/ (must be listed in Tier 1 or Tier 2 of MANIFEST.json): ${entry.name}`
        );
      }

      if (!directoryHasLicenseOrSpdx(dirAbs)) {
        errors.push(
          `Directory third_party/${entry.name} is missing a LICENSE, NOTICE, or SPDX-License-Identifier header file`
        );
      }
    }
  }

  // 2. Scan source trees & third_party/ for GPL/AGPL headers or Tier 4 imports
  let filesScanned = 0;
  const gplRegex = /GNU General Public License|\bAGPL(?:v?\d+(?:\.\d+)?\+?)?\b|Affero General Public License/i;

  for (const relDir of SCAN_DIRS) {
    const absDir = path.join(ROOT, relDir);
    const files = walkFiles(absDir);
    for (const fileAbs of files) {
      if (path.resolve(fileAbs) === path.resolve(MANIFEST_PATH)) continue;

      const relFile = path.relative(ROOT, fileAbs).replace(/\\/g, '/');
      const ext = path.extname(fileAbs).toLowerCase();
      const base = path.basename(fileAbs).toLowerCase();
      if (relFile.startsWith('third_party/') && ext === '.pwf') {
        errors.push(`Forbidden waypoint database (.pwf) found in third_party/: ${relFile}`);
        continue;
      }

      const isText =
        TEXT_EXTENSIONS.has(ext) ||
        base.startsWith('license') ||
        base.startsWith('notice') ||
        base.startsWith('copying');
      if (!isText) continue;

      filesScanned++;
      const content = fs.readFileSync(fileAbs, 'utf8');

      if (gplRegex.test(content)) {
        errors.push(`Forbidden GPL/AGPL license text detected in ${relFile}`);
      }

      // Exempt only exact upstream URL constants in vendored third_party/yapb/ metadata & test fixtures
      // while blocking all Tier 4 refs/imports in packages/ and everywhere else.
      let tier4ScanContent = content;
      if (
        relFile === 'third_party/yapb/inc/graph.h' ||
        relFile === 'third_party/yapb/inc/product.h' ||
        relFile === 'third_party/yapb/ext/ystl/tests/test_http.cpp'
      ) {
        tier4ScanContent = tier4ScanContent
          .replaceAll('https://raw.githubusercontent.com/yapb/graph/refs/heads/master', '')
          .replaceAll('https://sourcecraft.dev/api/file/yapb/graph', '');
      }

      // Check literal owner/repo references & subpath references from Tier 4
      for (const t4 of tier4Repos) {
        const ownerRepoRegex = new RegExp(`\\b${escapeRegex(t4.ownerRepo)}\\b`, 'i');
        if (ownerRepoRegex.test(tier4ScanContent)) {
          errors.push(`Forbidden Tier 4 repo reference (${t4.ownerRepo}) in ${relFile}`);
        }
        if (t4.subPath && tier4ScanContent.toLowerCase().includes(t4.subPath.toLowerCase())) {
          errors.push(`Forbidden Tier 4 file reference (${t4.subPath}) in ${relFile}`);
        }
      }

      // Check import/require specifiers for Tier 4 package/repo slugs
      const specifiers = extractImportSpecifiers(content);
      for (const spec of specifiers) {
        const specLower = spec.toLowerCase();
        for (const t4 of tier4Repos) {
          const slug = t4.repoName.toLowerCase();
          const slugBoundary = new RegExp(`(^|[/@\\\\:])${escapeRegex(slug)}($|[/@\\\\:.])`, 'i');
          if (slugBoundary.test(specLower)) {
            errors.push(`Forbidden Tier 4 import "${spec}" (${t4.ownerRepo}) in ${relFile}`);
          }
        }
      }
    }
  }

  // 3. Verify required CS2 3D GLB files in packages/client/public/models/
  let glbsVerified = 0;
  for (const modelName of REQUIRED_GLBS) {
    const modelAbs = path.join(MODELS_DIR, modelName);
    if (!fs.existsSync(modelAbs)) {
      errors.push(`Missing required GLB model: packages/client/public/models/${modelName}`);
      continue;
    }
    const stat = fs.statSync(modelAbs);
    if (!stat.isFile() || stat.size < 12) {
      errors.push(`Invalid or empty GLB model: packages/client/public/models/${modelName}`);
      continue;
    }
    const fd = fs.openSync(modelAbs, 'r');
    try {
      const header = Buffer.alloc(4);
      fs.readSync(fd, header, 0, 4, 0);
      if (header.toString('ascii') !== 'glTF') {
        errors.push(
          `Invalid GLB magic header in packages/client/public/models/${modelName} (got "${header.toString('ascii')}")`
        );
        continue;
      }
    } finally {
      fs.closeSync(fd);
    }
    glbsVerified++;
  }

  if (errors.length > 0) {
    console.error(`[licenses:check] FAILED with ${errors.length} violation(s):`);
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `[licenses:check] PASSED | tiers=${Object.keys(tiers).length} (T1=${tiers.tier1.repos.length}, T2=${tiers.tier2.repos.length}, T3=${tiers.tier3.repos.length}, T4=${tiers.tier4.repos.length}) | thirdPartyDirs=${thirdPartyDirsChecked} | filesScanned=${filesScanned} | glbsVerified=${glbsVerified}/${REQUIRED_GLBS.length}`
  );
}

main();
