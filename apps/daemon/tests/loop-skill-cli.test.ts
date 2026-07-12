import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { closeDatabase, openDatabase } from '../src/db.js';
import { registerLoopRoutes } from '../src/loop/registry.js';
import { runSkillPluginCli, runSkillInstallationCli } from '../src/cli.js';
import { insertWorkspace } from '../src/loop/persistence.js';

describe('loop skill cli', () => {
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
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-skcli-'));
    const db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
    const app = express(); app.use(express.json());
    registerLoopRoutes(app, { db, dataDir: tempDir, skillsRoots: [] });
    const r = await listen(app); server = r.server; port = r.port;
  });
  afterEach(() => { server?.close(); closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

  it('od skill-plugin create + list --json', async () => {
    const url = `http://127.0.0.1:${port}`;
    const created = await runSkillPluginCli(['create', '--name', 'Greeter', '--definition', '{"prompt":"hi"}', '--json'], { daemonUrl: url });
    expect('item' in created && created.item.name).toBe('Greeter');
    const list = await runSkillPluginCli(['list', '--json'], { daemonUrl: url });
    expect('items' in list && list.items.length).toBe(1);
  });

  it('od skill-installation install + list --json', async () => {
    const url = `http://127.0.0.1:${port}`;
    const created = await runSkillPluginCli(['create', '--name', 'G', '--definition', '{}', '--json'], { daemonUrl: url });
    if (!('item' in created) || !('initialVersion' in created)) throw new Error('create failed');
    const inst = await runSkillInstallationCli(['install', '--workspace', wsId, '--item', created.item.id, '--version', created.initialVersion.id, '--json'], { daemonUrl: url });
    expect('installation' in inst).toBe(true);
    const list = await runSkillInstallationCli(['list', '--workspace', wsId, '--json'], { daemonUrl: url });
    expect('installations' in list && list.installations.length).toBe(1);
  });

  it('surfaces a daemon error (res.ok guard)', async () => {
    const url = `http://127.0.0.1:${port}`;
    await expect(runSkillInstallationCli(['install', '--workspace', wsId, '--item', 'nope', '--version', 'nope', '--json'], { daemonUrl: url })).rejects.toThrow();
  });

  it('od skill-plugin info/add-version + default list; od skill-installation update/remove', async () => {
    const url = `http://127.0.0.1:${port}`;
    const created = await runSkillPluginCli(['create', '--name', 'Greeter', '--definition', '{}', '--json'], { daemonUrl: url });
    if (!('item' in created) || !('initialVersion' in created)) throw new Error('create failed');
    const itemId = created.item.id;

    // info (GET /api/skill-plugins/:id)
    const info = await runSkillPluginCli(['info', '--item', itemId, '--json'], { daemonUrl: url });
    expect('item' in info && info.item.id).toBe(itemId);
    expect('currentVersion' in info && info.currentVersion?.id).toBe(created.initialVersion.id);

    // add-version (POST /api/skill-plugins/:id/versions)
    const av = await runSkillPluginCli(['add-version', '--item', itemId, '--definition', '{"prompt":"v2"}', '--json'], { daemonUrl: url });
    if (!('version' in av)) throw new Error('add-version failed');
    expect(av.version.version).toBe('0.2.0');
    const newVersionId = av.version.id;

    // default sub (no positional) -> list
    const defList = await runSkillPluginCli(['--json'], { daemonUrl: url });
    expect('items' in defList && defList.items.length).toBe(1);

    // install, then update enabled=0, then remove
    const inst = await runSkillInstallationCli(['install', '--workspace', wsId, '--item', itemId, '--version', newVersionId, '--json'], { daemonUrl: url });
    if (!('installation' in inst)) throw new Error('install failed');
    const instId = inst.installation.id;

    const updated = await runSkillInstallationCli(['update', '--workspace', wsId, '--installation', instId, '--enabled', '0', '--json'], { daemonUrl: url });
    expect('installation' in updated && updated.installation.enabled).toBe(0);

    const removed = await runSkillInstallationCli(['remove', '--workspace', wsId, '--installation', instId, '--json'], { daemonUrl: url });
    expect('installation' in removed && removed.installation.id).toBe(instId);

    const afterList = await runSkillInstallationCli(['list', '--workspace', wsId, '--json'], { daemonUrl: url });
    expect('installations' in afterList && afterList.installations.length).toBe(0);
  });

  it('od skill-plugin import-scan surfaces a daemon error for unknown skill', async () => {
    const url = `http://127.0.0.1:${port}`;
    await expect(runSkillPluginCli(['import-scan', '--skill-id', 'does-not-exist', '--json'], { daemonUrl: url })).rejects.toThrow();
  });
});
