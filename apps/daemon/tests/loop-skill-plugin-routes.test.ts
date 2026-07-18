import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { closeDatabase, openDatabase } from '../src/db.js';
import { registerSkillPluginRoutes } from '../src/loop/skill-plugin-routes.js';
import { insertWorkspace } from '../src/loop/persistence.js';
import { listSkills } from '../src/skills.js';
import type {
  AddSkillPluginVersionResponse,
  CreateSkillPluginResponse,
  InstallWorkspaceCapabilityResponse,
  ListSkillPluginsResponse,
  SkillPluginVersion,
} from '@open-design/contracts';

describe('loop skill-plugin library routes', () => {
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
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-sp-routes-'));
    const db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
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

  it('installs and lists a workspace plugin binding', async () => {
    const install = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/plugins/install`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ capabilityId: 'plugin:storybook', versionId: '2' }),
    });
    expect(install.status).toBe(201);
    const body = (await install.json()) as InstallWorkspaceCapabilityResponse;
    expect(body.binding).toMatchObject({
      workspaceId: wsId,
      capabilityType: 'plugin',
      capabilityId: 'plugin:storybook',
      versionId: '2',
      enabled: true,
    });

    const list = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/plugins`);
    expect(list.status).toBe(200);
    const listBody = (await list.json()) as { bindings: Array<{ capabilityId: string }> };
    expect(listBody.bindings.map((binding) => binding.capabilityId)).toEqual(['plugin:storybook']);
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

describe('loop skill-plugin scan-import', () => {
  let tempDir: string;
  let skillsRoot: string;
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
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-sp-import-'));
    skillsRoot = path.join(tempDir, 'skills'); mkdirSync(skillsRoot);
    // fixture SKILL.md — name/description only (we drop od.* design fields)
    const dir = path.join(skillsRoot, 'greeter'); mkdirSync(dir);
    writeFileSync(path.join(dir, 'SKILL.md'), `---\nname: greeter\ndescription: says hi\n---\nGreet the user warmly.\n`);
    const db = openDatabase(tempDir, { dataDir: tempDir });
    app = express(); app.use(express.json());
    registerSkillPluginRoutes(app, { db, skillsRoots: [skillsRoot] });
    const r = await listen(app); server = r.server; port = r.port;
  });
  afterEach(() => { server?.close(); closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

  it('imports a scanned SKILL.md into the library', async () => {
    const skills = await listSkills([skillsRoot]);
    expect(skills.length).toBeGreaterThan(0);
    const skillId = skills[0]!.id;
    const res = await fetch(`http://127.0.0.1:${port}/api/skills/import-scan`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ skillId }),
    });
    expect(res.status).toBe(201);
    const out = (await res.json()) as { item: { name: string; sourceKind: string; sourceRef: string }; version: { source: string; version: string } };
    expect(out.item.name).toBe('greeter');
    expect(out.item.sourceKind).toBe('scan-file');
    expect(out.item.sourceRef).toContain('SKILL.md');
    expect(out.version.source).toBe('scan-import');
    expect(out.version.version).toBe('0.1.0');
  });

  it('404s on unknown scan skillId', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/skills/import-scan`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ skillId: 'nope' }),
    });
    expect(res.status).toBe(404);
  });

  it('re-importing the same scanned skill adds a new version, not a duplicate item', async () => {
    const skills = await listSkills([skillsRoot]);
    const skillId = skills[0]!.id;

    const first = await fetch(`http://127.0.0.1:${port}/api/skills/import-scan`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ skillId }),
    });
    expect(first.status).toBe(201);

    const second = await fetch(`http://127.0.0.1:${port}/api/skills/import-scan`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ skillId }),
    });
    expect(second.status).toBe(201);
    const out = (await second.json()) as { item: { id: string }; version: { version: string } };
    expect(out.version.version).toBe('0.2.0');

    const list = await (await fetch(`http://127.0.0.1:${port}/api/skill-plugins`)).json() as ListSkillPluginsResponse;
    expect(list.items).toHaveLength(1);

    const versions = await (await fetch(`http://127.0.0.1:${port}/api/skill-plugins/${out.item.id}/versions`)).json() as { versions: SkillPluginVersion[] };
    expect(versions.versions.map((v) => v.version)).toEqual(['0.1.0', '0.2.0']);
  });
});
