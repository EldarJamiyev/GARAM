import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadVaultConfig, resolveLocksDir, withTransientLockRetry } from '../router/yaml_mini.ts';

export interface FileValidationCheck {
  path: string;
  exists: boolean;
  nonEmpty: boolean;
  syntaxValid: boolean;
  bytes: number;
  error?: string;
}

export interface VerificationReceipt {
  job_id: string;
  verified_at: string;
  status: 'passed' | 'failed';
  attempts: number;
  timed_out: boolean;
  can_retry: boolean;
  expected_outputs: string[];
  missing_outputs: string[];
  empty_outputs: string[];
  invalid_outputs: string[];
  checks: FileValidationCheck[];
  notes?: string;
}

export interface VerifyRunInput {
  jobId: string;
  repoRoot?: string;
  expectedOutputs: string[];
  timedOut?: boolean;
  maxRestarts?: number;
  notes?: string;
}

export interface RestartInspection {
  job_id: string;
  allowRestart: boolean;
  reason: 'NEW_JOB' | 'ALREADY_PASSED' | 'MAX_RESTARTS_REACHED' | 'LOCK_STILL_ACTIVE' | 'STALE_LOCK_RECOVERY' | 'RETRY_ALLOWED';
  priorReceipt: VerificationReceipt | null;
  lockExists: boolean;
  lockAgeMs: number | null;
}

function validateFileContent(absPath: string): { ok: boolean; error?: string } {
  const ext = path.extname(absPath).toLowerCase();
  const text = fs.readFileSync(absPath, 'utf8');
  if (text.trim().length === 0) {
    return { ok: false, error: 'WHITESPACE_ONLY' };
  }
  if (ext === '.json') {
    try {
      JSON.parse(text);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'INVALID_JSON' };
    }
  } else if (ext === '.jsonl') {
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    for (let i = 0; i < lines.length; i++) {
      try {
        JSON.parse(lines[i]);
      } catch (err) {
        return {
          ok: false,
          error: `Line ${i + 1}: ${err instanceof Error ? err.message : 'INVALID_JSONL'}`,
        };
      }
    }
  }
  return { ok: true };
}

export function getReceiptPath(jobId: string, repoRoot = process.cwd()): string {
  const cfg = loadVaultConfig(repoRoot);
  const safeId = jobId.replace(/[^a-zA-Z0-9_.-]/g, '_');
  return path.join(repoRoot, cfg.paths.receiptsDir, `${safeId}.json`);
}

export function readReceipt(jobId: string, repoRoot = process.cwd()): VerificationReceipt | null {
  const receiptPath = getReceiptPath(jobId, repoRoot);
  if (!fs.existsSync(receiptPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(receiptPath, 'utf8')) as VerificationReceipt;
  } catch {
    return null;
  }
}

/** Checks prior receipt and lock age before restarting a stalled or failed job. */
export function inspectReceiptBeforeRestart(
  jobId: string,
  repoRoot = process.cwd(),
  options: { maxRestarts?: number; staleLockMs?: number } = {},
): RestartInspection {
  const cfg = loadVaultConfig(repoRoot);
  const maxRestarts = options.maxRestarts ?? cfg.execution.maxJobRestarts;
  const staleLockMs = options.staleLockMs ?? cfg.execution.staleLockMs;

  const priorReceipt = readReceipt(jobId, repoRoot);
  const safeId = jobId.replace(/[^a-zA-Z0-9_.-]/g, '_');
  const lockPath = path.join(resolveLocksDir(repoRoot, cfg), `${safeId}.lock`);
  const lockExists = fs.existsSync(lockPath);
  const lockAgeMs = lockExists
    ? Date.now() - withTransientLockRetry(() => fs.statSync(lockPath)).mtimeMs
    : null;

  if (priorReceipt?.status === 'passed') {
    return {
      job_id: jobId,
      allowRestart: false,
      reason: 'ALREADY_PASSED',
      priorReceipt,
      lockExists,
      lockAgeMs,
    };
  }

  if (lockExists && lockAgeMs !== null && lockAgeMs < staleLockMs) {
    return {
      job_id: jobId,
      allowRestart: false,
      reason: 'LOCK_STILL_ACTIVE',
      priorReceipt,
      lockExists,
      lockAgeMs,
    };
  }

  if (priorReceipt && priorReceipt.attempts >= maxRestarts) {
    return {
      job_id: jobId,
      allowRestart: false,
      reason: 'MAX_RESTARTS_REACHED',
      priorReceipt,
      lockExists,
      lockAgeMs,
    };
  }

  if (lockExists && lockAgeMs !== null && lockAgeMs >= staleLockMs) {
    return {
      job_id: jobId,
      allowRestart: true,
      reason: 'STALE_LOCK_RECOVERY',
      priorReceipt,
      lockExists,
      lockAgeMs,
    };
  }

  return {
    job_id: jobId,
    allowRestart: true,
    reason: priorReceipt ? 'RETRY_ALLOWED' : 'NEW_JOB',
    priorReceipt,
    lockExists,
    lockAgeMs,
  };
}

