// apps/daemon/tests/loop-execution-runner.test.ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, openDatabase } from '../src/db.js';
import {
  insertWorkspace, insertRepo, insertRequirement, insertDesignPlan, insertExecutionTask, transitionRequirement,
  setDesignPlanStatus, listRepositoryRuns, listValidationRuns,
} from '../src/loop/persistence.js';
import { listAuditEvents } from '../src/loop/audit.js';
import { runExecution } from '../src/loop/execution-runner.js';
import type { AgentRunner } from '../src/loop/analysis-orchestrator.js';

const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
function makeRepo(dir: string): void {
  execFileSync('git', ['init', '-q', '-b', 'master', dir]);
  writeFileSync(path.join(dir, 'README.md'), 'init\n');
  execFileSync('git', ['-C', dir, 'add', '.'], { env: GIT_ENV });
  execFileSync('git', ['-C', dir, 'commit', '-q', '-m', 'init'], { env: GIT_ENV });
}

describe('execution runner', () => {
  let tempDir: string;
  let db: ReturnType<typeof openDatabase>;
  let wsId: string;

  beforeEach(() => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-exec-runner-'));
    db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'demo', storagePath: 'd' }).id;
  });
  afterEach(() => { closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

  /** Build a code repo bound to a local source repo that pushes to a bare remote. */
  function bindCodeRepo(): { repoId: string; remote: string } {
    const src = path.join(tempDir, 'src'); mkdirSync(src); makeRepo(src);
    const bare = path.join(tempDir, 'remote.git');
    execFileSync('git', ['clone', '-q', '--bare', src, bare]);
    const repo = insertRepo(db, {
      id: 'repo1', workspaceId: wsId, kind: 'code', sourceType: 'local',
      sourceRef: src, authScope: null, localRoot: src, baseBranch: 'master', pushRemote: bare,
    });
    return { repoId: repo.id, remote: bare };
  }

  function buildApprovedPlan(opts: { acceptance?: Record<string, unknown> } = {}): { reqId: string; planId: string } {
    const req = insertRequirement(db, { id: 'r1', workspaceId: wsId, content: 'add a thing', source: 'manual', priority: 'normal', triggerMode: 'manual' });
    const plan = insertDesignPlan(db, {
      id: 'p1', requirementId: req.id, version: 1, scopeJson: '{}',
      dependenciesJson: '[]', risksJson: '[]',
      acceptanceJson: JSON.stringify(opts.acceptance ?? {}), sourceRunId: null,
    });
    transitionRequirement(db, req.id, 'queued_for_analysis', { from: 'draft' });
    transitionRequirement(db, req.id, 'analyzing', { from: 'queued_for_analysis' });
    transitionRequirement(db, req.id, 'design_ready', { from: 'analyzing' });
    transitionRequirement(db, req.id, 'approved_for_execution', { from: 'design_ready' });
    setDesignPlanStatus(db, plan.id, 'approved');
    return { reqId: req.id, planId: plan.id };
  }

  it('happy path: agent edits worktree → validation passes → commit + push → delivered + worktree cleaned', async () => {
    bindCodeRepo();
    const { reqId, planId } = buildApprovedPlan();
    // fake agent: writes a file in its cwd (the worktree) and suggests a passing allowlisted command
    const agent: AgentRunner = async ({ cwd }) => {
      writeFileSync(path.join(cwd!, 'FEATURE.md'), 'done');
      return JSON.stringify({ summary: 'implemented', validationCommands: ['git status'] });
    };
    insertExecutionTask(db, { id: 'e1', workspaceId: wsId, requirementId: reqId, designPlanId: planId });
    const task = await runExecution({ db, dataDir: tempDir, workspaceId: wsId, executionTaskId: 'e1', requirementId: reqId, designPlanId: planId, agentRunner: agent, agentId: 'claude', planValidationCandidates: [] });
    expect(task!.status).toBe('delivered');
    expect(task!.failureReason).toBeNull();
    const runs = listRepositoryRuns(db, 'e1');
    expect(runs[0]?.status).toBe('delivered');
    expect(runs[0]?.commitSha).toMatch(/^[0-9a-f]+$/);
    expect(runs[0]?.pushedRef).toBe('refs/heads/loop/demo/r1-add-a-thing');
    expect(runs[0]?.worktreePath).toBeNull(); // cleaned up on success
    expect(listValidationRuns(db, 'e1').some((v) => v.status === 'passed')).toBe(true);
    // audit records were written for the execution lifecycle
    const audits = listAuditEvents(db, wsId, { objectType: 'execution_task' });
    expect(audits.length).toBeGreaterThanOrEqual(1);
  });

  it('validation failure: no commit, no push, worktree retained, status failed', async () => {
    bindCodeRepo();
    const { reqId, planId } = buildApprovedPlan();
    // fake agent writes a tiny failing script and suggests running it
    const agent: AgentRunner = async ({ cwd }) => {
      writeFileSync(path.join(cwd!, 'fail.js'), 'process.exit(1)');
      return JSON.stringify({ summary: 'done', validationCommands: ['node fail.js'] });
    };
    insertExecutionTask(db, { id: 'e2', workspaceId: wsId, requirementId: reqId, designPlanId: planId });
    const task = await runExecution({ db, dataDir: tempDir, workspaceId: wsId, executionTaskId: 'e2', requirementId: reqId, designPlanId: planId, agentRunner: agent, agentId: 'claude', planValidationCandidates: [] });
    expect(task!.status).toBe('failed');
    const runs = listRepositoryRuns(db, 'e2');
    expect(runs[0]?.status).toBe('failed');
    expect(runs[0]?.commitSha).toBeNull();
    expect(runs[0]?.pushedRef).toBeNull();
    expect(runs[0]?.worktreePath).not.toBeNull(); // retained
    expect(listValidationRuns(db, 'e2').some((v) => v.status === 'failed')).toBe(true);
  });

  it('blocked when base branch cannot be resolved on the remote', async () => {
    bindCodeRepo();
    const { reqId, planId } = buildApprovedPlan();
    // point pushRemote at a branch that does not exist on the bare remote
    const agent: AgentRunner = async () => JSON.stringify({ summary: 'x' });
    insertExecutionTask(db, { id: 'e3', workspaceId: wsId, requirementId: reqId, designPlanId: planId });
    const task = await runExecution({ db, dataDir: tempDir, workspaceId: wsId, executionTaskId: 'e3', requirementId: reqId, designPlanId: planId, agentRunner: agent, agentId: 'claude', planValidationCandidates: [], baseBranchOverride: 'nope' });
    expect(task!.status).toBe('blocked');
    const runs = listRepositoryRuns(db, 'e3');
    expect(runs[0]?.status).toBe('blocked');
    expect(runs[0]?.failureReason).toMatch(/master|nope|resolve/i);
  });

  it('blocked when multiple code repos are bound and the plan names no target', async () => {
    bindCodeRepo(); // repo1
    insertRepo(db, { id: 'repo2', workspaceId: wsId, kind: 'code', sourceType: 'local', sourceRef: tempDir, authScope: null, localRoot: tempDir, baseBranch: 'master', pushRemote: 'origin' });
    const { reqId, planId } = buildApprovedPlan();
    const agent: AgentRunner = async () => JSON.stringify({ summary: 'x' });
    insertExecutionTask(db, { id: 'e4', workspaceId: wsId, requirementId: reqId, designPlanId: planId });
    const task = await runExecution({ db, dataDir: tempDir, workspaceId: wsId, executionTaskId: 'e4', requirementId: reqId, designPlanId: planId, agentRunner: agent, agentId: 'claude', planValidationCandidates: [] });
    expect(task!.status).toBe('blocked');
    expect(listRepositoryRuns(db, 'e4')).toHaveLength(0); // no repo run started
  });

  it('an unsafe suggested command is rejected and never executed (a safe one still passes) → delivered', async () => {
    bindCodeRepo();
    const { reqId, planId } = buildApprovedPlan();
    const agent: AgentRunner = async ({ cwd }) => {
      writeFileSync(path.join(cwd!, 'FEATURE.md'), 'done');
      return JSON.stringify({ summary: 'done', validationCommands: ['rm -rf /', 'git status'] }); // one unsafe, one safe
    };
    insertExecutionTask(db, { id: 'e5', workspaceId: wsId, requirementId: reqId, designPlanId: planId });
    const task = await runExecution({ db, dataDir: tempDir, workspaceId: wsId, executionTaskId: 'e5', requirementId: reqId, designPlanId: planId, agentRunner: agent, agentId: 'claude', planValidationCandidates: [] });
    expect(task!.status).toBe('delivered');
    const vs = listValidationRuns(db, 'e5');
    expect(vs.some((v) => v.status === 'rejected')).toBe(true);  // unsafe command recorded as evidence
    expect(vs.some((v) => v.status === 'passed')).toBe(true);     // safe command ran
    expect(vs.some((v) => v.status === 'failed')).toBe(false);    // nothing actually failed
  });
});
