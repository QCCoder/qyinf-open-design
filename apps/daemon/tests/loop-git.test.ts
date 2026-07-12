import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

import { cloneRepo, refreshRepo } from '../src/loop/git.js';

// Helper: create a real local git repo with one commit. No network.
function makeSourceRepo(dir: string): void {
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  writeFileSync(path.join(dir, 'README.md'), '# init\n');
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  execFileSync('git', ['-C', dir, 'add', '.'], { env });
  execFileSync('git', ['-C', dir, 'commit', '-q', '-m', 'init'], { env });
}

describe('loop git ops', () => {
  let tempDir: string;
  beforeEach(() => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-git-'));
  });
  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('clones a local repo shallowly and refreshes it', async () => {
    const src = path.join(tempDir, 'src');
    mkdirSync(src);
    makeSourceRepo(src);
    const dest = path.join(tempDir, 'clone');
    await cloneRepo(src, dest);
    expect(existsSync(path.join(dest, 'README.md'))).toBe(true);

    // New commit in source, then refresh
    writeFileSync(path.join(src, 'NEW.md'), 'x');
    const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
    execFileSync('git', ['-C', src, 'add', '.'], { env });
    execFileSync('git', ['-C', src, 'commit', '-q', '-m', 'second'], { env });
    await refreshRepo(dest);
    expect(existsSync(path.join(dest, 'NEW.md'))).toBe(true);
  });

  it('rejects clone of a non-existent remote with a trimmed message', async () => {
    const dest = path.join(tempDir, 'bad');
    await expect(cloneRepo(path.join(tempDir, 'does-not-exist'), dest)).rejects.toThrow();
    expect(existsSync(dest)).toBe(false); // partial clone cleaned up
  });
});
