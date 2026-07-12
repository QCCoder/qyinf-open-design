import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

import { closeDatabase, openDatabase } from '../src/db.js';
import { registerRepoRoutes } from '../src/loop/repo-routes.js';
import type { BindRepoResponse, ListReposResponse } from '@open-design/contracts';

function makeSourceRepo(dir: string): void {
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  writeFileSync(path.join(dir, 'README.md'), 'hi');
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  execFileSync('git', ['-C', dir, 'add', '.'], { env });
  execFileSync('git', ['-C', dir, 'commit', '-q', '-m', 'init'], { env });
}

describe('loop repo routes', () => {
  let tempDir: string;
  let app: express.Express;
  let port = 0;
  let server: ReturnType<express.Express['listen']> | undefined;
  let wsId: string;

  async function listen(a: express.Express) {
    const s = a.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => { s.once('listening', resolve); s.once('error', reject); });
    const addr = s.address(); if (!addr || typeof addr === 'string') throw new Error('no port');
    return { server: s, port: addr.port };
  }

  beforeEach(async () => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-repo-routes-'));
    const db = openDatabase(tempDir, { dataDir: tempDir });
    // create a workspace directly via the Slice 1.1 store (no HTTP) for fixture isolation
    const { insertWorkspace } = await import('../src/loop/persistence.js');
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
    app = express(); app.use(express.json());
    registerRepoRoutes(app, { db, dataDir: tempDir });
    const r = await listen(app); server = r.server; port = r.port;
  });
  afterEach(() => { server?.close(); closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

  it('binds a local code repo (no clone) and lists it', async () => {
    const localSrc = path.join(tempDir, 'mycode'); mkdirSync(localSrc);
    const res = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'code', sourceType: 'local', sourceRef: localSrc }),
    });
    expect(res.status).toBe(201);
    const { repo } = (await res.json()) as BindRepoResponse;
    expect(repo.sourceType).toBe('local');
    expect(repo.syncStatus).toBe('ok');
    expect(repo.localRoot).toBe(localSrc);

    const list = await (await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos`)).json() as ListReposResponse;
    expect(list.repos.map((r) => r.id)).toEqual([repo.id]);
  });

  it('binds a git repo (clones into managed dir) and refreshes', async () => {
    const src = path.join(tempDir, 'src'); mkdirSync(src); makeSourceRepo(src);
    const res = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'code', sourceType: 'git', sourceRef: src }),
    });
    expect(res.status).toBe(201);
    const { repo } = (await res.json()) as BindRepoResponse;
    expect(repo.syncStatus).toBe('ok');
    expect(existsSync(path.join(repo.localRoot, 'README.md'))).toBe(true);

    const refresh = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos/${repo.id}/refresh`, { method: 'POST' });
    expect(refresh.status).toBe(200);
  });

  it('rejects a second knowledge repo (≤1)', async () => {
    const p = path.join(tempDir, 'k1'); mkdirSync(p);
    const a = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'knowledge', sourceType: 'local', sourceRef: p }),
    });
    expect(a.status).toBe(201);
    const b = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'knowledge', sourceType: 'local', sourceRef: path.join(tempDir, 'k2') }),
    });
    expect(b.status).toBe(400);
  });

  it('rejects bind with unknown workspace (404) and bad input (400)', async () => {
    const r1 = await fetch(`http://127.0.0.1:${port}/api/workspaces/nope/repos`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'code', sourceType: 'local', sourceRef: tempDir }),
    });
    expect(r1.status).toBe(404);
    const r2 = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'code', sourceType: 'local', sourceRef: '   ' }),
    });
    expect(r2.status).toBe(400);
  });

  it('removes a repo (git managed dir is deleted)', async () => {
    const src = path.join(tempDir, 'src'); mkdirSync(src); makeSourceRepo(src);
    const { repo } = await (await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'code', sourceType: 'git', sourceRef: src }),
    })).json() as BindRepoResponse;
    const del = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos/${repo.id}`, { method: 'DELETE' });
    expect(del.status).toBe(204);
    expect(existsSync(repo.localRoot)).toBe(false);
    const list = await (await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos`)).json() as ListReposResponse;
    expect(list.repos).toHaveLength(0);
  });

  it('removes a local repo without deleting the user\'s path', async () => {
    const localSrc = path.join(tempDir, 'usercode'); mkdirSync(localSrc);
    writeFileSync(path.join(localSrc, 'keep.txt'), 'mine');
    const { repo } = await (await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'code', sourceType: 'local', sourceRef: localSrc }),
    })).json() as BindRepoResponse;
    expect(repo.localRoot).toBe(localSrc);

    const del = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos/${repo.id}`, { method: 'DELETE' });
    expect(del.status).toBe(204);
    // The user's directory must survive the DELETE.
    expect(existsSync(localSrc)).toBe(true);
    expect(existsSync(path.join(localSrc, 'keep.txt'))).toBe(true);
    // The repo row is gone.
    const list = await (await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos`)).json() as ListReposResponse;
    expect(list.repos).toHaveLength(0);
  });
});
