#!/usr/bin/env node
/**
 * GARAM: ZERO HOUR — Kutuza CS2 GLB Asset Sync Helper
 * Downloads web-ready glTF 2.0 (.glb) models from the CORS-enabled `assets-glb` branch
 * listed in `packages/client/public/models/kutuza-manifest.json` into
 * `packages/client/public/models/kutuza/` for offline/local serving.
 *
 * Usage:
 *   node scripts/sync-kutuza-assets.mjs                 # sync all 163 GLBs
 *   node scripts/sync-kutuza-assets.mjs --only ak47,awp # sync specific model IDs
 *   node scripts/sync-kutuza-assets.mjs --category weapons
 *   node scripts/sync-kutuza-assets.mjs --list
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const manifestPath = path.join(repoRoot, 'packages/client/public/models/kutuza-manifest.json');
const destRoot = path.join(repoRoot, 'packages/client/public/models/kutuza');

function parseArgs(argv) {
  const opts = { only: null, category: null, subcategory: null, list: false, force: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--list') opts.list = true;
    else if (a === '--force') opts.force = true;
    else if (a === '--only' && argv[i + 1]) opts.only = new Set(argv[++i].split(',').map((s) => s.trim().toLowerCase()));
    else if (a === '--category' && argv[i + 1]) opts.category = argv[++i].trim().toLowerCase();
    else if (a === '--subcategory' && argv[i + 1]) opts.subcategory = argv[++i].trim().toLowerCase();
  }
  return opts;
}

async function downloadFile(urls, outPath) {
  for (const url of urls) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(120000) });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 12 || buf.subarray(0, 4).toString('ascii') !== 'glTF') continue;
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, buf);
      return { ok: true, bytes: buf.length, url };
    } catch {
      // try fallback URL
    }
  }
  return { ok: false };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  let items = manifest.models || [];

  if (opts.only) items = items.filter((m) => opts.only.has(m.id.toLowerCase()));
  if (opts.category) items = items.filter((m) => m.category.toLowerCase() === opts.category);
  if (opts.subcategory) items = items.filter((m) => m.subcategory.toLowerCase() === opts.subcategory);

  if (opts.list) {
    for (const m of items) {
      console.log(`${m.id.padEnd(36)} ${m.category}/${m.subcategory.padEnd(18)} ${(m.sizeBytes / 1e6).toFixed(2)} MB  ${m.url}`);
    }
    console.log(`Total: ${items.length} models`);
    return;
  }

  console.log(`[sync-kutuza-assets] Syncing ${items.length} model(s) into ${path.relative(repoRoot, destRoot)}...`);
  let downloaded = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < items.length; i++) {
    const m = items[i];
    const rel = m.glbPath.replace(/^models\//, '');
    const outPath = path.join(destRoot, rel);
    if (!opts.force && fs.existsSync(outPath) && fs.statSync(outPath).size === m.sizeBytes) {
      skipped++;
      continue;
    }
    const result = await downloadFile([m.url, m.rawUrl], outPath);
    if (result.ok) {
      downloaded++;
      console.log(`[${i + 1}/${items.length}] ✓ ${m.id} (${(result.bytes / 1e6).toFixed(2)} MB)`);
    } else {
      failed++;
      console.error(`[${i + 1}/${items.length}] ✗ Failed: ${m.id} (${m.url})`);
    }
  }

  console.log(`[sync-kutuza-assets] Done: downloaded=${downloaded}, skipped=${skipped}, failed=${failed}`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('[sync-kutuza-assets] Fatal error:', err);
  process.exit(1);
});
