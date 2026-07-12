import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { closeDatabase, openDatabase } from '../src/db.js';
import { registerBacklogRoutes, type AgentRunner } from '../src/loop/backlog-routes.js';
import { listAuditEvents } from '../src/loop/audit.js';
import { insertWorkspace } from '../src/loop/persistence.js';
import type {
  AnalyzeRequirementResponse,
  CreateRequirementResponse,
  GetDesignPlanResponse,
  ListDesignPlansResponse,
  ListRequirementsResponse,
} from '@open-design/contracts';

/** Fake agentRunner returning valid Design Plan JSON. Tests override by
 *  re-registering routes with a different runner when they need throw-then-succeed. */
const fakeOkRunner: AgentRunner = async () =>
  JSON.stringify({ scope: { goal: 'g' }, dependencies: [], risks: [], acceptance: {} });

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
    registerBacklogRoutes(app, { db, dataDir: tempDir, agentRunner: fakeOkRunner, agentId: 'claude' });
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

  it('POST /analyze runs analysis → design_ready + design plan v1; GET design-plans; GET design-plan/:id; 404 unknown', async () => {
    // manual create → draft; queue; then analyze.
    const created = (await (
      await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ content: 'do X', triggerMode: 'manual' }),
      })
    ).json()) as CreateRequirementResponse;
    expect(created.requirement.status).toBe('draft');

    const analyzeRes = await fetch(
      `http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/${created.requirement.id}/analyze`,
      { method: 'POST' },
    );
    expect(analyzeRes.status).toBe(200);
    const out = (await analyzeRes.json()) as AnalyzeRequirementResponse;
    expect(out.requirement.status).toBe('design_ready');
    expect(out.designPlan.version).toBe(1);
    expect(out.designPlan.planStatus).toBe('draft');
    expect(out.designPlan.requirementId).toBe(created.requirement.id);

    // audit trail: analysis_started then analysis_succeeded.
    const started = listAuditEvents(db, wsId, {
      objectType: 'backlog',
      eventType: 'analysis_started',
    });
    expect(started).toHaveLength(1);
    const succeeded = listAuditEvents(db, wsId, {
      objectType: 'backlog',
      eventType: 'analysis_succeeded',
    });
    expect(succeeded).toHaveLength(1);

    // GET design-plans (requirement-scoped).
    const plans = (await (
      await fetch(
        `http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/${created.requirement.id}/design-plans`,
      )
    ).json()) as ListDesignPlansResponse;
    expect(plans.designPlans).toHaveLength(1);
    expect(plans.designPlans[0]?.id).toBe(out.designPlan.id);

    // GET design-plan/:planId (workspace-scoped).
    const plan = (await (
      await fetch(
        `http://127.0.0.1:${port}/api/workspaces/${wsId}/design-plans/${out.designPlan.id}`,
      )
    ).json()) as GetDesignPlanResponse;
    expect(plan.designPlan.id).toBe(out.designPlan.id);
    expect(plan.designPlan.version).toBe(1);

    // 404 for unknown plan id.
    expect(
      (
        await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/design-plans/nope`).then((r) =>
          r,
        )
      ).status,
    ).toBe(404);

    // 404 for design-plans under an unknown requirement.
    expect(
      (
        await fetch(
          `http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/nope/design-plans`,
        )
      ).status,
    ).toBe(404);

    // 404 for /analyze on an unknown requirement.
    expect(
      (
        await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/nope/analyze`, {
          method: 'POST',
        })
      ).status,
    ).toBe(404);
  });

  it('POST /analyze from design_ready re-runs and supersedes prior plan (v2)', async () => {
    const created = (await (
      await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ content: 'redo me', triggerMode: 'manual' }),
      })
    ).json()) as CreateRequirementResponse;
    const first = (await (
      await fetch(
        `http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/${created.requirement.id}/analyze`,
        { method: 'POST' },
      )
    ).json()) as AnalyzeRequirementResponse;
    expect(first.designPlan.version).toBe(1);
    // re-run straight from design_ready (queueable) → v2, v1 superseded.
    const second = (await (
      await fetch(
        `http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/${created.requirement.id}/analyze`,
        { method: 'POST' },
      )
    ).json()) as AnalyzeRequirementResponse;
    expect(second.designPlan.version).toBe(2);
    expect(second.designPlan.planStatus).toBe('draft');
    const plans = (await (
      await fetch(
        `http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/${created.requirement.id}/design-plans`,
      )
    ).json()) as ListDesignPlansResponse;
    expect(plans.designPlans).toHaveLength(2);
    const v1 = plans.designPlans.find((p) => p.version === 1);
    expect(v1?.planStatus).toBe('superseded');
  });

  it('auto-trigger create (auto) ends at design_ready with a v1 design plan', async () => {
    const created = (await (
      await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ content: 'auto me', triggerMode: 'auto' }),
      })
    ).json()) as CreateRequirementResponse;
    // creation returns immediately at queued_for_analysis; the fire-and-forget
    // analysis drives it to design_ready. Poll the requirement until it lands.
    const deadline = Date.now() + 5_000;
    let final: CreateRequirementResponse['requirement'] | undefined;
    while (Date.now() < deadline) {
      const cur = (await (
        await fetch(
          `http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/${created.requirement.id}`,
        )
      ).json()) as CreateRequirementResponse;
      final = cur.requirement;
      if (final.status === 'design_ready' || final.status === 'failed') break;
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(final?.status).toBe('design_ready');
    const plans = (await (
      await fetch(
        `http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/${created.requirement.id}/design-plans`,
      )
    ).json()) as ListDesignPlansResponse;
    expect(plans.designPlans).toHaveLength(1);
    expect(plans.designPlans[0]?.version).toBe(1);
  });
});

