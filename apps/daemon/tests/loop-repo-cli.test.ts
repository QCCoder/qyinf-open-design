import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { closeDatabase, openDatabase } from '../src/db.js';
import { registerLoopRoutes } from '../src/loop/registry.js';
import { runRepoCli } from '../src/cli.js';
import { insertWorkspace } from '../src/loop/persistence.js';

describe('loop repo cli', () => {
  let tempDir: string;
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
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-repo-cli-'));
    const db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
    const app = express(); app.use(express.json());
    registerLoopRoutes(app, { db, dataDir: tempDir, skillsRoots: [] });
    const r = await listen(app); server = r.server; port = r.port;
  });
  afterEach(() => { server?.close(); closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

  it('od repo bind + list --json round-trips a local repo', async () => {
    const localSrc = path.join(tempDir, 'code'); mkdirSync(localSrc);
    const url = `http://127.0.0.1:${port}`;
    const bound = await runRepoCli(['bind', '--workspace', wsId, '--kind', 'code', '--source-type', 'local', '--source-ref', localSrc, '--json'], { daemonUrl: url });
    expect('repo' in bound && bound.repo.sourceType).toBe('local');
    const list = await runRepoCli(['list', '--workspace', wsId, '--json'], { daemonUrl: url });
    expect('repos' in list && list.repos).toHaveLength(1);
  });

  it('od repo files --json lists entries', async () => {
    const localSrc = path.join(tempDir, 'code'); mkdirSync(localSrc);
    const url = `http://127.0.0.1:${port}`;
    const bound = await runRepoCli(['bind', '--workspace', wsId, '--kind', 'code', '--source-type', 'local', '--source-ref', localSrc, '--json'], { daemonUrl: url });
    if (!('repo' in bound)) throw new Error('bind failed');
    const files = await runRepoCli(['files', '--workspace', wsId, '--repo', bound.repo.id, '--json'], { daemonUrl: url });
    expect('entries' in files && Array.isArray(files.entries)).toBe(true);
  });

  it('surfaces a daemon error (res.ok guard) on bad input', async () => {
    const url = `http://127.0.0.1:${port}`;
    await expect(runRepoCli(['bind', '--workspace', wsId, '--kind', 'code', '--source-type', 'local', '--source-ref', '   ', '--json'], { daemonUrl: url })).rejects.toThrow();
  });
});
