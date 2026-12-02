import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadVaultConfig } from './yaml_mini.ts';

export interface SkillIndexEntry {
  name: string;
  description: string;
  triggers: string[];
  path: string;
  source: string;
  tier: string;
}

export interface SkillIndexFile {
  version: number;
  generatedAt: string;
  count: number;
  skills: SkillIndexEntry[];
}

export interface MatchedSkill {
  name: string;
  path: string;
  tier: string;
  source: string;
  score: number;
  matchedTriggers: string[];
}

export interface SkillRouteOptions {
  repoRoot?: string;
  indexPath?: string;
  maxResults?: number;
}

const DOMAIN_HINTS = new Set([
  'garam',
  'fps',
  '128hz',
  'kinematics',
  'sat',
  'raycast',
  'hitbox',
  'viewmodel',
  'dual-pass',
  'pmrem',
  'ibl',
  'pbr',
  'glb',
  'gltf',
  'three',
  'threejs',
  'smoke',
  'recoil',
  'scope',
  'weapon',
  'dust2',
]);

const STOP_TOKENS = new Set([
  'the', 'and', 'for', 'are', 'not', 'you', 'use', 'can', 'all', 'any', 'our', 'but',
  'with', 'from', 'when', 'your', 'only', 'into', 'this', 'that', 'have', 'will',
  'in', 'on', 'to', 'of', 'is', 'at', 'by', 'as', 'or', 'an',
]);

function tokenize(text: string): string[] {
  const raw = text.toLowerCase().match(/[a-z0-9][a-z0-9.+_-]{1,}/g) ?? [];
  const tokens = new Set<string>();
  for (const tok of raw) {
    const clean = tok.replace(/^\.+|\.+$/g, '');
    if (clean.length < 2 || STOP_TOKENS.has(clean)) continue;
    tokens.add(clean);
    for (const part of clean.split(/[-_./]+/)) {
      if (part.length >= 2 && !STOP_TOKENS.has(part)) tokens.add(part);
    }
  }
  return [...tokens];
}

/** Reads ONLY skills/INDEX.json (never bulk-loads SKILL.md files). */
export function loadSkillIndex(indexPath: string): SkillIndexFile {
  const raw = fs.readFileSync(indexPath, 'utf8');
  return JSON.parse(raw) as SkillIndexFile;
}

/** Matches a task to at most 1-2 skills by trigger/tag score and returns paths for lazy loading. */
export function selectTopSkills(task: string, options: SkillRouteOptions = {}): MatchedSkill[] {
  const repoRoot = options.repoRoot ?? process.cwd();
  const cfg = loadVaultConfig(repoRoot);
  const indexPath = options.indexPath ?? path.join(repoRoot, cfg.paths.skillsIndex);
  const limit = Math.min(2, Math.max(1, options.maxResults ?? cfg.skillLazyLoadLimit));

  const index = loadSkillIndex(indexPath);
  const taskTokens = tokenize(task);
  const taskLower = task.toLowerCase();
  const hasDomainHint = taskTokens.some((t) => DOMAIN_HINTS.has(t));

  const scored: MatchedSkill[] = [];
  for (const skill of index.skills) {
    let score = 0;
    const matchedTriggers: string[] = [];
    const nameLower = skill.name.toLowerCase();
    const descLower = skill.description.toLowerCase();

    if (taskLower.includes(nameLower)) {
      score += 10;
      matchedTriggers.push(skill.name);
    }

    const triggerSet = new Set(skill.triggers.map((t) => t.toLowerCase()));
    for (const tok of taskTokens) {
      if (triggerSet.has(tok)) {
        score += 5;
        if (!matchedTriggers.includes(tok)) matchedTriggers.push(tok);
      } else {
        for (const trig of triggerSet) {
          if (trig.length >= 4 && (trig.includes(tok) || tok.includes(trig))) {
            score += 2;
            if (!matchedTriggers.includes(trig)) matchedTriggers.push(trig);
            break;
          }
        }
      }
      if (tok.length >= 3 && descLower.includes(tok)) {
        score += 1.5;
      }
    }

    if (score > 0 && skill.tier === 'domain' && hasDomainHint) {
      score += 3;
    }

    if (score > 0) {
      scored.push({
        name: skill.name,
        path: skill.path,
        tier: skill.tier,
        source: skill.source,
        score: Number(score.toFixed(2)),
        matchedTriggers: matchedTriggers.slice(0, 6),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  if (scored.length > 0) {
    return scored.slice(0, limit);
  }

  // Fallback to minimal core guardrails without ever exceeding 2 skills.
  const fallbackNames = ['verification-loop', 'clean-code'];
  return index.skills
    .filter((s) => fallbackNames.includes(s.name))
    .slice(0, limit)
    .map((s) => ({
      name: s.name,
      path: s.path,
      tier: s.tier,
      source: s.source,
      score: 0.5,
      matchedTriggers: ['fallback'],
    }));
}

/** Lazy-loads only the leading bounded slice of a chosen skill path on demand. */
export function lazyLoadSkillPreview(repoRoot: string, skillRelPath: string, maxLines = 40): string {
  const resolved = path.resolve(repoRoot, skillRelPath);
  const rootResolved = path.resolve(repoRoot);
  if (!resolved.startsWith(rootResolved + path.sep)) {
    throw new Error(`Refused out-of-workspace skill path: ${skillRelPath}`);
  }
  const lines = fs.readFileSync(resolved, 'utf8').split(/\r?\n/);
  return lines.slice(0, maxLines).join('\n');
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  return Boolean(entry && path.resolve(entry) === fileURLToPath(import.meta.url));
}

if (isMainModule()) {
  const args = process.argv.slice(2);
  const loadPreview = args.includes('--load');
  const limitIdx = args.indexOf('--limit');
  const limit = limitIdx !== -1 ? Number(args[limitIdx + 1]) : 2;
  const taskParts = args.filter(
    (a, i) => a !== '--load' && a !== '--limit' && (limitIdx === -1 || i !== limitIdx + 1),
  );
  const task = taskParts.join(' ').trim();
  if (!task) {
    console.error('Usage: node router/skill_router.ts "<task>" [--limit 1|2] [--load]');
    process.exit(1);
  }
  const matches = selectTopSkills(task, { maxResults: Number.isFinite(limit) ? limit : 2 });
  const output = loadPreview
    ? matches.map((m) => ({ ...m, preview: lazyLoadSkillPreview(process.cwd(), m.path, 15) }))
    : matches;
  console.log(JSON.stringify({ task, count: output.length, skills: output }, null, 2));
}
