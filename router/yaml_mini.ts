import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type YamlScalar = string | number | boolean;
export type YamlValue = YamlScalar | YamlValue[] | YamlObject;
export interface YamlObject {
  [key: string]: YamlValue;
}

export interface VaultConfig {
  maxSteps: number;
  maxSearchCalls: number;
  maxRetriesPerTool: number;
  repeatActionHashLimit: number;
  tokenBudgetCeiling: number;
  skillLazyLoadLimit: number;
  skillPreviewMaxLines: number;
  paths: {
    skillsIndex: string;
    localSkillsDir: string;
    curatedSkillsDir: string;
    agentsDir: string;
    routingRules: string;
    sop: string;
    runsLog: string;
    receiptsDir: string;
    locksDir: string;
    inboxDir: string;
  };
  execution: {
    staleLockMs: number;
    defaultTimeoutMs: number;
    maxJobRestarts: number;
    lockOutsideOneDrive: boolean;
  };
}

function stripInlineComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === '#' && !inSingle && !inDouble && (i === 0 || line[i - 1] === ' ')) {
      return line.slice(0, i);
    }
  }
  return line;
}

function parseScalar(raw: string): YamlScalar {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}

/** Parses a clean subset of YAML (nested maps, lists, scalars) with zero external deps. */
export function parseYamlSubset(text: string): YamlObject {
  const rawLines = text.split(/\r?\n/);
  const lines: Array<{ indent: number; content: string }> = [];
  for (const rawLine of rawLines) {
    const clean = stripInlineComment(rawLine).replace(/\t/g, '  ');
    if (!clean.trim()) continue;
    const indent = clean.length - clean.trimStart().length;
    lines.push({ indent, content: clean.trim() });
  }

  let idx = 0;

  function parseBlock(minIndent: number): YamlValue {
    if (idx >= lines.length) return {};
    if (lines[idx].content.startsWith('- ')) {
      const arr: YamlValue[] = [];
      while (idx < lines.length && lines[idx].indent === minIndent && lines[idx].content.startsWith('- ')) {
        const rest = lines[idx].content.slice(2).trim();
        idx++;
        if (rest) {
          arr.push(parseScalar(rest));
        } else if (idx < lines.length && lines[idx].indent > minIndent) {
          arr.push(parseBlock(lines[idx].indent));
        }
      }
      return arr;
    }

    const obj: YamlObject = {};
    while (idx < lines.length && lines[idx].indent >= minIndent) {
      if (lines[idx].indent > minIndent) break;
      const line = lines[idx].content;
      if (line.startsWith('- ')) break;
      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) {
        idx++;
        continue;
      }
      const key = line.slice(0, colonIdx).trim();
      const rest = line.slice(colonIdx + 1).trim();
      idx++;
      if (rest) {
        obj[key] = parseScalar(rest);
      } else if (idx < lines.length && lines[idx].indent > minIndent) {
        obj[key] = parseBlock(lines[idx].indent);
      } else {
        obj[key] = {};
      }
    }
    return obj;
  }

  const parsed = parseBlock(lines[0]?.indent ?? 0);
  return isYamlObject(parsed) ? parsed : {};
}

export function isYamlObject(value: YamlValue | undefined): value is YamlObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readNum(obj: YamlObject | undefined, key: string, fallback: number): number {
  const v = obj?.[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function readBool(obj: YamlObject | undefined, key: string, fallback: boolean): boolean {
  const v = obj?.[key];
  return typeof v === 'boolean' ? v : fallback;
}

export function readStr(obj: YamlObject | undefined, key: string, fallback: string): string {
  const v = obj?.[key];
  return typeof v === 'string' && v.length > 0 ? v : fallback;
}

export function readStrArray(obj: YamlObject | undefined, key: string): string[] {
  const v = obj?.[key];
  if (!Array.isArray(v)) return [];
  return v.filter((item): item is string => typeof item === 'string');
}

/** Routes ephemeral lockfiles outside OneDrive-synced folders to prevent EBUSY/sync-lock conflicts. */
export function resolveLocksDir(repoRoot: string, cfg: VaultConfig): string {
  const resolvedRoot = path.resolve(repoRoot);
  const insideOneDrive = /[\\/]onedrive/i.test(resolvedRoot);
  if (
    cfg.execution.lockOutsideOneDrive &&
    insideOneDrive &&
    process.env.GARAM_LOCKS_IN_REPO !== '1'
  ) {
    const repoHash = crypto.createHash('sha256').update(resolvedRoot.toLowerCase()).digest('hex').slice(0, 10);
    return path.join(os.tmpdir(), 'garam-zero-idle-locks', repoHash);
  }
  return path.join(resolvedRoot, cfg.paths.locksDir);
}

/** Retries synchronous fs operations briefly if Windows/OneDrive raises transient EBUSY or EPERM. */
export function withTransientLockRetry<T>(fn: () => T, attempts = 3): T {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return fn();
    } catch (err) {
      lastError = err;
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'EBUSY' && code !== 'EPERM' && code !== 'EACCES') {
        throw err;
      }
    }
  }
  throw lastError;
}

/** Loads shared runtime guardrails and paths from vault/CONFIG.yaml. */
export function loadVaultConfig(repoRoot = process.cwd()): VaultConfig {
  const cfgPath = path.join(repoRoot, 'vault', 'CONFIG.yaml');
  const raw = fs.existsSync(cfgPath) ? parseYamlSubset(fs.readFileSync(cfgPath, 'utf8')) : {};
  const g = isYamlObject(raw.guardrails) ? raw.guardrails : undefined;
  const p = isYamlObject(raw.paths) ? raw.paths : undefined;
  const e = isYamlObject(raw.execution) ? raw.execution : undefined;

  return {
    maxSteps: readNum(g, 'max_steps', 8),
    maxSearchCalls: readNum(g, 'max_search_calls', 3),
    maxRetriesPerTool: readNum(g, 'max_retries_per_tool', 2),
    repeatActionHashLimit: readNum(g, 'repeat_action_hash_limit', 2),
    tokenBudgetCeiling: readNum(g, 'token_budget_ceiling', 12000),
    skillLazyLoadLimit: Math.min(2, Math.max(1, readNum(g, 'skill_lazy_load_limit', 2))),
    skillPreviewMaxLines: readNum(g, 'skill_preview_max_lines', 40),
    paths: {
      skillsIndex: readStr(p, 'skills_index', 'skills/INDEX.json'),
      localSkillsDir: readStr(p, 'local_skills_dir', '.agents/skills'),
      curatedSkillsDir: readStr(p, 'curated_skills_dir', 'skills'),
      agentsDir: readStr(p, 'agents_dir', 'agents'),
      routingRules: readStr(p, 'routing_rules', 'vault/ROUTING_RULES.yaml'),
      sop: readStr(p, 'sop', 'vault/SOP.md'),
      runsLog: readStr(p, 'runs_log', 'logs/runs.jsonl'),
      receiptsDir: readStr(p, 'receipts_dir', 'logs/receipts'),
      locksDir: readStr(p, 'locks_dir', 'logs/locks'),
      inboxDir: readStr(p, 'inbox_dir', 'logs/inbox'),
    },
    execution: {
      staleLockMs: readNum(e, 'stale_lock_ms', 300000),
      defaultTimeoutMs: readNum(e, 'default_timeout_ms', 120000),
      maxJobRestarts: readNum(e, 'max_job_restarts', 2),
      lockOutsideOneDrive: readBool(e, 'lock_outside_onedrive', true),
    },
  };
}
