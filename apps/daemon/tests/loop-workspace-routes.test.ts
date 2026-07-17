import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { InstallWorkspaceCapabilityResponse, Workspace } from '@open-design/contracts';

import { closeDatabase, openDatabase } from '../src/db.js';
import { registerWorkspaceRoutes } from '../src/loop/workspace-routes.js';

describe('workspace routes', () => {
  let tempDir: string;
  let app: express.Express;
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
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-ws-routes-'));
    const db = openDatabase(tempDir, { dataDir: tempDir });
    app = express();
    app.use(express.json());
    registerWorkspaceRoutes(app, { db });
    const r = await listen(app);
    server = r.server;
    port = r.port;
  });
  afterEach(() => {
    server?.close();
    closeDatabase();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('creates and lists workspaces', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/workspaces`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Acme', storagePath: 'workspaces/acme' }),
    });
    expect(res.status).toBe(201);
    const created = ((await res.json()) as { workspace: Workspace }).workspace;
    expect(created.name).toBe('Acme');

    const list = (await (
      await fetch(`http://127.0.0.1:${port}/api/workspaces`)
    ).json()) as { workspaces: Workspace[] };
    expect(list.workspaces.map((w) => w.name)).toEqual(['Acme']);
  });

  it('rejects create without a name', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/workspaces`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
  });

  it('404s unknown workspace, returns overview for known', async () => {
    const created = ((await (
      await fetch(`http://127.0.0.1:${port}/api/workspaces`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Acme', storagePath: 'a' }),
      })
    ).json()) as { workspace: Workspace }).workspace;

    expect(
      (await fetch(`http://127.0.0.1:${port}/api/workspaces/nope`)).status,
    ).toBe(404);

    const ov = (await (
      await fetch(`http://127.0.0.1:${port}/api/workspaces/${created.id}/overview`)
    ).json()) as {
      workspace: Workspace;
      backlog: { total: number };
      pendingReviews: number;
      installations: number;
      repos: number;
    };
    expect(ov.workspace.id).toBe(created.id);
    expect(ov).toMatchObject({
      backlog: { total: 0 },
      pendingReviews: 0,
      installations: 0,
      repos: 0,
    });
  });

  it('returns a default Main Workspace', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/workspaces/default`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { workspace: Workspace };
    expect(body.workspace.name).toBe('Main Workspace');
  });

  it('installs a global capability into a workspace', async () => {
    const created = ((await (
      await fetch(`http://127.0.0.1:${port}/api/workspaces`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Acme', storagePath: 'workspaces/acme' }),
      })
    ).json()) as { workspace: Workspace }).workspace;

    const install = await fetch(
      `http://127.0.0.1:${port}/api/workspaces/${created.id}/capabilities/install`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          capabilityType: 'plugin',
          capabilityId: 'plugin:launch-video',
          versionId: '1.0.0',
        }),
      },
    );
    expect(install.status).toBe(201);
    const body = (await install.json()) as InstallWorkspaceCapabilityResponse;
    expect(body.binding).toMatchObject({
      workspaceId: created.id,
      capabilityType: 'plugin',
      capabilityId: 'plugin:launch-video',
      versionId: '1.0.0',
      enabled: true,
    });
  });
});
