import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { dispatchEvent, startInboxWatcher, startWebhookServer } from '../dispatcher/dispatcher.ts';
import { LoopGuard, routeAgent } from '../router/agent_router.ts';
import { buildSkillsIndex } from '../router/build_index.ts';
import { lazyLoadSkillPreview, selectTopSkills } from '../router/skill_router.ts';
import { loadVaultConfig, resolveLocksDir } from '../router/yaml_mini.ts';
import { inspectReceiptBeforeRestart, verifyRun } from '../verifier/checker.ts';

const REPO_ROOT = process.cwd();

function makeTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'garam-zero-idle-'));
  fs.cpSync(path.join(REPO_ROOT, 'vault'), path.join(dir, 'vault'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'skills'), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, 'skills', 'INDEX.json'), path.join(dir, 'skills', 'INDEX.json'));
  return dir;
}

test('skill_router: lazy-loads at most 2 top skills from INDEX.json', () => {
  const threejsMatches = selectTopSkills('fix threejs gltf weapon viewmodel materials', {
    repoRoot: REPO_ROOT,
    maxResults: 5, // Must still clamp strictly to 2
  });
  assert.ok(threejsMatches.length >= 1 && threejsMatches.length <= 2);
  assert.ok(
    threejsMatches.some((s) => s.path.includes('garam-3d-assets') || s.path.includes('threejs')),
    `Unexpected matches: ${JSON.stringify(threejsMatches)}`,
  );

  const preview = lazyLoadSkillPreview(REPO_ROOT, threejsMatches[0].path, 15);
  assert.ok(preview.length > 0 && preview.split(/\r?\n/).length <= 15);
});

test('agent_router: routes deterministically across scout, maker, checker', () => {
  const scoutRoute = routeAgent('inspect and locate weapon physics files in workspace', REPO_ROOT);
  assert.equal(scoutRoute.agent, 'scout');
  assert.equal(scoutRoute.definitionPath, 'agents/scout.md');

  const makerRoute = routeAgent('implement threejs gltf viewmodel recoil fix', REPO_ROOT);
  assert.equal(makerRoute.agent, 'maker');
  assert.equal(makerRoute.definitionPath, 'agents/maker.md');

  const checkerRoute = routeAgent('verify vitest typecheck and ci release receipt', REPO_ROOT);
  assert.equal(checkerRoute.agent, 'checker');
  assert.equal(checkerRoute.definitionPath, 'agents/checker.md');
});

test('agent_router LoopGuard: enforces MAX_STEPS, MAX_SEARCH_CALLS, MAX_RETRIES, REPEAT_HASH, and token ceiling', () => {
  // 1. REPEAT_ACTION_HASH_LIMIT = 2 (identical tool + args stops on repeat)
  const repeatGuard = new LoopGuard();
  const first = repeatGuard.recordAction({ tool: 'grep_search', args: { q: 'raycast' }, isSearch: true, tokensDelta: 100 });
  assert.equal(first.allowed, true);
  const repeat = repeatGuard.recordAction({ tool: 'grep_search', args: { q: 'raycast' }, isSearch: true, tokensDelta: 100 });
  assert.equal(repeat.allowed, false);
  assert.equal(repeat.reason, 'REPEAT_ACTION_HASH_LIMIT');

  // 2. MAX_SEARCH_CALLS = 3 (distinct args)
  const searchGuard = new LoopGuard();
  for (let i = 1; i <= 3; i++) {
    assert.equal(searchGuard.recordAction({ tool: 'grep_search', args: { q: `s${i}` }, isSearch: true }).allowed, true);
  }
  const search4 = searchGuard.recordAction({ tool: 'grep_search', args: { q: 's4' }, isSearch: true });
  assert.equal(search4.allowed, false);
  assert.equal(search4.reason, 'MAX_SEARCH_CALLS_EXCEEDED');

  // 3. MAX_STEPS = 8
  const stepGuard = new LoopGuard();
  for (let i = 1; i <= 8; i++) {
    assert.equal(stepGuard.recordAction({ tool: 'edit_file', args: { i } }).allowed, true);
  }
  const step9 = stepGuard.recordAction({ tool: 'edit_file', args: { i: 9 } });
  assert.equal(step9.allowed, false);
  assert.equal(step9.reason, 'MAX_STEPS_EXCEEDED');

  // 4. MAX_RETRIES_PER_TOOL = 2
  const retryGuard = new LoopGuard();
  assert.equal(retryGuard.recordAction({ tool: 'run_cmd', args: { c: 1 }, failed: true }).allowed, true);
  assert.equal(retryGuard.recordAction({ tool: 'run_cmd', args: { c: 1 }, failed: true }).allowed, true);
  const retry3 = retryGuard.recordAction({ tool: 'run_cmd', args: { c: 1 }, failed: true });
  assert.equal(retry3.allowed, false);
  assert.equal(retry3.reason, 'MAX_RETRIES_PER_TOOL_EXCEEDED');

  // 5. Token budget ceiling
  const tokenGuard = new LoopGuard({ tokenBudgetCeiling: 500 });
  assert.equal(tokenGuard.recordAction({ tool: 'plan', args: { a: 1 }, tokensDelta: 300 }).allowed, true);
  const overBudget = tokenGuard.recordAction({ tool: 'plan', args: { a: 2 }, tokensDelta: 250 });
  assert.equal(overBudget.allowed, false);
  assert.equal(overBudget.reason, 'TOKEN_BUDGET_EXCEEDED');
});

