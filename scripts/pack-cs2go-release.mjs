/**
 * Packages `packages/assets/public/` heavy binary asset directories into `< 1.8 GB`
 * GitHub Release zip volumes (`cs2go-assets-v1`) and downloads/unpacks them on fresh clones.
 *
 * Usage:
 *   node scripts/pack-cs2go-release.mjs --pack
 *   node scripts/pack-cs2go-release.mjs --fetch
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const ROOT = path.resolve(import.meta.dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'packages/assets/public');
const OUT_DIR = path.join(os.tmpdir(), 'garam-cs2go-release-packs');
const RELEASE_TAG = process.env.CS2GO_RELEASE_TAG || 'cs2go-assets-v1';
const RELEASE_BASE = `https://github.com/EldarJamiyev/GARAM/releases/download/${RELEASE_TAG}`;
const MAX_PACK_BYTES = 1650 * 1024 * 1024; // ~1.65 GB per zip (strictly < 2 GiB GitHub limit)

function walkFiles(dir, relPrefix = '') {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      results.push(...walkFiles(abs, rel));
    } else if (entry.isFile()) {
      const stat = fs.statSync(abs);
      results.push({ abs, rel, size: stat.size });
    }
  }
  return results;
}

function zipFileList(files, zipOut) {
  if (fs.existsSync(zipOut)) fs.unlinkSync(zipOut);
  if (process.platform === 'win32') {
    const manifestTxt = path.join(OUT_DIR, '_files.txt');
    fs.writeFileSync(
      manifestTxt,
      files.map((f) => `${f.abs}\t${f.rel}`).join('\n'),
      'utf8'
    );
    const psScript = path.join(OUT_DIR, '_zip.ps1');
    fs.writeFileSync(
      psScript,
      [
        'Add-Type -AssemblyName System.IO.Compression',
        'Add-Type -AssemblyName System.IO.Compression.FileSystem',
        `$zip = [System.IO.Compression.ZipFile]::Open('${zipOut.replace(/'/g, "''")}', 'Create')`,
        `foreach ($line in Get-Content -LiteralPath '${manifestTxt.replace(/'/g, "''")}' -Encoding UTF8) {`,
        '  $parts = $line -split "`t", 2',
        '  if ($parts.Length -eq 2) {',
        '    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $parts[0], $parts[1], [System.IO.Compression.CompressionLevel]::Fastest) | Out-Null',
        '  }',
        '}',
        '$zip.Dispose()',
      ].join('\n'),
      'utf8'
    );
    execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psScript], {
      stdio: 'inherit',
    });
    fs.rmSync(manifestTxt, { force: true });
    fs.rmSync(psScript, { force: true });
  } else {
    const staging = path.join(OUT_DIR, '_stage');
    fs.rmSync(staging, { recursive: true, force: true });
    for (const f of files) {
      const dst = path.join(staging, f.rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.linkSync(f.abs, dst);
    }
    execFileSync('zip', ['-r', '-1', zipOut, '.'], { cwd: staging, stdio: 'inherit' });
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

function runPack() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const all = walkFiles(PUBLIC_DIR).filter((f) => f.size > 0);
  // Group cleanly by logical pack bucket, automatically splitting any bucket > 1.65 GB
  const packs = [];
  let current = [];
  let currentBytes = 0;

  // Sort by relative path so related assets (audio, viewmodels, gloves, maps, skins) cluster cleanly
  all.sort((a, b) => a.rel.localeCompare(b.rel));
  for (const file of all) {
    if (current.length > 0 && currentBytes + file.size > MAX_PACK_BYTES) {
      packs.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(file);
    currentBytes += file.size;
  }
  if (current.length > 0) packs.push(current);

  const manifest = { tag: RELEASE_TAG, parts: [] };
  for (let i = 0; i < packs.length; i++) {
    const partName = `cs2go-assets-part-${String(i + 1).padStart(2, '0')}.zip`;
    const partPath = path.join(OUT_DIR, partName);
    console.log(`[pack-cs2go-release] Packing ${partName} (${packs[i].length} files)...`);
    zipFileList(packs[i], partPath);
    const bytes = fs.statSync(partPath).size;
    console.log(`[pack-cs2go-release] Created ${partName}: ${(bytes / (1024 * 1024)).toFixed(1)} MB`);
    manifest.parts.push({ name: partName, files: packs[i].length, bytes });
  }
  fs.writeFileSync(
    path.join(ROOT, 'packages/assets/release-packs.json'),
    JSON.stringify(manifest, null, 2) + '\n',
    'utf8'
  );
  console.log(`[pack-cs2go-release] Done: ${packs.length} release zip volumes written to .tmp_release_packs/`);
}

async function runFetch() {
  const manifestPath = path.join(ROOT, 'packages/assets/release-packs.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Missing ${manifestPath}. Run --pack first or pull main.`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  for (const part of manifest.parts) {
    const url = `${RELEASE_BASE}/${part.name}`;
    const dst = path.join(OUT_DIR, part.name);
    console.log(`[pack-cs2go-release] Downloading ${url}...`);
    const resp = await fetch(url);
    if (!resp.ok || !resp.body) throw new Error(`Failed ${url}: HTTP ${resp.status}`);
    await pipeline(Readable.fromWeb(resp.body), fs.createWriteStream(dst));
    if (process.platform === 'win32') {
      execFileSync(
        'powershell',
        ['-NoProfile', '-Command', `Expand-Archive -Force '${dst}' '${PUBLIC_DIR}'`],
        { stdio: 'inherit' }
      );
    } else {
      execFileSync('unzip', ['-o', dst, '-d', PUBLIC_DIR], { stdio: 'inherit' });
    }
    fs.unlinkSync(dst);
  }
  console.log('[pack-cs2go-release] All CS2GO runtime assets unpacked into packages/assets/public/.');
}

const mode = process.argv[2];
if (mode === '--pack') {
  runPack();
} else if (mode === '--fetch') {
  await runFetch();
} else {
  console.error('Usage: node scripts/pack-cs2go-release.mjs [--pack | --fetch]');
  process.exit(1);
}
