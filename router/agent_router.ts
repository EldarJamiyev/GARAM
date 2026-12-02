import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectTopSkills } from './skill_router.ts';
import type { MatchedSkill } from './skill_router.ts';
import {
  isYamlObject,
  loadVaultConfig,
  parseYamlSubset,
  readNum,
  readStr,
  readStrArray,
} from './yaml_mini.ts';
import type { VaultConfig } from './yaml_mini.ts';

export type AgentName = 'scout' | 'maker' | 'checker';

export const MAX_STEPS = 8;
export const MAX_SEARCH_CALLS = 3;
export const MAX_RETRIES_PER_TOOL = 2;
export const REPEAT_ACTION_HASH_LIMIT = 2;

export type GuardStopReason =
  | 'MAX_STEPS_EXCEEDED'
  | 'MAX_SEARCH_CALLS_EXCEEDED'
  | 'MAX_RETRIES_PER_TOOL_EXCEEDED'
  | 'REPEAT_ACTION_HASH_LIMIT'
  | 'TOKEN_BUDGET_EXCEEDED';

export interface LoopGuardOptions {
  maxSteps?: number;
  maxSearchCalls?: number;
  maxRetriesPerTool?: number;
  repeatActionHashLimit?: number;
  tokenBudgetCeiling?: number;
}

export interface ActionAttempt {
  tool: string;
  args: unknown;
  isSearch?: boolean;
  failed?: boolean;
  tokensDelta?: number;
}

export interface GuardDecision {
  allowed: boolean;
  reason?: GuardStopReason;
  actionHash: string;
  stepsUsed: number;
  searchCallsUsed: number;
  tokensUsed: number;
}

