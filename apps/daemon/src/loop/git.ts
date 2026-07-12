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
  } catch (err) {
    const e = err as { stderr?: string; message?: string };
    throw new Error(firstLine(e.stderr || e.message));
  }
  // pull --ff-only on the tracked branch. Only swallow the benign "no
  // upstream / already up to date / cannot fast-forward" cases — a shallow or
  // detached clone may legitimately have no upstream, in which case the fetch
  // above is sufficient. Anything else (auth failure, corrupt index, real git
  // error) must propagate so the caller sees a real refresh failure.
  try {
    await execFileP('git', ['-C', dest, 'pull', '--ff-only'], o);
  } catch (err) {
    const e = err as { stderr?: string; message?: string };
    const msg = `${e.stderr ?? ''} ${e.message ?? ''}`;
    if (!/no upstream|not possible to fast-forward|already up to date/i.test(msg)) {
      throw new Error(firstLine(e.stderr || e.message));
    }
  }
}

/** Resolve the on-disk root that holds managed clones for a workspace. */
export function managedReposDir(dataDir: string, workspaceId: string): string {
  return path.join(dataDir, 'workspaces', workspaceId, 'repos');
}
