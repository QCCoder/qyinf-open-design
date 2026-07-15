// apps/daemon/src/loop/execution-runner.ts
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { AgentRunner } from './analysis-orchestrator.js';
import { composeSystemPrompt } from '../prompts/system.js';
import { resolveTargetRepos } from './target-repos.js';
import { composeBranchName, withConflictSuffix } from './branch-name.js';
import {
  planValidationCommand, runValidation, extractPlanValidationCandidates, parseAgentSuggestedCommands,
} from './validation-policy.js';
import {
  executionWorktreeDir, prepareWorktree, revParseHead, diffStat, createCommit, pushBranch,
  branchExistsLocal, removeWorktree,
} from './execution-git.js';
import { appendAuditEvent } from './audit.js';
import {
  getDesignPlan, getRequirement, getWorkspace, listRepos,
  getExecutionTask, setExecutionTaskStatus, listRepositoryRuns,
  insertRepositoryRun, updateRepositoryRun,
  insertValidationRun, setValidationRunResult,
  insertExecutionEvent,
} from './persistence.js';

type SqliteDb = Database.Database;

const COMMIT_ENV = {
  GIT_AUTHOR_NAME: 'Open Design Loop',
  GIT_AUTHOR_EMAIL: 'loop@open-design.local',
  GIT_COMMITTER_NAME: 'Open Design Loop',
  GIT_COMMITTER_EMAIL: 'loop@open-design.local',
};

const EXECUTION_DIRECTIVE = `You are an implementation agent operating inside an isolated git worktree.
Modify ONLY files within the provided worktree path. Do NOT create commits, do NOT push, do NOT open PRs/MRs.
When finished, output a STRICT JSON object with EXACTLY these keys:
{
  "summary": string,             // what you changed
  "changedFiles": array,         // paths you touched
  "validationCommands": array    // suggested allowlisted validation commands
}
Output JSON only.`;

export interface RunExecutionInput {
  db: SqliteDb;
  dataDir: string;
  workspaceId: string;
  executionTaskId: string;
  requirementId: string;
  designPlanId: string;
  agentRunner?: AgentRunner;
  agentId?: string;
  model?: string;
  // candidates derived from the approved plan acceptance (computed by the route)
  planValidationCandidates: string[];
  // test-only override to force a bad base branch without mutating the binding
  baseBranchOverride?: string;
}

/**
 * Drive one execution task to a terminal status. Mirrors runAnalysis: the agent
 * is behind an injectable `agentRunner`; git/validation use real execFile. All
 * evidence (diff stat, validation exit codes, commit sha, pushed ref) is
 * computed by the runner, never trusted from the agent. On failure the task
 * ends `failed`/`blocked` with worktrees + evidence retained; on success each
 * repo run cleans up its worktree after a successful push.
 */
