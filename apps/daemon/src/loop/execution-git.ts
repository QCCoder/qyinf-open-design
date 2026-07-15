// apps/daemon/src/loop/execution-git.ts
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';

const execFileP = promisify(execFile);
const TIMEOUT = 120_000;
const MAX_BUF = 16 * 1024 * 1024;

export function executionWorktreeDir(dataDir: string, workspaceId: string, executionTaskId: string, repositoryId: string): string {
  return path.join(dataDir, 'workspaces', workspaceId, 'executions', executionTaskId, 'worktrees', repositoryId);
}

function firstLine(s: unknown): string {
  return (String(s ?? '').split('\n')[0] ?? '').trim();
}

async function git(args: string[], opts: { cwd?: string; env?: NodeJS.ProcessEnv } = {}): Promise<{ stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await execFileP('git', args, { timeout: TIMEOUT, maxBuffer: MAX_BUF, shell: false, ...opts });
    return { stdout, stderr };
  } catch (err) {
    const e = err as { stderr?: string; message?: string };
    throw new Error(firstLine(e.stderr || e.message));
  }
}

/**
 * Create an execution worktree of `repoRoot` at `worktreePath` on a new branch
 * `branch` starting from `<remote>/<baseBranch>`. Fetches the remote first so
 * the base ref is current. Rejects if the remote/baseBranch is unreachable.
 */
export async function prepareWorktree(input: {
  repoRoot: string;
  worktreePath: string;
  remote: string;
  baseBranch: string;
  branch: string;
}): Promise<void> {
  // fetch only the base branch from the configured push remote
  await git(['-C', input.repoRoot, 'fetch', input.remote, input.baseBranch]);
  fs.mkdirSync(path.dirname(input.worktreePath), { recursive: true });
  const baseRef = `FETCH_HEAD`;
  try {
    await git(['-C', input.repoRoot, 'worktree', 'add', '-b', input.branch, input.worktreePath, baseRef]);
  } catch (err) {
    // baseBranch may not exist on the remote — surface a clear blocked reason.
    throw new Error(`cannot resolve ${input.remote}/${input.baseBranch}: ${(err as Error).message}`);
  }
}

export async function revParseHead(cwd: string): Promise<string> {
  const { stdout } = await git(['-C', cwd, 'rev-parse', 'HEAD']);
  return stdout.trim();
}

export async function statusPorcelain(cwd: string): Promise<string> {
  const { stdout } = await git(['-C', cwd, 'status', '--porcelain']);
  return stdout;
}

export async function diffStat(cwd: string): Promise<string> {
  const { stdout } = await git(['-C', cwd, 'diff', '--stat']);
  return stdout.trim();
}

export async function diff(cwd: string): Promise<string> {
  const { stdout } = await git(['-C', cwd, 'diff']);
  return stdout;
}

export async function createCommit(input: { cwd: string; message: string; env: NodeJS.ProcessEnv }): Promise<string> {
  await git(['-C', input.cwd, 'add', '-A'], { env: input.env });
  await git(['-C', input.cwd, 'commit', '-q', '-m', input.message], { env: input.env });
  return revParseHead(input.cwd);
}

export async function pushBranch(input: { cwd: string; remote: string; branch: string }): Promise<string> {
  // push the branch to the configured remote; track result as evidence.
  await git(['-C', input.cwd, 'push', input.remote, input.branch]);
  return `refs/heads/${input.branch}`;
}

export async function branchExistsLocal(input: { repoRoot: string; branch: string }): Promise<boolean> {
  try {
    await git(['-C', input.repoRoot, 'show-ref', '--verify', '--quiet', `refs/heads/${input.branch}`]);
    return true;
  } catch {
    return false;
  }
}

export async function removeWorktree(input: { repoRoot: string; worktreePath: string }): Promise<void> {
  try {
    await git(['-C', input.repoRoot, 'worktree', 'remove', '--force', input.worktreePath]);
  } catch {
    /* best effort */
  }
  try { fs.rmSync(input.worktreePath, { recursive: true, force: true }); } catch { /* best effort */ }
}
