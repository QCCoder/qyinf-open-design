// apps/daemon/tests/loop-repo-exec-config.test.ts
import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { closeDatabase, openDatabase } from '../src/db.js';
import { insertWorkspace } from '../src/loop/persistence.js';
import { registerRepoRoutes } from '../src/loop/repo-routes.js';
import type { BindRepoResponse, UpdateRepoResponse } from '@open-design/contracts';

describe('repo binding exec config routes', () => {
  let tempDir: string;
  let db: Database.Database;
  let app: express.Express;
  let port = 0;
  let server: ReturnType<express.Express['listen']> | undefined;
  let wsId: string;

  async function listen(a: express.Express) {
    const s = a.listen(0, '127.0.0.1');
    await new Promise<void>((res, rej) => { s.once('listening', res); s.once('error', rej); });
    const ad = s.address();
    if (!ad || typeof ad === 'string') throw new Error('no port');
    return { server: s, port: ad.port };
  }

  beforeEach(async () => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-repoexec-routes-'));
    db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
    app = express();
    app.use(express.json());
    registerRepoRoutes(app, { db, dataDir: tempDir });
    const r = await listen(app);
    server = r.server; port = r.port;
  });
  afterEach(() => { server?.close(); closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

  it('POST /repos persists custom baseBranch/pushRemote; defaults when omitted', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'code', sourceType: 'local', sourceRef: tempDir, baseBranch: 'main' }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as BindRepoResponse;
    expect(body.repo.baseBranch).toBe('main');
    expect(body.repo.pushRemote).toBe('origin'); // default
  });

  it('PATCH /repos/:repoId updates baseBranch/pushRemote', async () => {
    const created = (await (await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'code', sourceType: 'local', sourceRef: tempDir }),
    })).json()) as BindRepoResponse;
    const res = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/repos/${created.repo.id}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ baseBranch: 'develop', pushRemote: 'upstream' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as UpdateRepoResponse;
    expect(body.repo.baseBranch).toBe('develop');
    expect(body.repo.pushRemote).toBe('upstream');
  });
});
