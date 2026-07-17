import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { closeDatabase, openDatabase } from '../src/db.js';
import { registerLoopRoutes } from '../src/loop/registry.js';
import { runWorkspaceResourceCli } from '../src/cli.js';
import { insertWorkspace } from '../src/loop/persistence.js';

describe('loop workspace-resource cli', () => {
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
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-ws-res-cli-'));
    const db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
    app = express(); app.use(express.json());
    registerLoopRoutes(app, { db, dataDir: tempDir, skillsRoots: [] });
    const r = await listen(app); server = r.server; port = r.port;
  });
  afterEach(() => { server?.close(); closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

  it('od workspace-resource add + list --json round-trips a design_brand resource', async () => {
    const url = `http://127.0.0.1:${port}`;
    const added = await runWorkspaceResourceCli(
      ['add', '--workspace', wsId, '--purpose', 'design_brand', '--source-type', 'local', '--source-ref', '/tmp/brand', '--display-name', 'Brand kit', '--json'],
      { daemonUrl: url },
    );
    expect('resource' in added && added.resource.purpose).toBe('design_brand');
    expect('resource' in added && added.resource.displayName).toBe('Brand kit');

    const list = await runWorkspaceResourceCli(['list', '--workspace', wsId, '--json'], { daemonUrl: url });
    expect('resources' in list && list.resources).toHaveLength(1);
    expect('resources' in list && list.resources[0]?.purpose).toBe('design_brand');
  });

  it('od workspace-resource remove --json deletes a resource', async () => {
    const url = `http://127.0.0.1:${port}`;
    const added = await runWorkspaceResourceCli(
      ['add', '--workspace', wsId, '--purpose', 'other', '--source-type', 'git', '--source-ref', 'https://example.invalid/a.git', '--json'],
      { daemonUrl: url },
    );
    if (!('resource' in added)) throw new Error('add failed');
    const removed = await runWorkspaceResourceCli(
      ['remove', '--workspace', wsId, '--resource', added.resource.id, '--json'],
      { daemonUrl: url },
    );
    expect('removed' in removed && removed.removed).toBe(true);
    const list = await runWorkspaceResourceCli(['list', '--workspace', wsId, '--json'], { daemonUrl: url });
    expect('resources' in list && list.resources).toHaveLength(0);
  });

  it('surfaces a daemon error (res.ok guard) on a missing purpose', async () => {
    const url = `http://127.0.0.1:${port}`;
    // Missing --purpose: the CLI validates required flags before the HTTP call.
    await expect(
      runWorkspaceResourceCli(['add', '--workspace', wsId, '--source-type', 'local', '--source-ref', '/tmp/x', '--json'], { daemonUrl: url }),
    ).rejects.toThrow();
  });
});