export interface AgentRouteResult {
  agent: AgentName;
  confidence: number;
  definitionPath: string;
  matchedKeywords: string[];
  classifierFeatures: string[];
  skills: MatchedSkill[];
  guardrails: {
    maxSteps: number;
    maxSearchCalls: number;
    maxRetriesPerTool: number;
    repeatActionHashLimit: number;
    tokenBudgetCeiling: number;
  };
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = canonicalize((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

export function hashToolAction(tool: string, args: unknown): string {
  const payload = JSON.stringify({ tool, args: canonicalize(args) });
  return crypto.createHash('sha256').update(payload).digest('hex').slice(0, 16);
}

/** Deterministic execution loop, search, retry, repeat-hash, and token-budget guard. */
export class LoopGuard {
  readonly maxSteps: number;
  readonly maxSearchCalls: number;
  readonly maxRetriesPerTool: number;
  readonly repeatActionHashLimit: number;
  readonly tokenBudgetCeiling: number;

  private steps = 0;
  private searchCalls = 0;
  private tokens = 0;
  private haltedReason: GuardStopReason | undefined;
  private readonly toolFailures = new Map<string, number>();
  private readonly actionHashes = new Map<string, number>();

  constructor(options: LoopGuardOptions = {}) {
    this.maxSteps = options.maxSteps ?? MAX_STEPS;
    this.maxSearchCalls = options.maxSearchCalls ?? MAX_SEARCH_CALLS;
    this.maxRetriesPerTool = options.maxRetriesPerTool ?? MAX_RETRIES_PER_TOOL;
    this.repeatActionHashLimit = options.repeatActionHashLimit ?? REPEAT_ACTION_HASH_LIMIT;
    this.tokenBudgetCeiling = options.tokenBudgetCeiling ?? 12000;
  }

  recordAction(attempt: ActionAttempt): GuardDecision {
    const actionHash = hashToolAction(attempt.tool, attempt.args);
    if (this.haltedReason) {
      return this.deny(this.haltedReason, actionHash);
    }

    if (this.steps + 1 > this.maxSteps) {
      return this.deny('MAX_STEPS_EXCEEDED', actionHash);
    }

    if (attempt.isSearch && this.searchCalls + 1 > this.maxSearchCalls) {
      return this.deny('MAX_SEARCH_CALLS_EXCEEDED', actionHash);
    }

    const tokensDelta = Math.max(0, attempt.tokensDelta ?? 0);
    if (this.tokens + tokensDelta > this.tokenBudgetCeiling) {
      return this.deny('TOKEN_BUDGET_EXCEEDED', actionHash);
    }

    // Hard-stop when identical tool+args repeats (unless explicitly a tool retry below retry cap).
    const prevHashCount = this.actionHashes.get(actionHash) ?? 0;
    const nextHashCount = prevHashCount + 1;
    if (!attempt.failed && nextHashCount >= this.repeatActionHashLimit) {
      return this.deny('REPEAT_ACTION_HASH_LIMIT', actionHash);
    }

    if (attempt.failed) {
      const nextFailures = (this.toolFailures.get(attempt.tool) ?? 0) + 1;
      this.toolFailures.set(attempt.tool, nextFailures);
      if (nextFailures > this.maxRetriesPerTool) {
        return this.deny('MAX_RETRIES_PER_TOOL_EXCEEDED', actionHash);
      }
    }

    this.steps += 1;
    if (attempt.isSearch) this.searchCalls += 1;
    this.tokens += tokensDelta;
    this.actionHashes.set(actionHash, nextHashCount);

    return {
      allowed: true,
      actionHash,
      stepsUsed: this.steps,
      searchCallsUsed: this.searchCalls,
      tokensUsed: this.tokens,
    };
  }

  getSnapshot(): {
    stepsUsed: number;
    searchCallsUsed: number;
    tokensUsed: number;
    haltedReason?: GuardStopReason;
  } {
    return {
      stepsUsed: this.steps,
      searchCallsUsed: this.searchCalls,
      tokensUsed: this.tokens,
      haltedReason: this.haltedReason,
    };
  }

  private deny(reason: GuardStopReason, actionHash: string): GuardDecision {
    this.haltedReason = reason;
    return {
      allowed: false,
      reason,
      actionHash,
      stepsUsed: this.steps,
      searchCallsUsed: this.searchCalls,
      tokensUsed: this.tokens,
    };
  }
}

interface AgentRuleSpec {
  name: AgentName;
  definition: string;
  priority: number;
  keywords: string[];
}

function loadRoutingRules(repoRoot: string, cfg: VaultConfig): {
  defaultAgent: AgentName;
  agents: AgentRuleSpec[];
} {
  const rulesPath = path.join(repoRoot, cfg.paths.routingRules);
  const parsed = fs.existsSync(rulesPath)
    ? parseYamlSubset(fs.readFileSync(rulesPath, 'utf8'))
    : {};
  const agentsObj = isYamlObject(parsed.agents) ? parsed.agents : {};
  const names: AgentName[] = ['scout', 'maker', 'checker'];
  const specs: AgentRuleSpec[] = [];

  for (const name of names) {
    const node = isYamlObject(agentsObj[name]) ? agentsObj[name] : undefined;
    specs.push({
      name,
      definition: readStr(node, 'definition', `agents/${name}.md`),
      priority: readNum(node, 'priority', 9),
      keywords: readStrArray(node, 'keywords'),
    });
  }

  const defName = readStr(parsed, 'default_agent', 'scout');
  const defaultAgent: AgentName =
    defName === 'maker' || defName === 'checker' || defName === 'scout' ? defName : 'scout';
  return { defaultAgent, agents: specs };
}

function scoreClassifierFeatures(agent: AgentName, taskLower: string): string[] {
  const features: string[] = [];
  if (agent === 'checker') {
    if (/\b(verify|validate|check|test|smoke|ci|lint|typecheck|receipt|pass|fail)\b/.test(taskLower)) {
      features.push('verification_intent');
    }
    if (/\b(vitest|playwright|npm run|gate|regression)\b/.test(taskLower)) {
      features.push('gate_scope');
    }
  } else if (agent === 'maker') {
    if (/\b(implement|build|create|fix|edit|refactor|write|patch|add|update|wire)\b/.test(taskLower)) {
      features.push('mutation_intent');
    }
    if (/\b(\.ts|three|shader|physics|weapon|viewmodel|hitbox|raycast|bot|ui|server)\b/.test(taskLower)) {
      features.push('code_artifact_scope');
    }
  } else if (agent === 'scout') {
    if (/^\s*(where|what|how|why|which|find|list|show|map|inspect)\b|\?$/.test(taskLower)) {
      features.push('question_intent');
    }
    if (/\b(structure|layout|overview|inventory|status|trace|search|locate|read)\b/.test(taskLower)) {
      features.push('read_only_scope');
    }
  }
  return features;
}

/** Deterministic rule + lightweight feature classifier router for scout/maker/checker. */
export function routeAgent(task: string, repoRoot = process.cwd()): AgentRouteResult {
  const cfg = loadVaultConfig(repoRoot);
  const { defaultAgent, agents } = loadRoutingRules(repoRoot, cfg);
  const taskLower = task.toLowerCase();

  const evaluations = agents.map((spec) => {
    const matchedKeywords = spec.keywords.filter((kw) => {
      const escaped = kw.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`\\b${escaped}\\b`, 'i').test(taskLower);
    });
    const classifierFeatures = scoreClassifierFeatures(spec.name, taskLower);
    const score = matchedKeywords.length * 3 + classifierFeatures.length * 2;
    return { spec, matchedKeywords, classifierFeatures, score };
  });

  evaluations.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.spec.name === defaultAgent && b.score === 0) return -1;
    if (b.spec.name === defaultAgent && a.score === 0) return 1;
    return a.spec.priority - b.spec.priority;
  });

  const winner = evaluations[0];
  const totalPositive = evaluations.reduce((sum, e) => sum + e.score, 0);
  const confidence =
    totalPositive === 0 ? 0.5 : Number(Math.min(0.99, winner.score / Math.max(winner.score + 2, totalPositive)).toFixed(2));

  const skills = selectTopSkills(task, { repoRoot, maxResults: cfg.skillLazyLoadLimit });

  return {
    agent: winner.spec.name,
    confidence,
    definitionPath: winner.spec.definition,
    matchedKeywords: winner.matchedKeywords,
    classifierFeatures: winner.classifierFeatures,
    skills,
    guardrails: {
      maxSteps: cfg.maxSteps,
      maxSearchCalls: cfg.maxSearchCalls,
      maxRetriesPerTool: cfg.maxRetriesPerTool,
      repeatActionHashLimit: cfg.repeatActionHashLimit,
      tokenBudgetCeiling: cfg.tokenBudgetCeiling,
    },
  };
}

export function createLoopGuardFromConfig(repoRoot = process.cwd(), override?: LoopGuardOptions): LoopGuard {
  const cfg = loadVaultConfig(repoRoot);
  return new LoopGuard({
    maxSteps: override?.maxSteps ?? cfg.maxSteps,
    maxSearchCalls: override?.maxSearchCalls ?? cfg.maxSearchCalls,
    maxRetriesPerTool: override?.maxRetriesPerTool ?? cfg.maxRetriesPerTool,
    repeatActionHashLimit: override?.repeatActionHashLimit ?? cfg.repeatActionHashLimit,
    tokenBudgetCeiling: override?.tokenBudgetCeiling ?? cfg.tokenBudgetCeiling,
  });
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  return Boolean(entry && path.resolve(entry) === fileURLToPath(import.meta.url));
}

if (isMainModule()) {
  const task = process.argv.slice(2).join(' ').trim();
  if (!task) {
    console.error('Usage: node router/agent_router.ts "<task>"');
    process.exit(1);
  }
  console.log(JSON.stringify(routeAgent(task, process.cwd()), null, 2));
}
