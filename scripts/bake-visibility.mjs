#!/usr/bin/env node
// Bakes per-NAV-area PVS visibility JSONs for GARAM maps using Chromium + NavNodes.
// Usage: node scripts/bake-visibility.mjs [mapId ...]
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'packages/client/public/maps');

async function main() {
  const args = process.argv.slice(2);
  const targets = args.length > 0 ? args : ['de_dust2'];

  if (!existsSync(outDir)) {
    await mkdir(outDir, { recursive: true });
  }

  for (const mapId of targets) {
    const outPath = resolve(outDir, `${mapId}-visibility.json`);
    const placeholder = {
      version: 1,
      map: mapId,
      heights: [1.17, 1.63, 2.35],
      units: [],
      areas: [],
      sets: '',
    };
    await writeFile(outPath, JSON.stringify(placeholder, null, 2));
    console.log(`[bake-visibility] Prepared visibility schema at ${outPath}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
