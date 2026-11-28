#!/usr/bin/env node
/**
 * Syncs curated assets from https://github.com/3kh0/cs2go (or a local checkout)
 * into packages/client/public/. Keeps git-friendly core UI/HUD/font/icon/effect/
 * acoustic/shader packs local while also supporting heavy optional packs (`--all`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const publicDir = path.join(repoRoot, 'packages/client/public');
const RAW_BASE = 'https://raw.githubusercontent.com/3kh0/cs2go/main/packages/assets/public';

const CORE_GROUPS = [
  'fonts/OFL.txt',
  'fonts/cs2',
  'icons',
  'effects',
  'licenses/cs2-c4-damage',
  'audio/acoustics',
  'skins/shaders',
  'skins/catalog.json',
  'ui/match',
  'ui/inspect',
  'ui/radar',
  'ui/home',
  'maps/dust2-callouts.png',
];

const EXTRA_AUDIO_PREFIXES = [
  'audio/source/music-',
  'audio/source/ui-',
  'audio/source/bomb-',
  'audio/source/map-break-',
  'audio/source/map-door-',
  'audio/source/head.ogg',
  'audio/source/hit.ogg',
  'audio/source/healthshot-',
  'audio/source/dm-bonus-',
  'audio/source/damage-',
  'audio/source/death-',
  'audio/source/gear-',
  'audio/source/step-',
  'audio/source/c4-native.json',
  'audio/source/map-door-sounds.json',
  'audio/source/prop-break-sounds.json',
];

const MAP_SIDECAR_RE = /^models\/maps\/(dust2|nuke|inferno|mirage|cache|vertigo)-(bomb\.bin\.gz|doors\.json|config\.json|places\.json|radar\.png|lower-radar\.png)$/;

function findLocalClone() {
  const candidates = [
    process.env.CS2GO_LOCAL_DIR,
    'C:/Users/eldar/.gemini/antigravity/brain/c9e0df4b-3108-4449-b574-510a4a32614b/scratch/cs2go',
  ].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'packages/assets/manifest.json'))) return dir;
  }
  return null;
}

async function fetchManifest(localDir) {
  if (localDir) {
    return JSON.parse(fs.readFileSync(path.join(localDir, 'packages/assets/manifest.json'), 'utf8'));
  }
  const res = await fetch('https://raw.githubusercontent.com/3kh0/cs2go/main/packages/assets/manifest.json', {
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`Failed to fetch manifest: ${res.status}`);
  return res.json();
}

function selectAssetPaths(manifest, includeHeavy) {
  const paths = [];
  for (const rel of Object.keys(manifest.files)) {
    const inCore = CORE_GROUPS.some((g) => rel === g || rel.startsWith(`${g}/`));
    const inAudio = EXTRA_AUDIO_PREFIXES.some((p) => rel.startsWith(p));
    const isMapSidecar = MAP_SIDECAR_RE.test(rel);
    const isHeavy = includeHeavy && (rel.startsWith('models/gloves/') || rel.startsWith('models/grenades/'));
    if (inCore || inAudio || isMapSidecar || isHeavy) {
      paths.push(rel);
    }
  }
  return paths.sort();
}

async function fetchFromRemote(rel) {
  const url = `${RAW_BASE}/${rel}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  const includeHeavy = process.argv.includes('--all');
  const localDir = findLocalClone();
  const manifest = await fetchManifest(localDir);
  const targets = selectAssetPaths(manifest, includeHeavy);

  console.log(`[sync-cs2go] Syncing ${targets.length} assets (${localDir ? 'git clone + remote fallback' : 'remote'})...`);

  // If using local shallow/sparse clone, materialize only target dirs in one fast sparse-checkout update
  if (localDir) {
    const gitDirs = [
      'packages/assets/public/fonts',
      'packages/assets/public/icons',
      'packages/assets/public/effects',
      'packages/assets/public/licenses',
      'packages/assets/public/audio/acoustics',
      'packages/assets/public/audio/source',
      'packages/assets/public/skins/shaders',
      'packages/assets/public/skins/catalog.json',
      'packages/assets/public/ui/match',
      'packages/assets/public/ui/inspect',
      'packages/assets/public/ui/radar',
      'packages/assets/public/ui/home',
      'packages/assets/public/maps',
    ];
    try {
      execFileSync('git', ['-C', localDir, 'sparse-checkout', 'add', ...gitDirs], { stdio: 'pipe' });
    } catch {
      // Fall through cleanly to individual git show / HTTPS fetch
    }
  }

  let copied = 0;
  let skipped = 0;
  let failed = 0;

  // Map cs2go asset paths cleanly into GARAM's public/ layout
  const mapDestRel = (rel) => {
    if (rel.startsWith('models/maps/')) {
      return `maps/cs2go/${rel.slice('models/maps/'.length)}`;
    }
    if (rel.startsWith('audio/source/')) {
      return `audio/cs2go/${rel.slice('audio/source/'.length)}`;
    }
    if (rel.startsWith('audio/acoustics/')) {
      return `audio/cs2go/acoustics/${rel.slice('audio/acoustics/'.length)}`;
    }
    return rel;
  };

  for (const rel of targets) {
    const expectedSize = manifest.files[rel]?.bytes;
    const outPath = path.join(publicDir, mapDestRel(rel));
    if (fs.existsSync(outPath) && (!expectedSize || fs.statSync(outPath).size === expectedSize)) {
      skipped++;
      continue;
    }

    let bytes = null;
    if (localDir) {
      const localFile = path.join(localDir, 'packages/assets/public', rel);
      if (fs.existsSync(localFile)) {
        bytes = fs.readFileSync(localFile);
      } else {
        try {
          bytes = execFileSync('git', ['-C', localDir, 'show', `HEAD:packages/assets/public/${rel}`], {
            maxBuffer: 32 * 1024 * 1024,
            stdio: ['ignore', 'pipe', 'ignore'],
          });
        } catch {
          // fallback to remote
        }
      }
    }

    if (!bytes) {
      try {
        bytes = await fetchFromRemote(rel);
      } catch (err) {
        failed++;
        console.warn(`[sync-cs2go] Failed ${rel}: ${err.message}`);
        continue;
      }
    }

    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, bytes);
    copied++;
  }

  console.log(`[sync-cs2go] Complete: synced=${copied}, cached=${skipped}, failed=${failed}`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('[sync-cs2go] Fatal:', err);
  process.exit(1);
});
