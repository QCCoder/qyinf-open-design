// apps/daemon/tests/loop-execution-routes.test.ts
import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { closeDatabase, openDatabase } from '../src/db.js';
import { registerExecutionRoutes } from '../src/loop/execution-routes.js';
import {
  insertWorkspace, insertRequirement, insertDesignPlan,
  transitionRequirement, setDesignPlanStatus, setExecutionTaskStatus,
} from '../src/loop/persistence.js';
import type { CreateExecutionResponse, GetExecutionResponse, ListExecutionsResponse } from '@open-design/contracts';

describe('execution routes', () => {
  let tempDir: string;
  let db: Database.Database;
  let app: express.Express;
  let port = 0;
  let server: ReturnType<express.Express['listen']> | undefined;
  let wsId: string;

  async function listen(a: express.Express) {
    const s = a.listen(0, '127.0.0.1');
    await new Promise<void>((res, rej) => { s.once('listening', res); s.once('error', rej); });
    const ad = s.address(); if (!ad || typeof ad === 'string') throw new Error('no port');
    return { server: s, port: ad.port };
  }

  beforeEach(async () => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-exec-routes-'));
    db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
    app = express(); app.use(express.json());
    // inject a no-op runner so route tests never spawn a real agent / git
    registerExecutionRoutes(app, { db, dataDir: tempDir, runExecution: async (o) => {
      setExecutionTaskStatus(db, o.executionTaskId, 'delivered', { summary: 'fake', completed: true });
      return null as never;
    } });
    const r = await listen(app); server = r.server; port = r.port;
  });
  afterEach(() => { server?.close(); closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

  function approvedPlan(): { reqId: string; planId: string } {
    const req = insertRequirement(db, { id: 'r1', workspaceId: wsId, content: 'do thing', source: 'manual', priority: 'normal', triggerMode: 'manual' });
    const plan = insertDesignPlan(db, { id: 'p1', requirementId: req.id, version: 1, scopeJson: '{}', dependenciesJson: '[]', risksJson: '[]', acceptanceJson: '{}', sourceRunId: null });
    transitionRequirement(db, req.id, 'queued_for_analysis', { from: 'draft' });
    transitionRequirement(db, req.id, 'analyzing', { from: 'queued_for_analysis' });
    transitionRequirement(db, req.id, 'design_ready', { from: 'analyzing' });
    transitionRequirement(db, req.id, 'approved_for_execution', { from: 'design_ready' });
    setDesignPlanStatus(db, plan.id, 'approved');
    return { reqId: req.id, planId: plan.id };
  }

  it('rejects execution when plan is not approved (409)', async () => {
    const req = insertRequirement(db, { id: 'r2', workspaceId: wsId, content: 'x', source: 'manual', priority: 'normal', triggerMode: 'manual' });
    const plan = insertDesignPlan(db, { id: 'p2', requirementId: req.id, version: 1, scopeJson: '{}', dependenciesJson: '[]', risksJson: '[]', acceptanceJson: '{}', sourceRunId: null });
    // requirement stays draft — plan not reviewable
    const res = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/design-plans/${plan.id}/executions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    expect(res.status).toBe(409);
  });

  it('creates + runs an execution for an approved plan (200) and lists/shows it', async () => {
    const { planId } = approvedPlan();
    const res = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/design-plans/${planId}/executions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as CreateExecutionResponse;
    expect(body.executionTask.status).toBe('delivered');
    const taskId = body.executionTask.id;

    const list = (await (await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/executions`)).json()) as ListExecutionsResponse;
    expect(list.executions.map((e) => e.id)).toContain(taskId);

    const show = (await (await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/executions/${taskId}`)).json()) as GetExecutionResponse;
    expect(show.executionTask.id).toBe(taskId);
  });

  it('404 cross-workspace / unknown workspace / unknown plan', async () => {
    const ws2 = insertWorkspace(db, { name: 'W2', storagePath: 'w2' }).id;
    const { planId } = approvedPlan();
    // plan belongs to wsId; call via ws2 → 404
    const cross = await fetch(`http://127.0.0.1:${port}/api/workspaces/${ws2}/design-plans/${planId}/executions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    expect(cross.status).toBe(404);
    // unknown workspace
    expect((await fetch(`http://127.0.0.1:${port}/api/workspaces/nope/executions`)).status).toBe(404);
    // unknown execution id
    expect((await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/executions/nope`)).status).toBe(404);
  });
});
