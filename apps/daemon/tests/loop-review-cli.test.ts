import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';

import { closeDatabase, openDatabase } from '../src/db.js';
import { registerReviewRoutes } from '../src/loop/review-routes.js';
import { runReviewCli } from '../src/cli.js';
import {
  insertWorkspace,
  insertRequirement,
  insertAnalysisRun,
  insertDesignPlan,
  transitionRequirement,
} from '../src/loop/persistence.js';
import type {
  ListApprovalsResponse,
  ReviewDesignPlanResponse,
} from '@open-design/contracts';

describe('loop review cli', () => {
  let tempDir: string;
  let db: Database.Database;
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

  /** Build workspace → requirement → analysis_run → design_plan via the store,
   *  transitioning the requirement draft→queued_for_analysis→analyzing→design_ready
   *  so the plan is reviewable. Returns fresh ids each call. */
  function buildReviewablePlan(workspaceId = wsId): { reqId: string; planId: string } {
    const suffix = Math.random().toString(36).slice(2, 8);
    const req = insertRequirement(db, {
      id: `r-${suffix}`,
      workspaceId,
      content: 'review me',
      source: 'manual',
      priority: 'normal',
      triggerMode: 'manual',
    });
    insertAnalysisRun(db, {
      id: `ar-${suffix}`,
      workspaceId,
      requirementId: req.id,
      agentId: 'claude',
      status: 'succeeded',
      rawText: '{}',
    });
    const plan = insertDesignPlan(db, {
      id: `dp-${suffix}`,
      requirementId: req.id,
      version: 1,
      scopeJson: '{}',
      dependenciesJson: '[]',
      risksJson: '[]',
      acceptanceJson: '{}',
      sourceRunId: null,
    });
    transitionRequirement(db, req.id, 'queued_for_analysis', { from: 'draft' });
    transitionRequirement(db, req.id, 'analyzing', { from: 'queued_for_analysis' });
    transitionRequirement(db, req.id, 'design_ready', { from: 'analyzing' });
    return { reqId: req.id, planId: plan.id };
  }

  beforeEach(async () => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-review-cli-'));
    db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
    const app = express();
    app.use(express.json());
    registerReviewRoutes(app, { db });
    const r = await listen(app);
    server = r.server;
    port = r.port;
  });
  afterEach(() => {
    server?.close();
    closeDatabase();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('od review submit --decision approve --json reviews the plan', async () => {
    const url = `http://127.0.0.1:${port}`;
    const { reqId, planId } = buildReviewablePlan();
    const out = await runReviewCli(
      [
        'submit',
        '--workspace',
        wsId,
        '--plan',
        planId,
        '--decision',
        'approve',
        '--opinion',
        'lgtm',
        '--json',
      ],
      { daemonUrl: url },
    );
    if (!('approval' in out)) throw new Error('expected submit response');
    const body = out as ReviewDesignPlanResponse;
    expect(body.requirement.id).toBe(reqId);
    expect(body.requirement.status).toBe('approved_for_execution');
    expect(body.designPlan.id).toBe(planId);
    expect(body.designPlan.planStatus).toBe('approved');
    expect(body.approval.designPlanId).toBe(planId);
    expect(body.approval.decision).toBe('approve');
    expect(body.approval.opinion).toBe('lgtm');
  });

  it('od review submit works without --opinion (opinion optional)', async () => {
    const url = `http://127.0.0.1:${port}`;
    const { planId } = buildReviewablePlan();
    const out = (await runReviewCli(
      ['submit', '--workspace', wsId, '--plan', planId, '--decision', 'reject', '--json'],
      { daemonUrl: url },
    )) as ReviewDesignPlanResponse;
    expect(out.approval.decision).toBe('reject');
    expect(out.approval.opinion).toBeNull();
    expect(out.requirement.status).toBe('closed');
  });

  it('od review approvals --json lists approval records for the plan', async () => {
    const url = `http://127.0.0.1:${port}`;
    const { planId } = buildReviewablePlan();
    // Create one approval record via submit first.
    await runReviewCli(
      ['submit', '--workspace', wsId, '--plan', planId, '--decision', 'approve', '--json'],
      { daemonUrl: url },
    );

    const list = await runReviewCli(
      ['approvals', '--workspace', wsId, '--plan', planId, '--json'],
      { daemonUrl: url },
    );
    if (!('approvals' in list)) throw new Error('expected approvals response');
    const body = list as ListApprovalsResponse;
    expect(body.approvals).toHaveLength(1);
    expect(body.approvals[0]?.designPlanId).toBe(planId);
    expect(body.approvals[0]?.decision).toBe('approve');
  });

  it('surfaces a daemon error (res.ok guard) on bad decision', async () => {
    const url = `http://127.0.0.1:${port}`;
    const { planId } = buildReviewablePlan();
    await expect(
      runReviewCli(
        ['submit', '--workspace', wsId, '--plan', planId, '--decision', 'maybe', '--json'],
        { daemonUrl: url },
      ),
    ).rejects.toThrow(/decision/);
  });

  it('surfaces a daemon error (res.ok guard) on unknown plan', async () => {
    const url = `http://127.0.0.1:${port}`;
    await expect(
      runReviewCli(
        ['submit', '--workspace', wsId, '--plan', 'nope', '--decision', 'approve', '--json'],
        { daemonUrl: url },
      ),
    ).rejects.toThrow();
  });

  it('od review submit requires --workspace + --plan + --decision', async () => {
    const url = `http://127.0.0.1:${port}`;
    await expect(
      runReviewCli(['submit', '--plan', 'p', '--decision', 'approve', '--json'], {
        daemonUrl: url,
      }),
    ).rejects.toThrow(/workspace/);
    await expect(
      runReviewCli(['submit', '--workspace', wsId, '--decision', 'approve', '--json'], {
        daemonUrl: url,
      }),
    ).rejects.toThrow(/plan/);
    await expect(
      runReviewCli(['submit', '--workspace', wsId, '--plan', 'p', '--json'], {
        daemonUrl: url,
      }),
    ).rejects.toThrow(/decision/);
  });
});
