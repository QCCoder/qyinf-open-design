import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { closeDatabase, openDatabase } from '../src/db.js';
import { registerLoopRoutes } from '../src/loop/registry.js';
import { runWorkspaceCli, runAuditCli } from '../src/cli.js';

describe('loop cli', () => {
  let tempDir: string;
  let port = 0;
  let server: ReturnType<express.Express['listen']> | undefined;

  async function listen(a: express.Express) {
    const s = a.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      s.once('listening', resolve);
      s.once('error', reject);
    });
    const addr = s.address();
    if (!addr || typeof addr === 'string') throw new Error('no port');
    return { server: s, port: addr.port };
  }

  beforeEach(async () => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-cli-'));
    const db = openDatabase(tempDir, { dataDir: tempDir });
    const app = express();
    app.use(express.json());
    registerLoopRoutes(app, { db, dataDir: tempDir, skillsRoots: [] });
    const r = await listen(app);
    server = r.server;
    port = r.port;
  });
  afterEach(() => {
    server?.close();
    closeDatabase();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('od workspace create + list --json round-trips', async () => {
    const created = await runWorkspaceCli(['create', '--name', 'Acme', '--json'], {
      daemonUrl: `http://127.0.0.1:${port}`,
    });
    // Create branch returns CreateWorkspaceResponse; narrow the union without `any`.
    if (!('workspace' in created)) throw new Error('expected CreateWorkspaceResponse');
    expect(created.workspace.name).toBe('Acme');

    const list = await runWorkspaceCli(['list', '--json'], {
      daemonUrl: `http://127.0.0.1:${port}`,
    });
    if (!('workspaces' in list)) throw new Error('expected ListWorkspacesResponse');
    expect(list.workspaces.map((w) => w.name)).toEqual(['Acme']);
  });

  it('od audit list --json returns events', async () => {
    const created = await runWorkspaceCli(['create', '--name', 'Acme', '--json'], {
      daemonUrl: `http://127.0.0.1:${port}`,
    });
    if (!('workspace' in created)) throw new Error('expected CreateWorkspaceResponse');
    const events = await runAuditCli(['list', '--workspace', created.workspace.id, '--json'], {
      daemonUrl: `http://127.0.0.1:${port}`,
    });
    expect(events.events.map((e) => e.eventType)).toEqual(['workspace_created']);
  });
});

describe('loop cli error surfacing', () => {
  // Builds an express app whose `/api/workspaces` and audit routes return a
  // non-2xx with `{ error }` BEFORE registerLoopRoutes, simulating a daemon
  // error. The list/audit CLI branches must surface `payload.error`, not crash
  // opaquely on `undefined` payload fields.
  let port = 0;
  let server: ReturnType<express.Express['listen']> | undefined;

  async function listen(a: express.Express) {
    const s = a.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      s.once('listening', resolve);
      s.once('error', reject);
    });
    const addr = s.address();
    if (!addr || typeof addr === 'string') throw new Error('no port');
    return { server: s, port: addr.port };
  }

  beforeEach(async () => {
    const app = express();
    app.use(express.json());
    app.get('/api/workspaces', (_req, res) =>
      res.status(500).json({ error: 'simulated daemon error' }),
    );
    app.get('/api/workspaces/:id/audit', (_req, res) =>
      res.status(500).json({ error: 'simulated daemon error' }),
    );
    const r = await listen(app);
    server = r.server;
    port = r.port;
  });
  afterEach(() => server?.close());

  it('od workspace list surfaces daemon error', async () => {
    await expect(
      runWorkspaceCli(['list', '--json'], { daemonUrl: `http://127.0.0.1:${port}` }),
    ).rejects.toThrow(/simulated daemon error/);
  });

  it('od audit list surfaces daemon error', async () => {
    await expect(
      runAuditCli(['list', '--workspace', 'any-id', '--json'], {
        daemonUrl: `http://127.0.0.1:${port}`,
      }),
    ).rejects.toThrow(/simulated daemon error/);
  });
});
