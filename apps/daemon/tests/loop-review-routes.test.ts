import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { closeDatabase, openDatabase } from '../src/db.js';
import { registerReviewRoutes } from '../src/loop/review-routes.js';
import { registerBacklogRoutes, type AgentRunner } from '../src/loop/backlog-routes.js';
import { listAuditEvents } from '../src/loop/audit.js';
import {
  insertWorkspace,
  insertRequirement,
  insertAnalysisRun,
  insertDesignPlan,
  transitionRequirement,
  setDesignPlanStatus,
  listApprovalRecords,
  getDesignPlan,
} from '../src/loop/persistence.js';
import type {
  ListApprovalsResponse,
  ReviewDesignPlanResponse,
} from '@open-design/contracts';

describe('loop review routes', () => {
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

  async function postReview(planId: string, body: unknown) {
    return fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/design-plans/${planId}/review`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  beforeEach(async () => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-review-routes-'));
    db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
    app = express();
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

  it('approve → approved_for_execution + plan approved + approval record + audit', async () => {
    const { reqId, planId } = buildReviewablePlan();
    const res = await postReview(planId, { decision: 'approve', opinion: 'lgtm' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as ReviewDesignPlanResponse;
    expect(body.requirement.id).toBe(reqId);
    expect(body.requirement.status).toBe('approved_for_execution');
    expect(body.designPlan.id).toBe(planId);
    expect(body.designPlan.planStatus).toBe('approved');
    expect(body.approval.designPlanId).toBe(planId);
    expect(body.approval.decision).toBe('approve');
    expect(body.approval.decider).toBe('local');
    expect(body.approval.deciderUserId).toBeNull();
    expect(body.approval.opinion).toBe('lgtm');
    expect(body.approval.reviewedVersion).toBe(1);

    // store-level: immutable approval record persisted
    expect(listApprovalRecords(db, planId)).toHaveLength(1);

    // audit: review_decided recorded with the new requirement status
    const audits = listAuditEvents(db, wsId, {
      objectType: 'design_plan',
      eventType: 'review_decided',
    });
    expect(audits).toHaveLength(1);
    const after = JSON.parse(String(audits[0]?.afterState)) as {
      decision: string;
      requirementStatus: string;
    };
    expect(after.decision).toBe('approve');
    expect(after.requirementStatus).toBe('approved_for_execution');
  });

  it('changes_requested → queued_for_analysis + plan changes_requested', async () => {
    const { reqId, planId } = buildReviewablePlan();
    const res = await postReview(planId, { decision: 'changes_requested', opinion: 'widen scope' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as ReviewDesignPlanResponse;
    expect(body.requirement.id).toBe(reqId);
    expect(body.requirement.status).toBe('queued_for_analysis');
    expect(body.designPlan.planStatus).toBe('changes_requested');
    expect(body.approval.decision).toBe('changes_requested');
    expect(body.approval.opinion).toBe('widen scope');
  });

  it('reject → closed + plan rejected (opinion optional)', async () => {
    const { planId } = buildReviewablePlan();
    const res = await postReview(planId, { decision: 'reject' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as ReviewDesignPlanResponse;
    expect(body.requirement.status).toBe('closed');
    expect(body.designPlan.planStatus).toBe('rejected');
    expect(body.approval.decision).toBe('reject');
    expect(body.approval.opinion).toBeNull();
  });

  it('400 on bad decision', async () => {
    const { planId } = buildReviewablePlan();
    const res = await postReview(planId, { decision: 'maybe' });
    expect(res.status).toBe(400);
  });

  it('409 when requirement not design_ready (still analyzing)', async () => {
    // build the chain but stop before design_ready — leaves requirement at analyzing
    const req = insertRequirement(db, {
      id: 'r-not-ready',
      workspaceId: wsId,
      content: 'x',
      source: 'manual',
      priority: 'normal',
      triggerMode: 'manual',
    });
    const plan = insertDesignPlan(db, {
      id: 'dp-not-ready',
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
    // now status is analyzing, plan is draft — not reviewable
    const res = await postReview(plan.id, { decision: 'approve' });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('requirement not design_ready');
  });

  it('409 when plan already reviewed (plan non-draft, requirement still design_ready)', async () => {
    // Force the exact branch: requirement stays design_ready (passes the first
    // reviewability check) while the plan is already non-draft. In real flow a
    // reviewed plan always comes with a transitioned requirement, so we set the
    // plan status directly via the store to isolate this 409 branch.
    const { planId } = buildReviewablePlan();
    setDesignPlanStatus(db, planId, 'approved');
    const res = await postReview(planId, { decision: 'approve' });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('plan already reviewed or superseded');
  });

  it('approvals GET lists the approval records', async () => {
    const { planId } = buildReviewablePlan();
    await postReview(planId, { decision: 'approve', opinion: 'first' });

    const res = await fetch(
      `http://127.0.0.1:${port}/api/workspaces/${wsId}/design-plans/${planId}/approvals`,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as ListApprovalsResponse;
    expect(body.approvals).toHaveLength(1);
    expect(body.approvals[0]?.decision).toBe('approve');
    expect(body.approvals[0]?.opinion).toBe('first');
  });

  it('404 unknown plan; 404 cross-workspace plan; 404 unknown workspace', async () => {
    // unknown plan id (review)
    expect((await postReview('nope', { decision: 'approve' })).status).toBe(404);
    // unknown plan id (approvals GET)
    expect(
      (
        await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/design-plans/nope/approvals`)
      ).status,
    ).toBe(404);

    // cross-workspace: build a plan in a different workspace, then try to review
    // it via wsId — must read as 404 so the route never leaks cross-workspace
    // existence.
    const ws2 = insertWorkspace(db, { name: 'W2', storagePath: 'w2' }).id;
    const { planId: otherWsPlan } = buildReviewablePlan(ws2);
    expect((await postReview(otherWsPlan, { decision: 'approve' })).status).toBe(404);
    expect(
      (
        await fetch(
          `http://127.0.0.1:${port}/api/workspaces/${wsId}/design-plans/${otherWsPlan}/approvals`,
        )
      ).status,
    ).toBe(404);

    // unknown workspace
    expect(
      (
        await fetch(
          `http://127.0.0.1:${port}/api/workspaces/nope/design-plans/${otherWsPlan}/approvals`,
        )
      ).status,
    ).toBe(404);
  });
});

