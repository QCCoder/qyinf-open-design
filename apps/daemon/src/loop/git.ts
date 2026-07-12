import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';

const execFileP = promisify(execFile);

const GIT_TIMEOUT_MS = 120_000;

function firstLine(s: unknown): string {
  // split() always yields at least one element at runtime; ?? '' narrows under noUncheckedIndexedAccess.
  return (String(s ?? '').split('\n')[0] ?? '').trim();
}

/** Shallow-clone `url` into `dest`. Rejects on failure and removes the partial clone. */
export async function cloneRepo(url: string, dest: string, opts: { timeout?: number } = {}): Promise<void> {
  try {
    await execFileP('git', ['clone', url, dest], {
      timeout: opts.timeout ?? GIT_TIMEOUT_MS,
      maxBuffer: 16 * 1024 * 1024,
    });
  } catch (err) {
    try { fs.rmSync(dest, { recursive: true, force: true }); } catch {}
    const e = err as { stderr?: string; message?: string };
    throw new Error(firstLine(e.stderr || e.message));
  }
}

/** Fetch + fast-forward the clone at `dest`. Rejects with a trimmed message on failure. */
export async function refreshRepo(dest: string, opts: { timeout?: number } = {}): Promise<void> {
  const o = { timeout: opts.timeout ?? GIT_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 };
  try {
    await execFileP('git', ['-C', dest, 'fetch', '--all'], o);
    // pull --ff-only on the tracked branch; ignore non-fatal "no branch" cases
    try {
      await execFileP('git', ['-C', dest, 'pull', '--ff-only'], o);
    } catch {
      /* shallow/detached repos may have no upstream — fetch is enough */
    }
  } catch (err) {
    const e = err as { stderr?: string; message?: string };
    throw new Error(firstLine(e.stderr || e.message));
  }
}

/** Resolve the on-disk root that holds managed clones for a workspace. */
export function managedReposDir(dataDir: string, workspaceId: string): string {
  return path.join(dataDir, 'workspaces', workspaceId, 'repos');
}
