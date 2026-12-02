import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoopGuardFromConfig, routeAgent } from '../router/agent_router.ts';
import type { AgentRouteResult, GuardStopReason, LoopGuard } from '../router/agent_router.ts';
import { loadVaultConfig, resolveLocksDir, withTransientLockRetry } from '../router/yaml_mini.ts';
import { inspectReceiptBeforeRestart, verifyRun } from '../verifier/checker.ts';
import type { VerificationReceipt } from '../verifier/checker.ts';

export interface DispatchEvent {
  job_id?: string;
  event_type?: string;
  task: string;
  expected_outputs?: string[];
  payload?: Record<string, unknown>;
}

export interface DispatchExecutionContext {
  jobId: string;
  event: DispatchEvent;
  route: AgentRouteResult;
  guard: LoopGuard;
}

export interface DispatchExecutionOutcome {
  tokensUsed: number;
  expectedOutputs: string[];
  timedOut?: boolean;
  stopReason?: GuardStopReason | string;
  status?: 'completed' | 'halted' | 'failed';
}

export type DispatchExecutor = (
  ctx: DispatchExecutionContext,
) => Promise<DispatchExecutionOutcome> | DispatchExecutionOutcome;

export interface RunLogEntry {
  job_id: string;
  event_type: string;
  agent: string;
  skills: string[];
  start: string;
  end: string;
  duration_ms: number;
  tokens_used: number;
  status: 'completed' | 'halted' | 'failed' | 'skipped';
  stop_reason?: string;
}

export interface DispatchResult {
  job_id: string;
  status: RunLogEntry['status'];
  route?: AgentRouteResult;
  receipt?: VerificationReceipt;
  receiptPath?: string;
  logEntry: RunLogEntry;
}

const activeInMemoryJobs = new Set<string>();

function sanitizeJobId(jobId: string): string {
  return jobId.replace(/[^a-zA-Z0-9_.-]/g, '_');
}

export function deriveJobId(event: DispatchEvent): string {
  if (event.job_id && event.job_id.trim()) {
    return sanitizeJobId(event.job_id.trim());
  }
  const digest = crypto
    .createHash('sha256')
    .update(`${event.event_type ?? 'manual'}:${event.task.trim()}`)
    .digest('hex')
    .slice(0, 12);
  return `job-${digest}`;
}

function appendRunLog(repoRoot: string, runsLogRel: string, entry: RunLogEntry): void {
  const logPath = path.join(repoRoot, runsLogRel);
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  withTransientLockRetry(() => fs.appendFileSync(logPath, JSON.stringify(entry) + '\n', 'utf8'));
}

function acquireLock(lockPath: string, staleLockMs: number, jobId: string): boolean {
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  const payload = JSON.stringify({ job_id: jobId, pid: process.pid, started_at: new Date().toISOString() });
  return withTransientLockRetry(() => {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      fs.writeFileSync(fd, payload, 'utf8');
      fs.closeSync(fd);
      return true;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'EEXIST') throw err;
      const ageMs = Date.now() - fs.statSync(lockPath).mtimeMs;
      if (ageMs < staleLockMs) {
        return false;
      }
      fs.rmSync(lockPath, { force: true });
      const fd = fs.openSync(lockPath, 'wx');
      fs.writeFileSync(fd, payload, 'utf8');
      fs.closeSync(fd);
      return true;
    }
  });
}

function defaultBoundedExecutor(ctx: DispatchExecutionContext): DispatchExecutionOutcome {
  // Perform one bounded planning step through LoopGuard without wasting tokens.
  const step = ctx.guard.recordAction({
    tool: 'plan_dispatch',
    args: { agent: ctx.route.agent, skills: ctx.route.skills.map((s) => s.name) },
    tokensDelta: 120,
  });
  return {
    tokensUsed: step.tokensUsed,
    expectedOutputs: ctx.event.expected_outputs ?? [],
    status: step.allowed ? 'completed' : 'halted',
    stopReason: step.reason,
  };
}

