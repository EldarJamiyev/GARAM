#!/usr/bin/env node
/**
 * Sprint R5: ValveResourceFormat (Source2Viewer-CLI) Map & Asset Export Pipeline
 *
 * Wraps `Source2Viewer-CLI` (`--output`, `--gltf_export_format glb`, `-i <vpk_or_vmap_c>`)
 * to convert Source 2 `.vpk` archives or compiled `.vmap_c` maps into `.glb` files
 * under an isolated output directory (`packages/client/public/models/imported` by default)
 * without ever overwriting existing CS2 GLB assets in `packages/client/public/models/`.
 *
 * Usage:
 *   node scripts/import-source2-map.mjs -i <path/to/map.vmap_c|pak01_dir.vpk> [options]
 *
 * Options:
 *   -i, --input <path>               Source 2 `.vpk` or `.vmap_c` file (required)
 *   -o, --output <dir>               Output directory (default: packages/client/public/models/imported)
 *       --gltf_export_format <fmt>   glTF export format: glb | gltf (default: glb)
 *       --vrf-bin <path>             Explicit path to Source2Viewer-CLI / VRF executable
 *       --vpk-filepath <filter>      Optional internal VPK path filter forwarded to `-f`
 *       --dry-run                    Print resolved binary and command arguments without running
 *   -h, --help                       Show this help message
 *
 * Environment Variables:
 *   VRF_CLI_PATH                     Optional path to `Source2Viewer-CLI` or `VRF` binary
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_OUTPUT_DIR = path.join(REPO_ROOT, 'packages', 'client', 'public', 'models', 'imported');
const PROTECTED_MODELS_DIR = path.join(REPO_ROOT, 'packages', 'client', 'public', 'models');

const CANDIDATE_BINARIES =
  process.platform === 'win32'
    ? ['Source2Viewer-CLI.exe', 'Source2Viewer-CLI', 'VRF.exe', 'VRF']
    : ['Source2Viewer-CLI', 'VRF', 'vrf'];

export function printUsage() {
  console.log(`Source 2 Map / VPK -> GLB Importer (ValveResourceFormat Source2Viewer-CLI)

Usage:
  node scripts/import-source2-map.mjs -i <vpk_or_vmap_c> [--output <dir>] [--gltf_export_format glb]

Options:
  -i, --input <path>               Input .vpk or .vmap_c file (required)
  -o, --output <dir>               Output directory (default: packages/client/public/models/imported)
      --gltf_export_format <fmt>   glTF export format (default: glb)
      --vrf-bin <path>             Explicit Source2Viewer-CLI / VRF binary path
      --vpk-filepath <filter>      Optional VPK internal filter (-f)
      --dry-run                    Print resolved CLI invocation without executing
  -h, --help                       Show usage

Environment:
  VRF_CLI_PATH                     Override path to Source2Viewer-CLI / VRF executable
`);
}

export function detectSource2ViewerCli(explicitBin) {
  const candidates = [];
  if (explicitBin) candidates.push(explicitBin);
  if (process.env.VRF_CLI_PATH) candidates.push(process.env.VRF_CLI_PATH);

  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      return resolved;
    }
  }

  const pathDirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const dir of pathDirs) {
    for (const binName of CANDIDATE_BINARIES) {
      const fullPath = path.join(dir, binName);
      if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        return fullPath;
      }
    }
  }

  return null;
}

export function parseCliArgs(argv) {
  const opts = {
    input: '',
    output: DEFAULT_OUTPUT_DIR,
    gltfExportFormat: 'glb',
    vrfBin: '',
    vpkFilepath: '',
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '-i' || arg === '--input') {
      opts.input = argv[++i] || '';
    } else if (arg === '-o' || arg === '--output') {
      opts.output = argv[++i] || DEFAULT_OUTPUT_DIR;
    } else if (arg === '--gltf_export_format') {
      opts.gltfExportFormat = argv[++i] || 'glb';
    } else if (arg === '--vrf-bin') {
      opts.vrfBin = argv[++i] || '';
    } else if (arg === '--vpk-filepath') {
      opts.vpkFilepath = argv[++i] || '';
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return opts;
}

export function buildSource2ViewerArgs(opts) {
  if (!opts.input) {
    throw new Error('Missing required -i / --input <vpk_or_vmap_c> argument.');
  }
  const args = [
    '-i',
    path.resolve(opts.input),
    '--output',
    path.resolve(opts.output),
    '--gltf_export_format',
    opts.gltfExportFormat || 'glb',
  ];
  if (opts.vpkFilepath) {
    args.push('-f', opts.vpkFilepath);
  }
  return args;
}

function main() {
  let opts;
  try {
    opts = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[import-source2-map] ${err.message}`);
    printUsage();
    process.exit(2);
  }

  if (opts.help) {
    printUsage();
    process.exit(0);
  }

  let cliArgs;
  try {
    cliArgs = buildSource2ViewerArgs(opts);
  } catch (err) {
    console.error(`[import-source2-map] ${err.message}`);
    printUsage();
    process.exit(2);
  }

  const resolvedOut = path.resolve(opts.output);
  if (resolvedOut === PROTECTED_MODELS_DIR) {
    console.error(
      '[import-source2-map] Refusing to export directly into packages/client/public/models/ to protect existing CS2 GLBs. Use a subdirectory such as packages/client/public/models/imported.'
    );
    process.exit(2);
  }

  const binary = detectSource2ViewerCli(opts.vrfBin);

  if (opts.dryRun) {
    console.log(
      JSON.stringify(
        {
          binary: binary || 'Source2Viewer-CLI (not found in PATH / VRF_CLI_PATH)',
          args: cliArgs,
        },
        null,
        2
      )
    );
    process.exit(0);
  }

  if (!binary) {
    console.error(
      '[import-source2-map] Source2Viewer-CLI / VRF binary not found in PATH or VRF_CLI_PATH.\n' +
        'Install ValveResourceFormat CLI (https://github.com/ValveResourceFormat/ValveResourceFormat/releases) ' +
        'and set VRF_CLI_PATH or add Source2Viewer-CLI to PATH.'
    );
    process.exit(1);
  }

  const inputAbs = path.resolve(opts.input);
  if (!fs.existsSync(inputAbs)) {
    console.error(`[import-source2-map] Input file not found: ${inputAbs}`);
    process.exit(1);
  }

  fs.mkdirSync(resolvedOut, { recursive: true });
  console.log(`[import-source2-map] Running: ${binary} ${cliArgs.join(' ')}`);
  const res = spawnSync(binary, cliArgs, { stdio: 'inherit' });
  if (res.error) {
    console.error(`[import-source2-map] Failed to launch Source2Viewer-CLI: ${res.error.message}`);
    process.exit(1);
  }
  process.exit(res.status ?? 1);
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectExecution) {
  main();
}