test('checker: validates outputs, writes JSON receipt, and guards stalled restarts', () => {
  const ws = makeTempWorkspace();
  try {
    const outFile = path.join(ws, 'artifact.json');
    fs.writeFileSync(outFile, '{"ok":true}\n', 'utf8');

    const passRes = verifyRun({
      jobId: 'job-pass-1',
      repoRoot: ws,
      expectedOutputs: ['artifact.json'],
    });
    assert.equal(passRes.receipt.status, 'passed');
    assert.equal(fs.existsSync(passRes.receiptPath), true);

    const passedInspect = inspectReceiptBeforeRestart('job-pass-1', ws);
    assert.equal(passedInspect.allowRestart, false);
    assert.equal(passedInspect.reason, 'ALREADY_PASSED');

    const failRes = verifyRun({
      jobId: 'job-fail-1',
      repoRoot: ws,
      expectedOutputs: ['missing.json'],
      maxRestarts: 2,
    });
    assert.equal(failRes.receipt.status, 'failed');
    assert.equal(failRes.receipt.can_retry, true);

    const retryInspect = inspectReceiptBeforeRestart('job-fail-1', ws, { maxRestarts: 2 });
    assert.equal(retryInspect.allowRestart, true);
    assert.equal(retryInspect.reason, 'RETRY_ALLOWED');

    // Second failure exhausts maxRestarts=2
    verifyRun({
      jobId: 'job-fail-1',
      repoRoot: ws,
      expectedOutputs: ['missing.json'],
      maxRestarts: 2,
    });
    const maxedInspect = inspectReceiptBeforeRestart('job-fail-1', ws, { maxRestarts: 2 });
    assert.equal(maxedInspect.allowRestart, false);
    assert.equal(maxedInspect.reason, 'MAX_RESTARTS_REACHED');
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test('dispatcher: logs runs.jsonl, generates receipt, deduplicates duplicate job_id, and serves webhook/inbox', async () => {
  const ws = makeTempWorkspace();
  try {
    const first = await dispatchEvent(
      {
        job_id: 'smoke-disp-01',
        event_type: 'ci_event',
        task: 'verify threejs gltf weapon viewmodel',
        expected_outputs: ['out.json'],
      },
      {
        repoRoot: ws,
        executor: (ctx) => {
          fs.writeFileSync(path.join(ws, 'out.json'), JSON.stringify({ agent: ctx.route.agent }), 'utf8');
          const d = ctx.guard.recordAction({ tool: 'write', args: { file: 'out.json' }, tokensDelta: 240 });
          return { tokensUsed: d.tokensUsed, expectedOutputs: ['out.json'], status: 'completed' };
        },
      },
    );
    assert.equal(first.status, 'completed');
    assert.equal(first.receipt?.status, 'passed');
    assert.ok(fs.existsSync(path.join(ws, 'logs', 'runs.jsonl')));

    // Duplicate run of completed job_id must be skipped without re-invoking router
    const dup = await dispatchEvent(
      { job_id: 'smoke-disp-01', task: 'verify threejs gltf weapon viewmodel' },
      { repoRoot: ws },
    );
    assert.equal(dup.status, 'skipped');
    assert.equal(dup.logEntry.stop_reason, 'ALREADY_PASSED');

    // Webhook test
    const { server, port } = await startWebhookServer(0, ws);
    try {
      const resp = await fetch(`http://127.0.0.1:${port}/dispatch`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ job_id: 'smoke-hook-01', task: 'fix raycast collision' }),
      });
      assert.equal(resp.status, 200);
      const body = (await resp.json()) as { status: string; route?: { agent: string } };
      assert.equal(body.status, 'completed');
      assert.equal(body.route?.agent, 'maker');

      const dupHook = await fetch(`http://127.0.0.1:${port}/dispatch`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ job_id: 'smoke-hook-01', task: 'fix raycast collision' }),
      });
      assert.equal(dupHook.status, 409);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    // Inbox watcher test
    const watcher = startInboxWatcher(ws);
    try {
      fs.writeFileSync(
        path.join(watcher.inboxDir, 'ev1.json'),
        JSON.stringify({ job_id: 'smoke-inbox-01', task: 'locate smoke occluders' }),
        'utf8',
      );
      await new Promise((r) => setTimeout(r, 250));
      assert.equal(fs.existsSync(path.join(ws, 'logs', 'receipts', 'smoke-inbox-01.json')), true);
    } finally {
      watcher.close();
    }
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test('yaml_mini & build_index: redirects OneDrive locks to tempdir and syncs both skill dirs', () => {
  const cfg = loadVaultConfig(REPO_ROOT);
  const oneDriveLocks = resolveLocksDir('C:\\Users\\test\\OneDrive\\Documenti\\GARAM', cfg);
  assert.equal(/[\\/]onedrive/i.test(oneDriveLocks), false);
  assert.ok(oneDriveLocks.startsWith(os.tmpdir()));

  const ws = makeTempWorkspace();
  try {
    fs.mkdirSync(path.join(ws, '.agents', 'skills', 'demo-domain'), { recursive: true });
    fs.writeFileSync(
      path.join(ws, '.agents', 'skills', 'demo-domain', 'SKILL.md'),
      '---\nname: demo-domain\ndescription: Demo GARAM domain skill\n---\n',
      'utf8',
    );
    const { index } = buildSkillsIndex(ws);
    assert.equal(index.skills.some((s) => s.name === 'demo-domain' && s.tier === 'domain'), true);
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});
