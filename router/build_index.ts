import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SkillIndexEntry, SkillIndexFile } from './skill_router.ts';
import { loadVaultConfig } from './yaml_mini.ts';

const CORE_GUARDRAILS = new Set([
  'verification-loop',
  'zero-hallucination-coder',
  'token-budget-advisor',
  'gateguard',
  'git-safety-net',
  'clean-code',
  'code-simplification',
  'error-handling-patterns',
  'planning-with-files',
]);

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'not', 'you', 'use', 'can', 'all', 'any', 'our', 'but',
  'how', 'who', 'why', 'its', 'has', 'had', 'was', 'were', 'one', 'two', 'new', 'via',
  'zero', 'hour', 'this', 'that', 'with', 'from', 'when', 'your', 'only', 'into',
  'used', 'uses', 'using', 'should', 'must', 'have', 'will', 'they', 'them', 'then',
  'than', 'also', 'such', 'each', 'more', 'most', 'some', 'many', 'well', 'very',
  'user', 'asks', 'task', 'tasks', 'work', 'code', 'file', 'files', 'guide',
  'skill', 'skills', 'build', 'create', 'make', 'need', 'needs', 'help',
  'best', 'good', 'core', 'tool', 'tools', 'agent', 'agents', 'claude',
  'patterns', 'pattern', 'complete', 'expert', 'pro', 'universal',
]);

type FrontmatterMap = Record<string, string | string[]>;

function readFrontmatterOnly(filePath: string): FrontmatterMap {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(8192);
    const bytes = fs.readSync(fd, buf, 0, buf.length, 0);
    const text = buf.toString('utf8', 0, bytes);
    const lines = text.split(/\r?\n/).slice(0, 40);
    if (lines[0]?.trim() !== '---') return {};

    const fm: FrontmatterMap = {};
    let currentKey: string | null = null;
    let blockMode: string | null = null;

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (line.trim() === '---') break;

      if (blockMode && /^\s+/.test(line)) {
        const trimmed = line.trim();
        const prev = typeof fm[blockMode] === 'string' ? fm[blockMode] : '';
        fm[blockMode] = prev ? `${prev} ${trimmed}` : trimmed;
        continue;
      }
      blockMode = null;

      const kv = line.match(/^\s*([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
      if (kv) {
        currentKey = kv[1].toLowerCase();
        const val = kv[2].trim();
        if (val === '>' || val === '>-' || val === '|' || val === '|-') {
          fm[currentKey] = '';
          blockMode = currentKey;
        } else if (val.startsWith('[') && val.endsWith(']')) {
          fm[currentKey] = val
            .slice(1, -1)
            .split(',')
            .map((s) => s.trim().replace(/^["']|["']$/g, ''))
            .filter(Boolean);
        } else {
          fm[currentKey] = val.replace(/^["']|["']$/g, '');
        }
      } else if (currentKey && /^\s*-\s+/.test(line)) {
        const item = line.replace(/^\s*-\s+/, '').trim().replace(/^["']|["']$/g, '');
        const existing = fm[currentKey];
        if (Array.isArray(existing)) {
          existing.push(item);
        } else {
          fm[currentKey] = [item];
        }
      }
    }
    return fm;
  } finally {
    fs.closeSync(fd);
  }
}

function extractTriggers(name: string, description: string, fm: FrontmatterMap): string[] {
  const set = new Set<string>();
  for (const key of ['triggers', 'tags', 'keywords']) {
    const val = fm[key];
    if (Array.isArray(val)) {
      for (const item of val) {
        const t = item.trim().toLowerCase();
        if (t.length >= 2) set.add(t);
      }
    } else if (typeof val === 'string' && val.trim()) {
      for (const part of val.split(/[,;]/)) {
        const t = part.trim().toLowerCase();
        if (t.length >= 2) set.add(t);
      }
    }
  }
  for (const part of name.toLowerCase().split(/[-_]+/)) {
    if (part.length >= 2 && !STOP_WORDS.has(part)) set.add(part);
  }
  set.add(name.toLowerCase());
  const words = description.toLowerCase().match(/[a-z0-9][a-z0-9.+_-]{1,}/g) ?? [];
  for (const w of words) {
    const clean = w.replace(/^\.+|\.+$/g, '');
    if (clean.length >= 3 && !STOP_WORDS.has(clean)) set.add(clean);
    if (set.size >= 18) break;
  }
  return [...set];
}

function scanSkillDir(repoRoot: string, baseRel: string, source: string): SkillIndexEntry[] {
  const abs = path.join(repoRoot, baseRel);
  if (!fs.existsSync(abs)) return [];
  const entries: SkillIndexEntry[] = [];
  for (const dirent of fs.readdirSync(abs, { withFileTypes: true })) {
    if (!dirent.isDirectory()) continue;
    const skillMdRel = path.posix.join(baseRel.replace(/\\/g, '/'), dirent.name, 'SKILL.md');
    const skillMdAbs = path.join(repoRoot, skillMdRel);
    if (!fs.existsSync(skillMdAbs)) continue;
    const fm = readFrontmatterOnly(skillMdAbs);
    const name = typeof fm.name === 'string' && fm.name ? fm.name : dirent.name;
    const description = typeof fm.description === 'string' ? fm.description : '';
    const triggers = extractTriggers(name, description, fm);
    const tier =
      source === 'local'
        ? 'domain'
        : name === 'best-skills'
          ? 'reference'
          : CORE_GUARDRAILS.has(name)
            ? 'guardrail'
            : 'stack';
    entries.push({
      name,
      description,
      triggers,
      path: skillMdRel,
      source: name === 'best-skills' ? 'best-skills' : source,
      tier,
    });
  }
  return entries;
}

/** Rebuilds skills/INDEX.json by scanning frontmatter of both .agents/skills and skills/. */
export function buildSkillsIndex(repoRoot = process.cwd()): {
  indexPath: string;
  index: SkillIndexFile;
} {
  const cfg = loadVaultConfig(repoRoot);
  const all = [
    ...scanSkillDir(repoRoot, cfg.paths.localSkillsDir, 'local'),
    ...scanSkillDir(repoRoot, cfg.paths.curatedSkillsDir, 'claude-skills'),
  ].sort((a, b) => a.name.localeCompare(b.name));

  const index: SkillIndexFile = {
    version: 1,
    generatedAt: new Date().toISOString(),
    count: all.length,
    skills: all,
  };
  const indexPath = path.join(repoRoot, cfg.paths.skillsIndex);
  fs.mkdirSync(path.dirname(indexPath), { recursive: true });
  fs.writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n', 'utf8');
  return { indexPath, index };
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  return Boolean(entry && path.resolve(entry) === fileURLToPath(import.meta.url));
}

if (isMainModule()) {
  const { indexPath, index } = buildSkillsIndex(process.cwd());
  console.log(JSON.stringify({ indexPath, count: index.count }));
}
