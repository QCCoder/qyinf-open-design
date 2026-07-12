import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { closeDatabase, openDatabase } from '../src/db.js';
import { registerRepoRoutes } from '../src/loop/repo-routes.js';
import type { ListRepoFilesResponse, BindRepoResponse } from '@open-design/contracts';

describe('loop repo files', () => {
  let tempDir: string;
  let app: express.Express;
  let port = 0;
  let server: ReturnType<express.Express['listen']> | undefined;
  let wsId: string;
  let repoId: string;
  let localRoot: string;

  async function listen(a: express.Express): Promise<{ server: ReturnType<express.Express['listen']>; port: number }> {
    const s = a.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => { s.once('listening', resolve); s.once('error', reject); });
    const addr = s.address(); if (!addr || typeof addr === 'string') throw new Error('no port');
    return { server: s, port: addr.port };
  }

  beforeEach(async () => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-repo-files-'));
    const db = openDatabase(tempDir, { dataDir: tempDir });
    const { insertWorkspace } = await import('../src/loop/persistence.js');
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
    localRoot = path.join(tempDir, 'mycode');
    mkdirSync(localRoot); mkdirSync(path.join(localRoot, 'sub'));
    writeFileSync(path.join(localRoot, 'a.txt'), 'hello');
    writeFileSync(path.join(localRoot, 'sub', 'b.txt'), 'x');
    app = express(); app.use(express.json());
    registerRepoRoutes(app, { db, dataDir: tempDir });
    const r = await listen(app); server = r.server; port = r.port;
    const created = await (await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'code', sourceType: 'local', sourceRef: localRoot }),
    })).json() as BindRepoResponse;
    repoId = created.repo.id;
  });
  afterEach(() => { server?.close(); closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

  it('lists the root dir single-level (files + dirs)', async () => {
    const json = await (await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos/${repoId}/files`)).json() as ListRepoFilesResponse;
    const names = json.entries.map((e) => e.name).sort();
    expect(names).toEqual(['a.txt', 'sub']);
    const sub = json.entries.find((e) => e.name === 'sub');
    expect(sub?.type).toBe('dir');
  });

  it('drills into a subdirectory via ?path=', async () => {
    const json = await (await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos/${repoId}/files?path=sub`)).json() as ListRepoFilesResponse;
    expect(json.entries.map((e) => e.name)).toEqual(['b.txt']);
  });

  it('rejects path traversal with 403', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos/${repoId}/files?path=${encodeURIComponent('../../etc')}`);
    expect(res.status).toBe(403);
  });

  it('404s unknown repo', async () => {
    expect((await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos/nope/files`)).status).toBe(404);
  });
});