/** Verifies expected output files exist, are non-empty, pass syntax checks, and writes receipt JSON. */
export function verifyRun(input: VerifyRunInput): {
  receipt: VerificationReceipt;
  receiptPath: string;
} {
  const repoRoot = input.repoRoot ?? process.cwd();
  const cfg = loadVaultConfig(repoRoot);
  const maxRestarts = input.maxRestarts ?? cfg.execution.maxJobRestarts;
  const prior = readReceipt(input.jobId, repoRoot);

  const checks: FileValidationCheck[] = [];
  const missingOutputs: string[] = [];
  const emptyOutputs: string[] = [];
  const invalidOutputs: string[] = [];

  for (const relOrAbs of input.expectedOutputs) {
    const absPath = path.isAbsolute(relOrAbs) ? relOrAbs : path.resolve(repoRoot, relOrAbs);
    const exists = fs.existsSync(absPath);
    if (!exists) {
      missingOutputs.push(relOrAbs);
      checks.push({ path: relOrAbs, exists: false, nonEmpty: false, syntaxValid: false, bytes: 0, error: 'MISSING' });
      continue;
    }

    const bytes = fs.statSync(absPath).size;
    if (bytes === 0) {
      emptyOutputs.push(relOrAbs);
      checks.push({ path: relOrAbs, exists: true, nonEmpty: false, syntaxValid: false, bytes: 0, error: 'EMPTY' });
      continue;
    }

    const validation = validateFileContent(absPath);
    if (!validation.ok) {
      invalidOutputs.push(relOrAbs);
      checks.push({
        path: relOrAbs,
        exists: true,
        nonEmpty: true,
        syntaxValid: false,
        bytes,
        error: validation.error,
      });
      continue;
    }

    checks.push({ path: relOrAbs, exists: true, nonEmpty: true, syntaxValid: true, bytes });
  }

  const timedOut = Boolean(input.timedOut);
  const allOk =
    !timedOut &&
    missingOutputs.length === 0 &&
    emptyOutputs.length === 0 &&
    invalidOutputs.length === 0;

  const attempts = (prior?.attempts ?? 0) + 1;
  const status: 'passed' | 'failed' = allOk ? 'passed' : 'failed';

  const receipt: VerificationReceipt = {
    job_id: input.jobId,
    verified_at: new Date().toISOString(),
    status,
    attempts,
    timed_out: timedOut,
    can_retry: status === 'failed' && attempts < maxRestarts,
    expected_outputs: input.expectedOutputs,
    missing_outputs: missingOutputs,
    empty_outputs: emptyOutputs,
    invalid_outputs: invalidOutputs,
    checks,
    notes: input.notes,
  };

  const receiptPath = getReceiptPath(input.jobId, repoRoot);
  const tmpPath = `${receiptPath}.${process.pid}.tmp`;
  fs.mkdirSync(path.dirname(receiptPath), { recursive: true });
  withTransientLockRetry(() => {
    fs.writeFileSync(tmpPath, JSON.stringify(receipt, null, 2) + '\n', 'utf8');
    fs.renameSync(tmpPath, receiptPath);
  });

  return { receipt, receiptPath };
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  return Boolean(entry && path.resolve(entry) === fileURLToPath(import.meta.url));
}

if (isMainModule()) {
  const args = process.argv.slice(2);
  const inspectIdx = args.indexOf('--inspect');
  if (inspectIdx !== -1 && args[inspectIdx + 1]) {
    console.log(JSON.stringify(inspectReceiptBeforeRestart(args[inspectIdx + 1]), null, 2));
    process.exit(0);
  }

  const jobIdx = args.indexOf('--job-id');
  const expIdx = args.indexOf('--expect');
  const jobId = jobIdx !== -1 ? args[jobIdx + 1] : '';
  const expected = expIdx !== -1 && args[expIdx + 1] ? args[expIdx + 1].split(',').filter(Boolean) : [];
  if (!jobId) {
    console.error('Usage: node verifier/checker.ts --job-id <id> --expect <file1,file2> | --inspect <id>');
    process.exit(1);
  }
  const result = verifyRun({
    jobId,
    expectedOutputs: expected,
    timedOut: args.includes('--timed-out'),
  });
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.receipt.status === 'passed' ? 0 : 1);
}