/** Zero-idle dispatcher: deduplicates via receipt + atomic lock, routes only valid events, logs + verifies. */
export async function dispatchEvent(
  event: DispatchEvent,
  options: {
    repoRoot?: string;
    executor?: DispatchExecutor;
    maxRestarts?: number;
    staleLockMs?: number;
  } = {},
): Promise<DispatchResult> {
  const repoRoot = options.repoRoot ?? process.cwd();
  const cfg = loadVaultConfig(repoRoot);
  const startIso = new Date().toISOString();
  const startMs = Date.now();

  if (!event.task || !event.task.trim()) {
    const emptyId = deriveJobId({ task: 'invalid-empty', job_id: event.job_id });
    const logEntry: RunLogEntry = {
      job_id: emptyId,
      event_type: event.event_type ?? 'unknown',
      agent: 'none',
      skills: [],
      start: startIso,
      end: new Date().toISOString(),
      duration_ms: Date.now() - startMs,
      tokens_used: 0,
      status: 'skipped',
      stop_reason: 'INVALID_EMPTY_TASK',
    };
    appendRunLog(repoRoot, cfg.paths.runsLog, logEntry);
    return { job_id: emptyId, status: 'skipped', logEntry };
  }

  const jobId = deriveJobId(event);
  const staleLockMs = options.staleLockMs ?? cfg.execution.staleLockMs;
  const maxRestarts = options.maxRestarts ?? cfg.execution.maxJobRestarts;
  const inspection = inspectReceiptBeforeRestart(jobId, repoRoot, { maxRestarts, staleLockMs });

  if (!inspection.allowRestart || activeInMemoryJobs.has(jobId)) {
    const logEntry: RunLogEntry = {
      job_id: jobId,
      event_type: event.event_type ?? 'manual',
      agent: 'none',
      skills: [],
      start: startIso,
      end: new Date().toISOString(),
      duration_ms: Date.now() - startMs,
      tokens_used: 0,
      status: 'skipped',
      stop_reason: activeInMemoryJobs.has(jobId) ? 'DUPLICATE_IN_FLIGHT' : inspection.reason,
    };
    appendRunLog(repoRoot, cfg.paths.runsLog, logEntry);
    return { job_id: jobId, status: 'skipped', logEntry };
  }

  const lockPath = path.join(resolveLocksDir(repoRoot, cfg), `${jobId}.lock`);
  if (!acquireLock(lockPath, staleLockMs, jobId)) {
    const logEntry: RunLogEntry = {
      job_id: jobId,
      event_type: event.event_type ?? 'manual',
      agent: 'none',
      skills: [],
      start: startIso,
      end: new Date().toISOString(),
      duration_ms: Date.now() - startMs,
      tokens_used: 0,
      status: 'skipped',
      stop_reason: 'LOCK_CONTENDED',
    };
    appendRunLog(repoRoot, cfg.paths.runsLog, logEntry);
    return { job_id: jobId, status: 'skipped', logEntry };
  }

  activeInMemoryJobs.add(jobId);
  try {
    const route = routeAgent(event.task, repoRoot);
    const guard = createLoopGuardFromConfig(repoRoot);
    const executor = options.executor ?? defaultBoundedExecutor;

    const outcome = await executor({ jobId, event, route, guard });
    const verified = verifyRun({
      jobId,
      repoRoot,
      expectedOutputs: outcome.expectedOutputs,
      timedOut: outcome.timedOut,
      maxRestarts,
      notes: outcome.stopReason,
    });

    const finalStatus: RunLogEntry['status'] =
      outcome.status === 'halted'
        ? 'halted'
        : verified.receipt.status === 'passed'
          ? 'completed'
          : 'failed';

    const logEntry: RunLogEntry = {
      job_id: jobId,
      event_type: event.event_type ?? 'manual',
      agent: route.agent,
      skills: route.skills.map((s) => s.name),
      start: startIso,
      end: new Date().toISOString(),
      duration_ms: Date.now() - startMs,
      tokens_used: outcome.tokensUsed,
      status: finalStatus,
      stop_reason: outcome.stopReason,
    };
    appendRunLog(repoRoot, cfg.paths.runsLog, logEntry);

    return {
      job_id: jobId,
      status: finalStatus,
      route,
      receipt: verified.receipt,
      receiptPath: verified.receiptPath,
      logEntry,
    };
  } finally {
    activeInMemoryJobs.delete(jobId);
    withTransientLockRetry(() => fs.rmSync(lockPath, { force: true }));
  }
}