export async function runExecution(opts: RunExecutionInput): Promise<ReturnType<typeof getExecutionTask>> {
  const { db, dataDir } = opts;
  const ws = getWorkspace(db, opts.workspaceId);
  const req = getRequirement(db, opts.requirementId);
  const plan = getDesignPlan(db, opts.designPlanId);
  if (!ws || !req || !plan) {
    setExecutionTaskStatus(db, opts.executionTaskId, 'blocked', { failureReason: 'workspace, requirement, or design plan not found', completed: true });
    return getExecutionTask(db, opts.executionTaskId);
  }

  setExecutionTaskStatus(db, opts.executionTaskId, 'preparing_worktrees', { started: true });
  insertExecutionEvent(db, { executionTaskId: opts.executionTaskId, eventType: 'execution_created', payloadJson: JSON.stringify({ requirementId: req.id, designPlanId: plan.id }) });
  appendAuditEvent(db, { workspaceId: ws.id, actor: 'system', objectType: 'execution_task', objectId: opts.executionTaskId, eventType: 'execution_created', afterState: { requirementId: req.id, designPlanId: plan.id } });

  // 1. resolve target repos
  const codeRepos = listRepos(db, ws.id).filter((r) => r.kind === 'code');
  const resolution = resolveTargetRepos({ plan, codeRepos });
  if (resolution.blocked) {
    return failTask(db, opts.executionTaskId, 'blocked', resolution.blocked);
  }

  // 2. shared branch name (slugify workspace name + requirement content excerpt)
  const baseName = composeBranchName({
    workspaceSlug: ws.name,
    requirementId: req.id,
    shortTitle: req.content,
  });

  for (const repo of resolution.repos) {
    const runId = randomUUID();
    const baseBranch = opts.baseBranchOverride ?? repo.baseBranch;
    insertRepositoryRun(db, { id: runId, executionTaskId: opts.executionTaskId, repositoryId: repo.id, baseBranch, pushRemote: repo.pushRemote });
    insertExecutionEvent(db, { executionTaskId: opts.executionTaskId, repositoryRunId: runId, eventType: 'worktree_preparing', payloadJson: '{}' });

    const worktreePath = executionWorktreeDir(dataDir, ws.id, opts.executionTaskId, repo.id);
    // resolve a non-conflicting branch name within this repo
    let branch = baseName;
    if (await branchExistsLocal({ repoRoot: repo.localRoot, branch })) {
      branch = withConflictSuffix(baseName, opts.executionTaskId);
    }

    try {
      await prepareWorktree({ repoRoot: repo.localRoot, worktreePath, remote: repo.pushRemote, baseBranch, branch });
    } catch (err) {
      updateRepositoryRun(db, runId, { status: 'blocked', worktreePath, branchName: branch, failureReason: (err as Error).message, completed: true });
      continue; // other repos may still succeed; task ends blocked/failed below
    }
    const baseRevision = await revParseHead(worktreePath);
    updateRepositoryRun(db, runId, { status: 'running', worktreePath, branchName: branch, baseRevision });
    insertExecutionEvent(db, { executionTaskId: opts.executionTaskId, repositoryRunId: runId, eventType: 'worktree_ready', payloadJson: JSON.stringify({ baseRevision }) });

    // 3. run the agent in the worktree
    setExecutionTaskStatus(db, opts.executionTaskId, 'running_agent');
    insertExecutionEvent(db, { executionTaskId: opts.executionTaskId, repositoryRunId: runId, eventType: 'agent_started', payloadJson: '{}' });
    const systemPrompt = composeSystemPrompt({ agentId: opts.agentId ?? 'claude', skillBody: EXECUTION_DIRECTIVE });
    const userPrompt = buildUserPrompt(req.content, plan);
    const runner = opts.agentRunner ?? (async () => { throw new Error('no agentRunner configured'); });
    let rawText = '';
    try {
      const runnerInput: Parameters<AgentRunner>[0] = { agentId: opts.agentId ?? 'claude', systemPrompt, userPrompt, cwd: worktreePath };
      if (opts.model) runnerInput.model = opts.model;
      rawText = await runner(runnerInput);
    } catch (err) {
      updateRepositoryRun(db, runId, { status: 'failed', failureReason: (err as Error).message, completed: true });
      insertExecutionEvent(db, { executionTaskId: opts.executionTaskId, repositoryRunId: runId, eventType: 'execution_failed', payloadJson: JSON.stringify({ stage: 'agent' }) });
      continue;
    }
    insertExecutionEvent(db, { executionTaskId: opts.executionTaskId, repositoryRunId: runId, eventType: 'agent_completed', payloadJson: '{}' });

    // 4. validation (plan-derived + agent-suggested), allowlisted, cwd-pinned
    setExecutionTaskStatus(db, opts.executionTaskId, 'validating');
    updateRepositoryRun(db, runId, { status: 'validating' });
    const candidates = dedupe([...opts.planValidationCandidates, ...extractPlanValidationCandidates(plan.acceptanceJson), ...parseAgentSuggestedCommands(rawText)]);
    insertExecutionEvent(db, { executionTaskId: opts.executionTaskId, repositoryRunId: runId, eventType: 'validation_started', payloadJson: JSON.stringify({ count: candidates.length }) });
    let validationFailed = false;
    for (const command of candidates) {
      const planned = planValidationCommand(command, worktreePath);
      if (planned.rejected) {
        const v = insertValidationRun(db, { id: randomUUID(), executionTaskId: opts.executionTaskId, repositoryRunId: runId, command, argvJson: '[]', cwd: worktreePath });
        setValidationRunResult(db, v.id, { status: 'rejected', stderrExcerpt: planned.reason });
        continue; // rejected commands are evidence, not failure
      }
      const v = insertValidationRun(db, { id: randomUUID(), executionTaskId: opts.executionTaskId, repositoryRunId: runId, command, argvJson: JSON.stringify(planned.argv), cwd: planned.cwd });
      setValidationRunResult(db, v.id, { status: 'running', startedAt: Date.now() });
      const result = await runValidation(planned.argv, planned.cwd);
      const status = result.exitCode === 0 ? 'passed' : 'failed';
      setValidationRunResult(db, v.id, { status, exitCode: result.exitCode, stdoutExcerpt: result.stdout, stderrExcerpt: result.stderr, completedAt: Date.now() });
      if (status === 'failed') { validationFailed = true; break; }
    }
    insertExecutionEvent(db, { executionTaskId: opts.executionTaskId, repositoryRunId: runId, eventType: 'validation_completed', payloadJson: JSON.stringify({ failed: validationFailed }) });
    if (validationFailed) {
      const stat = await safeDiffStat(worktreePath);
      updateRepositoryRun(db, runId, { status: 'failed', headRevision: baseRevision, failureReason: `validation failed\n${stat}`, completed: true });
      continue; // retain worktree + evidence
    }

    // 5. commit
    setExecutionTaskStatus(db, opts.executionTaskId, 'committing');
    updateRepositoryRun(db, runId, { status: 'committing' });
    const commitSha = await createCommit({ cwd: worktreePath, message: commitMessage(req, plan, opts.executionTaskId), env: { ...process.env, ...COMMIT_ENV } });
    updateRepositoryRun(db, runId, { commitSha, headRevision: commitSha });
    insertExecutionEvent(db, { executionTaskId: opts.executionTaskId, repositoryRunId: runId, eventType: 'commit_created', payloadJson: JSON.stringify({ commitSha }) });
    appendAuditEvent(db, { workspaceId: ws.id, actor: 'system', objectType: 'execution_repository_run', objectId: runId, eventType: 'commit_created', afterState: { commitSha, branch } });

    // 6. push
    setExecutionTaskStatus(db, opts.executionTaskId, 'pushing');
    updateRepositoryRun(db, runId, { status: 'pushing' });
    try {
      const pushedRef = await pushBranch({ cwd: worktreePath, remote: repo.pushRemote, branch });
      updateRepositoryRun(db, runId, { status: 'delivered', pushedRef, completed: true });
      insertExecutionEvent(db, { executionTaskId: opts.executionTaskId, repositoryRunId: runId, eventType: 'push_completed', payloadJson: JSON.stringify({ pushedRef }) });
      appendAuditEvent(db, { workspaceId: ws.id, actor: 'system', objectType: 'execution_repository_run', objectId: runId, eventType: 'branch_pushed', afterState: { pushedRef, commitSha } });

      // 7. cleanup successful worktree
      await removeWorktree({ repoRoot: repo.localRoot, worktreePath });
      updateRepositoryRun(db, runId, { worktreePath: null });
      insertExecutionEvent(db, { executionTaskId: opts.executionTaskId, repositoryRunId: runId, eventType: 'cleanup_completed', payloadJson: '{}' });
    } catch (err) {
      updateRepositoryRun(db, runId, { status: 'failed', failureReason: `push failed: ${(err as Error).message}`, completed: true });
    }
  }

  // aggregate terminal status
  const runs = listRepositoryRuns(db, opts.executionTaskId);
  const anyBlocked = runs.some((r) => r.status === 'blocked');
  const allDelivered = runs.length > 0 && runs.every((r) => r.status === 'delivered');
  if (allDelivered) return failTask(db, opts.executionTaskId, 'delivered', '');
  return failTask(db, opts.executionTaskId, anyBlocked ? 'blocked' : 'failed', summarizeFailures(runs));
}

