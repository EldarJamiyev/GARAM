#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'packages', 'client', 'public');
const manifestPath = path.join(publicDir, 'cs2go-assets.json');

const REQUIRED_PATHS = [
  'fonts/cs2/stratum2-regular.woff2',
  'fonts/cs2/stratum2-bold.woff2',
  'icons/headshot.png',
  'icons/wallbang.png',
  'icons/noscope.png',
  'icons/team-ct.png',
  'icons/team-t.png',
  'effects/tracer-core.png',
  'effects/tracer-glow.png',
  'maps/cs2go/dust2-bomb.bin.gz',
  'maps/cs2go/dust2-radar.png',
  'maps/cs2go/nuke-radar.png',
  'maps/cs2go/nuke-lower-radar.png',
  'skins/catalog.json',
  'ui/match/dead.svg',
  'ui/match/bot.svg',
  'ui/match/timer.svg',
  'ui/match/star.svg',
  'ui/radar/death.svg',
  'ui/radar/player-above.png',
  'ui/radar/player-below.png',
  'sw.js',
];

function sha256File(filePath) {
  const bytes = fs.readFileSync(filePath);
  return {
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    bytes: bytes.byteLength,
  };
}

function main() {
  const missing = [];
  const revisions = {};

  for (const rel of REQUIRED_PATHS) {
    const abs = path.join(publicDir, rel);
    if (!fs.existsSync(abs)) {
      missing.push(rel);
      continue;
    }
    const stat = fs.statSync(abs);
    if (!stat.isFile() || stat.size === 0) {
      missing.push(`${rel} (empty or non-file)`);
      continue;
    }
    revisions[`/${rel}`] = sha256File(abs);
  }

  let manifestFiles = 0;
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (Array.isArray(manifest.files)) {
      for (const entry of manifest.files) {
        manifestFiles++;
        const rel = typeof entry === 'string' ? entry : entry?.path;
        if (!rel) continue;
        const abs = path.join(publicDir, rel.replace(/^\/+/, ''));
        if (!fs.existsSync(abs)) {
          missing.push(`manifest:${rel}`);
        }
      }
    }
  }

  if (missing.length > 0) {
    console.error(`[assets-check] Missing or empty assets (${missing.length}):`, missing);
    process.exit(1);
  }

  console.log(
    `[assets-check] Verified ${REQUIRED_PATHS.length} critical runtime assets` +
      (manifestFiles > 0 ? ` + ${manifestFiles} manifest entries` : '') +
      '.'
  );
  return revisions;
}

main();
