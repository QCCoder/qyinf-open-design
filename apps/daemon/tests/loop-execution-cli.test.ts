// apps/daemon/tests/loop-execution-cli.test.ts
import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { closeDatabase, openDatabase } from '../src/db.js';
import { registerExecutionRoutes } from '../src/loop/execution-routes.js';
import { insertWorkspace, insertRequirement, insertDesignPlan, transitionRequirement, setDesignPlanStatus, setExecutionTaskStatus } from '../src/loop/persistence.js';
import { runExecutionCli } from '../src/cli.js';

describe('od execution CLI', () => {
  let tempDir: string;
  let db: Database.Database;
  let app: express.Express;
  let port = 0;
  let server: ReturnType<express.Express['listen']> | undefined;
  let wsId: string;
  let planId: string;

  async function listen(a: express.Express) {
    const s = a.listen(0, '127.0.0.1');
    await new Promise<void>((res, rej) => { s.once('listening', res); s.once('error', rej); });
    const ad = s.address(); if (!ad || typeof ad === 'string') throw new Error('no port');
    return { server: s, port: ad.port };
  }

  beforeEach(async () => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-exec-cli-'));
    db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
    const req = insertRequirement(db, { id: 'r1', workspaceId: wsId, content: 'do', source: 'manual', priority: 'normal', triggerMode: 'manual' });
    const plan = insertDesignPlan(db, { id: 'p1', requirementId: req.id, version: 1, scopeJson: '{}', dependenciesJson: '[]', risksJson: '[]', acceptanceJson: '{}', sourceRunId: null });
    transitionRequirement(db, req.id, 'queued_for_analysis', { from: 'draft' });
    transitionRequirement(db, req.id, 'analyzing', { from: 'queued_for_analysis' });
    transitionRequirement(db, req.id, 'design_ready', { from: 'analyzing' });
    transitionRequirement(db, req.id, 'approved_for_execution', { from: 'design_ready' });
    setDesignPlanStatus(db, plan.id, 'approved');
    planId = plan.id;

    app = express(); app.use(express.json());
    registerExecutionRoutes(app, { db, dataDir: tempDir, runExecution: async (o) => {
      setExecutionTaskStatus(db, o.executionTaskId, 'delivered', { summary: 'fake', completed: true });
      return null as never;
    } });
    const r = await listen(app); server = r.server; port = r.port;
  });
  afterEach(() => { server?.close(); closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

  it('create returns the delivered execution (--json)', async () => {
    const out = await runExecutionCli(['create', '--workspace', wsId, '--plan', planId, '--json'], { daemonUrl: `http://127.0.0.1:${port}` });
    expect((out as { executionTask: { status: string } }).executionTask.status).toBe('delivered');
  });

  it('list returns executions; show returns detail', async () => {
    const created = await runExecutionCli(['create', '--workspace', wsId, '--plan', planId, '--json'], { daemonUrl: `http://127.0.0.1:${port}` });
    const id = (created as { executionTask: { id: string } }).executionTask.id;
    const list = await runExecutionCli(['list', '--workspace', wsId, '--json'], { daemonUrl: `http://127.0.0.1:${port}` });
    expect((list as { executions: { id: string }[] }).executions.map((e) => e.id)).toContain(id);
    const show = await runExecutionCli(['show', '--workspace', wsId, '--execution', id, '--json'], { daemonUrl: `http://127.0.0.1:${port}` });
    expect((show as { executionTask: { id: string } }).executionTask.id).toBe(id);
  });
});