/** Event-driven inbox directory watcher (no busy polling). */
export function startInboxWatcher(
  repoRoot = process.cwd(),
  dirOverride?: string,
): { close: () => void; inboxDir: string } {
  const cfg = loadVaultConfig(repoRoot);
  const inboxDir = dirOverride ? path.resolve(repoRoot, dirOverride) : path.join(repoRoot, cfg.paths.inboxDir);
  const processedDir = path.join(inboxDir, 'processed');
  fs.mkdirSync(inboxDir, { recursive: true });
  fs.mkdirSync(processedDir, { recursive: true });

  const processFile = async (filename: string): Promise<void> => {
    if (!filename.endsWith('.json')) return;
    const filePath = path.join(inboxDir, filename);
    if (!fs.existsSync(filePath)) return;
    try {
      const event = JSON.parse(fs.readFileSync(filePath, 'utf8')) as DispatchEvent;
      await dispatchEvent({ ...event, event_type: event.event_type ?? 'inbox_file' }, { repoRoot });
      if (fs.existsSync(filePath)) {
        fs.renameSync(filePath, path.join(processedDir, filename));
      }
    } catch {
      // Ignore partial writes until fs.watch emits the settled rename/change event.
    }
  };

  for (const existing of fs.readdirSync(inboxDir)) {
    void processFile(existing);
  }

  const watcher = fs.watch(inboxDir, (_eventType, filename) => {
    if (typeof filename === 'string') {
      void processFile(filename);
    }
  });

  return {
    inboxDir,
    close: () => watcher.close(),
  };
}

/** Event-driven HTTP webhook server (POST /dispatch, GET /health). */
export function startWebhookServer(
  port = 8787,
  repoRoot = process.cwd(),
): Promise<{ server: http.Server; port: number }> {
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, mode: 'zero-idle' }));
      return;
    }

    if (req.method === 'POST' && req.url === '/dispatch') {
      let body = '';
      req.on('data', (chunk: Buffer) => {
        body += chunk.toString('utf8');
        if (body.length > 65536) req.destroy();
      });
      req.on('end', () => {
        void (async () => {
          try {
            const event = JSON.parse(body) as DispatchEvent;
            const result = await dispatchEvent(
              { ...event, event_type: event.event_type ?? 'webhook' },
              { repoRoot },
            );
            res.writeHead(result.status === 'skipped' ? 409 : 200, { 'content-type': 'application/json' });
            res.end(JSON.stringify(result));
          } catch (err) {
            res.writeHead(400, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'BAD_REQUEST' }));
          }
        })();
      });
      return;
    }

    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'NOT_FOUND' }));
  });

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({ server, port: boundPort });
    });
  });
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  return Boolean(entry && path.resolve(entry) === fileURLToPath(import.meta.url));
}

async function runCli(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--watch')) {
    const idx = args.indexOf('--watch');
    const dir = args[idx + 1] && !args[idx + 1].startsWith('--') ? args[idx + 1] : undefined;
    const handle = startInboxWatcher(process.cwd(), dir);
    console.log(JSON.stringify({ listening: 'inbox', inboxDir: handle.inboxDir }));
    return;
  }
  if (args.includes('--webhook')) {
    const idx = args.indexOf('--webhook');
    const portArg = args[idx + 1] ? Number(args[idx + 1]) : 8787;
    const { port } = await startWebhookServer(Number.isFinite(portArg) ? portArg : 8787, process.cwd());
    console.log(JSON.stringify({ listening: 'webhook', url: `http://127.0.0.1:${port}/dispatch` }));
    return;
  }

  const eventIdx = args.indexOf('--event');
  const taskIdx = args.indexOf('--task');
  const jobIdx = args.indexOf('--job-id');
  const expIdx = args.indexOf('--expect');

  let event: DispatchEvent | null = null;
  if (eventIdx !== -1 && args[eventIdx + 1]) {
    event = JSON.parse(args[eventIdx + 1]) as DispatchEvent;
  } else if (taskIdx !== -1 && args[taskIdx + 1]) {
    event = {
      task: args[taskIdx + 1],
      job_id: jobIdx !== -1 ? args[jobIdx + 1] : undefined,
      expected_outputs:
        expIdx !== -1 && args[expIdx + 1] ? args[expIdx + 1].split(',').filter(Boolean) : undefined,
    };
  }

  if (!event) {
    console.error(
      'Usage: node dispatcher/dispatcher.ts --task "<task>" [--job-id <id>] [--expect a,b] | --event <json> | --watch [dir] | --webhook [port]',
    );
    process.exit(1);
  }

  const res = await dispatchEvent(event, { repoRoot: process.cwd() });
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.status === 'failed' || res.status === 'halted' ? 1 : 0);
}

if (isMainModule()) {
  void runCli();
}
