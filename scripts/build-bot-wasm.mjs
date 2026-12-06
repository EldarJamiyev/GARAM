#!/usr/bin/env node
// SPDX-License-Identifier: Unlicense
// Reproducible build script compiling third_party/yapb C++20 AI + clean-room bridge
// into packages/shared/wasm/yapb_bot.wasm using Zig 0.17.1+ (wasm32-wasi).

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function findZigExecutable() {
  if (process.env.ZIG_EXE && fs.existsSync(process.env.ZIG_EXE)) {
    return process.env.ZIG_EXE;
  }
  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) {
    const pkgRoot = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
    if (fs.existsSync(pkgRoot)) {
      const stack = [pkgRoot];
      while (stack.length > 0) {
        const dir = stack.pop();
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            stack.push(full);
          } else if (entry.isFile() && entry.name.toLowerCase() === 'zig.exe') {
            return full;
          }
        }
      }
    }
  }
  return 'zig';
}

const CORE_YAPB_SOURCES = [
  'analyze.cpp',
  'behavior.cpp',
  'buying.cpp',
  'chatlib.cpp',
  'clients.cpp',
  'combat.cpp',
  'config.cpp',
  'control.cpp',
  'cvars.cpp',
  'debug.cpp',
  'engine.cpp',
  'entities.cpp',
  'graph.cpp',
  'manager.cpp',
  'message.cpp',
  'module.cpp',
  'navigate.cpp',
  'planner.cpp',
  'practice.cpp',
  'radio.cpp',
  'sounds.cpp',
  'storage.cpp',
  'support.cpp',
  'tasks.cpp',
  'vision.cpp',
  'vistable.cpp',
  'weapons.cpp',
];

function main() {
  const zigExe = findZigExecutable();
  const objDir = path.join(os.tmpdir(), 'garam-yapb-wasm-objs');
  fs.mkdirSync(objDir, { recursive: true });

  const outWasm = path.join(ROOT, 'packages', 'shared', 'wasm', 'yapb_bot.wasm');
  fs.mkdirSync(path.dirname(outWasm), { recursive: true });

  const commonFlags = [
    'c++',
    '-target',
    'wasm32-wasi',
    '-std=c++20',
    '-O2',
    '-fno-exceptions',
    '-fno-rtti',
    '-Wno-date-time',
    '-D_WASI_EMULATED_SIGNAL',
    '-D_WASI_EMULATED_GETPID',
    '-D_WASI_EMULATED_PROCESS_CLOCKS',
    '-DYAPB_NOSIMD=1',
    '-DYSTL_DISABLE_SIMD=1',
    '-DNDEBUG',
    '-include',
    'third_party/yapb/bridge/wasm_compat.h',
    '-I',
    'third_party/yapb/bridge',
    '-I',
    'third_party/yapb/inc',
    '-I',
    'third_party/yapb/ext/ystl',
  ];

  const objects = [];
  const allSources = [
    ...CORE_YAPB_SOURCES.map((f) => path.join('third_party', 'yapb', 'src', f)),
    path.join('third_party', 'yapb', 'bridge', 'yapb_garam_bridge.cpp'),
  ];

  for (const srcRel of allSources) {
    const objPath = path.join(objDir, `${path.basename(srcRel, '.cpp')}.o`);
    execFileSync(zigExe, [...commonFlags, '-c', srcRel, '-o', objPath], {
      cwd: ROOT,
      stdio: 'inherit',
    });
    objects.push(objPath);
  }

  // Link as WASI reactor module (-mexec-model=reactor) so exported C functions stay callable
  // after _initialize() without terminating the WASM instance.
  execFileSync(
    zigExe,
    [
      'c++',
      '-target',
      'wasm32-wasi',
      '-O2',
      '-fno-exceptions',
      '-fno-rtti',
      '-mexec-model=reactor',
      '-lwasi-emulated-signal',
      '-lwasi-emulated-getpid',
      '-lwasi-emulated-process-clocks',
      '-Wl,--strip-all',
      ...objects,
      '-o',
      outWasm,
    ],
    { cwd: ROOT, stdio: 'inherit' }
  );

  const stat = fs.statSync(outWasm);
  const sizeKb = (stat.size / 1024).toFixed(1);
  console.log(`[build:bot-wasm] Built ${path.relative(ROOT, outWasm)} (${sizeKb} KB)`);
  if (stat.size > 2 * 1024 * 1024) {
    throw new Error(`yapb_bot.wasm exceeded 2 MB budget (${stat.size} bytes)`);
  }

  const clientWasm = path.join(ROOT, 'packages', 'client', 'public', 'wasm', 'yapb_bot.wasm');
  fs.mkdirSync(path.dirname(clientWasm), { recursive: true });
  fs.copyFileSync(outWasm, clientWasm);
  console.log(`[build:bot-wasm] Copied to ${path.relative(ROOT, clientWasm)}`);
}

main();
