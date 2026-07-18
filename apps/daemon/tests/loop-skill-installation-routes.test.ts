import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { closeDatabase, openDatabase } from '../src/db.js';
import { registerSkillInstallationRoutes } from '../src/loop/skill-installation-routes.js';
import { registerSkillPluginRoutes } from '../src/loop/skill-plugin-routes.js';
import { insertWorkspace } from '../src/loop/persistence.js';
import type {
  CreateSkillPluginResponse,
  InstallSkillPluginResponse,
  InstallWorkspaceCapabilityResponse,
  ListSkillInstallationsResponse,
} from '@open-design/contracts';

describe('loop skill installation routes', () => {
  let tempDir: string;
  let app: express.Express;
  let port = 0;
  let server: ReturnType<express.Express['listen']> | undefined;
  let wsId: string;
  let itemId: string;
  let versionId: string;

  async function listen(a: express.Express) {
    const s = a.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => { s.once('listening', resolve); s.once('error', reject); });
    const addr = s.address(); if (!addr || typeof addr === 'string') throw new Error('no port');
    return { server: s, port: addr.port };
  }

  beforeEach(async () => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-skinst-routes-'));
    const db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
    app = express(); app.use(express.json());
    registerSkillPluginRoutes(app, { db, skillsRoots: [] });
    registerSkillInstallationRoutes(app, { db });
    const r = await listen(app); server = r.server; port = r.port;
    // create a skill plugin to install
    const created = await (await fetch(`http://127.0.0.1:${port}/api/skill-plugins`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'G', description: '', definition: { prompt: 'x' } }),
    })).json() as CreateSkillPluginResponse;
    itemId = created.item.id;
    versionId = created.initialVersion.id;
  });
  afterEach(() => { server?.close(); closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

  it('installs, lists, updates, uninstalls', async () => {
    const inst = await (await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/skill-installations`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ libraryItemId: itemId, installedVersionId: versionId, runConfig: { model: 'haiku' } }),
    })).json() as InstallSkillPluginResponse;
    expect(inst.installation.enabled).toBe(1);
    expect(inst.installation.libraryItemId).toBe(itemId);

    const list = await (await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/skill-installations`)).json() as ListSkillInstallationsResponse;
    expect(list.installations).toHaveLength(1);

    const upd = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/skill-installations/${inst.installation.id}`, {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: 0 }),
    });
    expect(upd.status).toBe(200);

    const del = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/skill-installations/${inst.installation.id}`, { method: 'DELETE' });
    expect(del.status).toBe(204);
  });

  it('installs and lists a workspace skill binding', async () => {
    const install = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/skills/install`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ capabilityId: 'skill:brainstorming', versionId: '1' }),
    });
    expect(install.status).toBe(201);
    const body = (await install.json()) as InstallWorkspaceCapabilityResponse;
    expect(body.binding).toMatchObject({
      workspaceId: wsId,
      capabilityType: 'skill',
      capabilityId: 'skill:brainstorming',
      versionId: '1',
      enabled: true,
    });

    const list = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/skills`);
    expect(list.status).toBe(200);
    const listBody = (await list.json()) as { bindings: Array<{ capabilityId: string }> };
    expect(listBody.bindings.map((binding) => binding.capabilityId)).toEqual(['skill:brainstorming']);
  });

  it('rejects a duplicate install of the same item (400)', async () => {
    await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/skill-installations`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ libraryItemId: itemId, installedVersionId: versionId }),
    });
    const dup = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/skill-installations`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ libraryItemId: itemId, installedVersionId: versionId }),
    });
    expect(dup.status).toBe(400);
  });

  it('404s unknown workspace, 400 on unknown item/version', async () => {
    const r1 = await fetch(`http://127.0.0.1:${port}/api/workspaces/nope/skill-installations`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ libraryItemId: itemId, installedVersionId: versionId }),
    });
    expect(r1.status).toBe(404);
    const r2 = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/skill-installations`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ libraryItemId: 'nope', installedVersionId: 'nope' }),
    });
    expect(r2.status).toBe(400);
  });
});