describe('loop backlog routes (/analyze failure + /retry)', () => {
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
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-bl-retry-'));
    db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
    app = express();
    app.use(express.json());
    // throwing runner — every analysis fails.
    const boom: AgentRunner = async () => {
      throw new Error('agent exploded');
    };
    registerBacklogRoutes(app, { db, dataDir: tempDir, agentRunner: boom, agentId: 'claude' });
    const r = await listen(app);
    server = r.server;
    port = r.port;
  });
  afterEach(() => {
    server?.close();
    closeDatabase();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('POST /analyze on runner-throw → 500 + status failed + analysis_failed audit; /retry re-queues', async () => {
    const created = (await (
      await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ content: 'will fail', triggerMode: 'manual' }),
      })
    ).json()) as CreateRequirementResponse;
    const analyzeRes = await fetch(
      `http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/${created.requirement.id}/analyze`,
      { method: 'POST' },
    );
    expect(analyzeRes.status).toBe(500);
    const body = (await analyzeRes.json()) as { error: string };
    expect(body.error).toContain('agent exploded');

    // requirement landed at failed.
    const failed = (await (
      await fetch(
        `http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/${created.requirement.id}`,
      )
    ).json()) as CreateRequirementResponse;
    expect(failed.requirement.status).toBe('failed');

    // analysis_failed audit recorded with the error message.
    const failedAudits = listAuditEvents(db, wsId, {
      objectType: 'backlog',
      eventType: 'analysis_failed',
    });
    expect(failedAudits).toHaveLength(1);
    expect(String(failedAudits[0]?.afterState)).toContain('agent exploded');

    // /retry re-queues (failed → queued_for_analysis).
    const retryRes = await fetch(
      `http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/${created.requirement.id}/retry`,
      { method: 'POST' },
    );
    expect(retryRes.status).toBe(200);
    const retried = (await retryRes.json()) as CreateRequirementResponse;
    expect(retried.requirement.status).toBe('queued_for_analysis');

    // 404 /retry on unknown requirement.
    expect(
      (
        await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/nope/retry`, {
          method: 'POST',
        })
      ).status,
    ).toBe(404);
  });
});