// terminal-state helper. An empty reason means success (delivered).
function failTask(db: SqliteDb, taskId: string, status: 'delivered' | 'failed' | 'blocked', reason: string): ReturnType<typeof getExecutionTask> {
  const patch = reason
    ? { failureReason: reason, completed: true }
    : { summary: 'all target repositories delivered', completed: true };
  setExecutionTaskStatus(db, taskId, status, patch);
  insertExecutionEvent(db, { executionTaskId: taskId, eventType: status === 'delivered' ? 'execution_delivered' : status === 'blocked' ? 'execution_blocked' : 'execution_failed', payloadJson: JSON.stringify({ reason: reason || null }) });
  return getExecutionTask(db, taskId);
}

function buildUserPrompt(requirementContent: string, plan: { scopeJson: string; dependenciesJson: string; risksJson: string; acceptanceJson: string }): string {
  return [
    '# Requirement', requirementContent,
    '# Approved Design Plan',
    'scope: ' + plan.scopeJson,
    'dependencies: ' + plan.dependenciesJson,
    'risks: ' + plan.risksJson,
    'acceptance: ' + plan.acceptanceJson,
    '', 'Implement the change now. Output the JSON summary described in the system prompt.',
  ].join('\n');
}

function commitMessage(req: { id: string; content: string }, plan: { id: string }, executionTaskId: string): string {
  const title = req.content.split('\n')[0]!.slice(0, 72);
  return `${title}\n\nLoop execution: ${executionTaskId}\nRequirement: ${req.id}\nDesign plan: ${plan.id}`;
}

function summarizeFailures(runs: { status: string; failureReason: string | null; repositoryId: string }[]): string {
  return runs
    .filter((r) => r.status === 'failed' || r.status === 'blocked')
    .map((r) => `${r.repositoryId} [${r.status}]: ${r.failureReason ?? 'unknown'}`)
    .join('\n');
}

function dedupe(items: string[]): string[] {
  return Array.from(new Set(items.map((s) => s.trim()).filter((s) => s.length > 0)));
}

async function safeDiffStat(cwd: string): Promise<string> {
  try { return await diffStat(cwd); } catch { return ''; }
}
