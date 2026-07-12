import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { closeDatabase, openDatabase } from '../src/db.js';
import { registerBacklogRoutes } from '../src/loop/backlog-routes.js';
import { listAuditEvents } from '../src/loop/audit.js';
import { insertWorkspace } from '../src/loop/persistence.js';
import type { CreateRequirementResponse, ListRequirementsResponse } from '@open-design/contracts';

describe('loop backlog routes (CRUD + pause)', () => {
  let tempDir: string;
  let db: Database.Database;
  let app: express.Express;
  let port = 0;
  let server: ReturnType<express.Express['listen']> | undefined;
  let wsId: string;

  async function listen(a: express.Express) {
    const s = a.listen(0, '127.0.0.1');
    await new Promise<void>((res, rej) => {
      s.once('listening', res);
      s.once('error', rej);
    });
    const ad = s.address();
    if (!ad || typeof ad === 'string') throw new Error('no port');
    return { server: s, port: ad.port };
  }

  beforeEach(async () => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-bl-routes-'));
    db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
    app = express();
    app.use(express.json());
    registerBacklogRoutes(app, { db, dataDir: tempDir });
    const r = await listen(app);
    server = r.server;
    port = r.port;
  });
  afterEach(() => {
    server?.close();
    closeDatabase();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('creates (auto → queued_for_analysis) + lists + gets + patches', async () => {
    const created = (await (
      await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ content: 'do X', triggerMode: 'auto' }),
      })
    ).json()) as CreateRequirementResponse;
    expect(created.requirement.status).toBe('queued_for_analysis');
    expect(created.requirement.content).toBe('do X');
    // audit afterState must reflect the post-transition status, not the stale draft row.
    // listAuditEvents returns afterState as a JSON string (no parse-on-read), so parse here.
    const createdEvents = listAuditEvents(db, wsId, {
      objectType: 'backlog',
      eventType: 'backlog_created',
    });
    expect(createdEvents).toHaveLength(1);
    const ev = createdEvents[0];
    if (!ev) throw new Error('expected a backlog_created audit event');
    const afterState = JSON.parse(String(ev.afterState)) as { status: string };
    expect(afterState.status).toBe('queued_for_analysis');
    const list = (await (
      await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog`)
    ).json()) as ListRequirementsResponse;
    expect(list.requirements).toHaveLength(1);
    const patched = await fetch(
      `http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/${created.requirement.id}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ priority: 'high' }),
      },
    );
    expect(patched.status).toBe(200);
  });

  it('manual create stays draft; pause from queued_for_analysis → draft', async () => {
    const created = (await (
      await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ content: 'y', triggerMode: 'manual' }),
      })
    ).json()) as CreateRequirementResponse;
    expect(created.requirement.status).toBe('draft');
    // queue then pause
    await fetch(
      `http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/${created.requirement.id}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'queued_for_analysis' }),
      },
    );
    const paused = (await (
      await fetch(
        `http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/${created.requirement.id}/pause`,
        { method: 'POST' },
      )
    ).json()) as { requirement: { status: string } };
    expect(paused.requirement.status).toBe('draft');
  });

  it('404 unknown workspace; 400 missing content', async () => {
    expect(
      (
        await fetch(`http://127.0.0.1:${port}/api/workspaces/nope/backlog`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ content: 'x' }),
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({}),
        })
      ).status,
    ).toBe(400);
  });
});