describe('loop review gate (PATCH bypass regression)', () => {
  // Registers BOTH the backlog CRUD/PATCH routes AND the Review Gate routes so
  // we can prove the gate cannot be bypassed via PATCH status, while the
  // privileged review route still reaches approved_for_execution.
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

  /** Build workspace → requirement → analysis_run → design_plan via the store,
   *  transitioning the requirement draft→queued_for_analysis→analyzing→
   *  design_ready so the plan is reviewable. Returns fresh ids each call. */
  function buildReviewablePlan(workspaceId = wsId): { reqId: string; planId: string } {
    const suffix = Math.random().toString(36).slice(2, 8);
    const req = insertRequirement(db, {
      id: `r-${suffix}`,
      workspaceId,
      content: 'gate me',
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

  async function patchStatus(reqId: string, status: string) {
    return fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/${reqId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status }),
    });
  }

  beforeEach(async () => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-review-gate-'));
    db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
    app = express();
    app.use(express.json());
    // Unused runner — the gate tests never drive /analyze; a throwing runner
    // makes any accidental analysis attempt loud rather than silent.
    const boom: AgentRunner = async () => {
      throw new Error('analysis must not run in gate tests');
    };
    registerBacklogRoutes(app, { db, dataDir: tempDir, agentRunner: boom, agentId: 'claude' });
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

  it('PATCH status=approved_for_execution → 400; requirement stays design_ready; no approval record; plan stays draft', async () => {
    const { reqId, planId } = buildReviewablePlan();
    const res = await patchStatus(reqId, 'approved_for_execution');
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('status not settable via PATCH; use /analyze, /review, etc.');

    // requirement STILL design_ready (no state mutation).
    const getRes = await fetch(`http://127.0.0.1:${port}/api/workspaces/${wsId}/backlog/${reqId}`);
    const getBody = (await getRes.json()) as ReviewDesignPlanResponse;
    expect(getBody.requirement.status).toBe('design_ready');

    // NO approval record was created; the design plan is still draft.
    expect(listApprovalRecords(db, planId)).toHaveLength(0);
    const plan = getDesignPlan(db, planId);
    expect(plan?.planStatus).toBe('draft');
  });

  it('PATCH system-only transitions (analyzing, design_ready) → 400', async () => {
    const { reqId, planId } = buildReviewablePlan();
    for (const status of ['analyzing', 'design_ready'] as const) {
      const res = await patchStatus(reqId, status);
      expect(res.status).toBe(400);
    }
    // nothing mutated.
    expect(getDesignPlan(db, planId)?.planStatus).toBe('draft');
    expect(listApprovalRecords(db, planId)).toHaveLength(0);
  });

  it('Review Gate route still reaches approved_for_execution (privileged path intact)', async () => {
    const { planId } = buildReviewablePlan();
    const res = await fetch(
      `http://127.0.0.1:${port}/api/workspaces/${wsId}/design-plans/${planId}/review`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision: 'approve' }),
      },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as ReviewDesignPlanResponse;
    expect(body.requirement.status).toBe('approved_for_execution');
    expect(body.designPlan.planStatus).toBe('approved');
    expect(listApprovalRecords(db, planId)).toHaveLength(1);
  });
});
