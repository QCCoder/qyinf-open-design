import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { closeDatabase, openDatabase } from '../src/db.js';
import { appendAuditEvent, listAuditEvents, registerAuditRoutes } from '../src/loop/audit.js';

describe('loop audit', () => {
  let tempDir: string;
  let db: ReturnType<typeof openDatabase>;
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
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-audit-'));
    db = openDatabase(tempDir, { dataDir: tempDir });
    app = express();
    app.use(express.json());
    registerAuditRoutes(app, { db });
    const r = await listen(app);
    server = r.server;
    port = r.port;
  });
  afterEach(() => {
    server?.close();
    closeDatabase();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('appends and lists events, newest-first', () => {
    appendAuditEvent(db, { workspaceId: 'w1', actor: 'local', objectType: 'workspace', objectId: 'w1', eventType: 'workspace_created', afterState: { id: 'w1' } });
    appendAuditEvent(db, { workspaceId: 'w1', actor: 'system', objectType: 'backlog', objectId: 'r1', eventType: 'analysis_started' });
    const events = listAuditEvents(db, 'w1');
    expect(events).toHaveLength(2);
    expect(events[0]!.eventType).toBe('analysis_started'); // newest first
    expect(events[1]!.eventType).toBe('workspace_created');
    expect(events[0]!.actor).toBe('system');
    expect(events[0]!.actorUserId).toBeNull();
  });

  it('filters by object_type and event_type', () => {
    appendAuditEvent(db, { workspaceId: 'w1', actor: 'local', objectType: 'workspace', objectId: 'w1', eventType: 'workspace_created' });
    appendAuditEvent(db, { workspaceId: 'w1', actor: 'system', objectType: 'backlog', objectId: 'r1', eventType: 'analysis_started' });
    expect(listAuditEvents(db, 'w1', { objectType: 'backlog' }).map((e) => e.eventType)).toEqual(['analysis_started']);
    expect(listAuditEvents(db, 'w1', { eventType: 'workspace_created' }).map((e) => e.objectType)).toEqual(['workspace']);
  });

  it('GET /api/workspaces/:id/audit returns events', async () => {
    appendAuditEvent(db, { workspaceId: 'w1', actor: 'local', objectType: 'workspace', objectId: 'w1', eventType: 'workspace_created' });
    const json = await (await fetch(`http://127.0.0.1:${port}/api/workspaces/w1/audit`)).json() as { events: { eventType: string }[] };
    expect(json.events).toHaveLength(1);
    expect(json.events[0]!.eventType).toBe('workspace_created');
  });
});
