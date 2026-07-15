import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { closeDatabase, openDatabase } from '../src/db.js';
import { registerWorkspaceRoutes } from '../src/loop/workspace-routes.js';
import { registerResourceRoutes } from '../src/loop/resource-routes.js';
import type {
  CreateWorkspaceResourceResponse,
  ListWorkspaceResourcesResponse,
  Workspace,
} from '@open-design/contracts';

describe('loop workspace resources', () => {
  let tempDir: string;
  let app: express.Express;
  let port = 0;
  let server: ReturnType<express.Express['listen']> | undefined;
  let wsId: string;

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
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-resources-'));
    const db = openDatabase(tempDir, { dataDir: tempDir });
    // Seed a workspace directly through the Slice 1.1 store (no HTTP) for fixture isolation.
    const { insertWorkspace } = await import('../src/loop/persistence.js');
    wsId = insertWorkspace(db, { name: 'Loop WS', storagePath: 'w' }).id;
    app = express();
    app.use(express.json());
    registerWorkspaceRoutes(app, { db });
    registerResourceRoutes(app, { db, dataDir: tempDir });
    const r = await listen(app);
    server = r.server;
    port = r.port;
  });

  afterEach(() => {
    server?.close();
    closeDatabase();
    rmSync(tempDir, { recursive: true, force: true });
  });

  function resourcesUrl(workspaceId = wsId): string {
    return `http://127.0.0.1:${port}/api/workspaces/${workspaceId}/resources`;
  }

  it('creates a design_brand resource without invoking repo binding', async () => {
    const res = await fetch(resourcesUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        purpose: 'design_brand',
        sourceType: 'local',
        sourceRef: '/tmp/brand-not-required-to-exist',
        displayName: 'Brand kit',
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as CreateWorkspaceResourceResponse;
    expect(body.resource.purpose).toBe('design_brand');
    expect(body.resource.sourceType).toBe('local');
    expect(body.resource.displayName).toBe('Brand kit');
    expect(body.resource.repositoryId).toBeNull();
    // Light resources must NOT stat/clone the source — they record only.
    expect(body.resource.localRoot).toBeNull();
    expect(body.resource.status).toBe('ok');
  });

  it('projects code resources from repository bindings', async () => {
    const repoRoot = path.join(tempDir, 'mycode');
    mkdirSync(repoRoot);
    writeFileSync(path.join(repoRoot, 'README.md'), '# repo');

    const create = await fetch(resourcesUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ purpose: 'code', sourceType: 'local', sourceRef: repoRoot }),
    });
    expect(create.status).toBe(201);

    const list = await fetch(resourcesUrl());
    expect(list.status).toBe(200);
    const body = (await list.json()) as ListWorkspaceResourcesResponse;
    expect(body.resources).toEqual([
      expect.objectContaining({
        purpose: 'code',
        repositoryId: expect.any(String),
        status: 'ok',
      }),
    ]);
    // code/knowledge resources expose their bound local root.
    expect(body.resources[0]?.localRoot).toBe(repoRoot);
  });

  it('lists both repo-backed and light resources through the unified view', async () => {
    const repoRoot = path.join(tempDir, 'kb');
    mkdirSync(repoRoot);
    await fetch(resourcesUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ purpose: 'knowledge', sourceType: 'local', sourceRef: repoRoot }),
    });
    await fetch(resourcesUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ purpose: 'other', sourceType: 'git', sourceRef: 'https://example.invalid/a.git' }),
    });

    const body = (await (await fetch(resourcesUrl())).json()) as ListWorkspaceResourcesResponse;
    expect(body.resources.map((r) => r.purpose).sort()).toEqual(['knowledge', 'other']);
  });

  it('rejects missing resource purpose', async () => {
    const res = await fetch(resourcesUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sourceType: 'local', sourceRef: '/tmp/example' }),
    });
    expect(res.status).toBe(400);
  });

  it('rejects unknown source type and empty source ref', async () => {
    const a = await fetch(resourcesUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ purpose: 'other', sourceType: 'ftp', sourceRef: '/tmp/example' }),
    });
    expect(a.status).toBe(400);
    const b = await fetch(resourcesUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ purpose: 'other', sourceType: 'local', sourceRef: '   ' }),
    });
    expect(b.status).toBe(400);
  });

  it('deletes a light resource by id', async () => {
    const created = (await (await fetch(resourcesUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ purpose: 'design_brand', sourceType: 'local', sourceRef: '/tmp/brand' }),
    })).json()) as CreateWorkspaceResourceResponse;

    const del = await fetch(`${resourcesUrl()}/${created.resource.id}`, { method: 'DELETE' });
    expect(del.status).toBe(204);

    const body = (await (await fetch(resourcesUrl())).json()) as ListWorkspaceResourcesResponse;
    expect(body.resources).toHaveLength(0);
  });

  it('404s an unknown workspace', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/workspaces/nope/resources`);
    expect(res.status).toBe(404);
  });

  it('surfaces resources and counts in the workspace overview', async () => {
    await fetch(resourcesUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ purpose: 'design_brand', sourceType: 'local', sourceRef: '/tmp/brand' }),
    });
    const ov = (await (await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/overview`)).json()) as {
      workspace: Workspace;
      resources: { purpose: string }[];
      resourceCounts: Record<string, number>;
      repos: number;
    };
    expect(ov.resources.map((r) => r.purpose)).toEqual(['design_brand']);
    expect(ov.resourceCounts).toEqual({ design_brand: 1 });
    expect(ov.repos).toBe(0);
  });
});
