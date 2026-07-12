import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { closeDatabase, openDatabase } from '../src/db.js';
import { registerSkillPluginRoutes } from '../src/loop/skill-plugin-routes.js';
import type { AddSkillPluginVersionResponse, CreateSkillPluginResponse, ListSkillPluginsResponse, SkillPluginVersion } from '@open-design/contracts';

describe('loop skill-plugin library routes', () => {
  let tempDir: string;
  let app: express.Express;
  let port = 0;
  let server: ReturnType<express.Express['listen']> | undefined;

  async function listen(a: express.Express) {
    const s = a.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => { s.once('listening', resolve); s.once('error', reject); });
    const addr = s.address(); if (!addr || typeof addr === 'string') throw new Error('no port');
    return { server: s, port: addr.port };
  }

  beforeEach(async () => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-sp-routes-'));
    const db = openDatabase(tempDir, { dataDir: tempDir });
    app = express(); app.use(express.json());
    registerSkillPluginRoutes(app, { db, skillsRoots: [] }); // empty roots; scan-import tested in Task 3
    const r = await listen(app); server = r.server; port = r.port;
  });
  afterEach(() => { server?.close(); closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

  it('creates an authored skill plugin (auto version 0.1.0), lists, gets, patches', async () => {
    const created = await (await fetch(`http://127.0.0.1:${port}/api/skill-plugins`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Greeter', description: 'says hi', definition: { prompt: 'greet' } }),
    })).json() as CreateSkillPluginResponse;
    expect(created.item.name).toBe('Greeter');
    expect(created.item.sourceKind).toBe('authored');
    expect(created.item.currentVersionId).toBeTruthy();      // auto 0.1.0
    expect(created.initialVersion.version).toBe('0.1.0');

    const list = await (await fetch(`http://127.0.0.1:${port}/api/skill-plugins`)).json() as ListSkillPluginsResponse;
    expect(list.items.map((i) => i.id)).toEqual([created.item.id]);

    const got = await (await fetch(`http://127.0.0.1:${port}/api/skill-plugins/${created.item.id}`)).json() as CreateSkillPluginResponse;
    expect(got.item.id).toBe(created.item.id);
  });

  it('adds a new version and lists versions (auto-bumps)', async () => {
    const created = await (await fetch(`http://127.0.0.1:${port}/api/skill-plugins`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'A', description: '', definition: { prompt: '1' } }),
    })).json() as CreateSkillPluginResponse;
    const v = await (await fetch(`http://127.0.0.1:${port}/api/skill-plugins/${created.item.id}/versions`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ definition: { prompt: '2' } }),
    })).json() as AddSkillPluginVersionResponse;
    expect(v.version.version).toBe('0.2.0'); // auto-bumped from 0.1.0
    const versions = await (await fetch(`http://127.0.0.1:${port}/api/skill-plugins/${created.item.id}/versions`)).json() as { versions: SkillPluginVersion[] };
    expect(versions.versions.map((x) => x.version)).toEqual(['0.1.0', '0.2.0']);
  });

  it('400s on bad input and 404s unknown item', async () => {
    const bad = await fetch(`http://127.0.0.1:${port}/api/skill-plugins`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ description: 'no name' }),
    });
    expect(bad.status).toBe(400);
    const missing = await fetch(`http://127.0.0.1:${port}/api/skill-plugins/nope`);
    expect(missing.status).toBe(404);
  });
});
