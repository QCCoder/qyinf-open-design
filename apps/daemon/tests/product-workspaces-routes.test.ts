import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import express from 'express';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, openDatabase } from '../src/db.js';
import { migrateProductTables } from '../src/db-product.js';
import { registerProductRoutes } from '../src/routes/product/index.js';

async function start(app: express.Application): Promise<{ server: http.Server; baseUrl: string }> {
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

interface WorkspaceListResponse {
  workspaces: Array<{ id: string; name: string; slug: string; createdAt: number }>;
}
interface WorkspaceCreateResponse {
  workspace: { id: string; name: string; slug: string; createdAt: number };
}

describe('product workspace/label routes', () => {
  let tmp: string;
  let app: express.Application;
  let server: http.Server;
  let baseUrl: string;

  beforeEach(async () => {
    tmp = mkdtempSync(path.join(os.tmpdir(), 'od-ws-'));
    const db = openDatabase(path.join(tmp, 'projects'), { dataDir: path.join(tmp, '.od') });
    migrateProductTables(db);
    app = express();
    app.use(express.json());
    registerProductRoutes(app, { db });
    ({ server, baseUrl } = await start(app));
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    closeDatabase();
    rmSync(tmp, { recursive: true, force: true });
  });

  it('creates a workspace and lists it', async () => {
    const created = await fetch(`${baseUrl}/api/workspaces`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'A', slug: 'a' }),
    });
    const cjson = (await created.json()) as WorkspaceCreateResponse;
    const list = (await (
      await fetch(`${baseUrl}/api/workspaces`)
    ).json()) as WorkspaceListResponse;
    expect(list.workspaces).toHaveLength(1);
    expect(cjson.workspace.slug).toBe('a');
  });

  it('creates a label and rejects duplicate name with 409', async () => {
    await fetch(`${baseUrl}/api/workspaces`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'A', slug: 'a' }),
    });
    // The workspace auto-generated id from `ws_<uuid>` is unknown to the test,
    // so resolve it through the list endpoint and pass it as the workspace
    // context header for the label routes.
    const list = (await (
      await fetch(`${baseUrl}/api/workspaces`)
    ).json()) as WorkspaceListResponse;
    const workspace = list.workspaces[0];
    if (!workspace) throw new Error('workspace not seeded');
    const workspaceId = workspace.id;
    const r1 = await fetch(`${baseUrl}/api/labels`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-od-workspace-id': workspaceId },
      body: JSON.stringify({ name: 'p0', color: '#f00' }),
    });
    expect(r1.status).toBe(201);
    const r2 = await fetch(`${baseUrl}/api/labels`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-od-workspace-id': workspaceId },
      body: JSON.stringify({ name: 'p0', color: '#0f0' }),
    });
    expect(r2.status).toBe(409);
  });
});
