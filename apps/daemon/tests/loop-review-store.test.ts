import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { closeDatabase, openDatabase } from '../src/db.js';
import { insertWorkspace, insertRequirement, insertAnalysisRun, insertDesignPlan, transitionRequirement, insertApprovalRecord, listApprovalRecords } from '../src/loop/persistence.js';

describe('loop approval store', () => {
  let tempDir: string; let db: ReturnType<typeof openDatabase>; let reqId: string; let planId: string;
  beforeEach(() => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-rev-store-')); db = openDatabase(tempDir, { dataDir: tempDir });
    const wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
    reqId = insertRequirement(db, { id: 'r1', workspaceId: wsId, content: 'x', source: 'manual', priority: 'normal', triggerMode: 'manual' }).id;
    insertAnalysisRun(db, { id: 'ar1', workspaceId: wsId, requirementId: reqId, agentId: 'claude', status: 'succeeded', rawText: '{}' });
    planId = insertDesignPlan(db, { id: 'dp1', requirementId: reqId, version: 1, scopeJson: '{}', dependenciesJson: '[]', risksJson: '[]', acceptanceJson: '{}', sourceRunId: 'ar1' }).id;
  });
  afterEach(() => { closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

  it('inserts immutable approval records + lists them', () => {
    const a = insertApprovalRecord(db, { id: 'a1', designPlanId: planId, decision: 'approve', decider: 'local', opinion: 'lgtm', reviewedVersion: 1 });
    expect(a.decision).toBe('approve'); expect(a.decider).toBe('local'); expect(a.deciderUserId).toBeNull();
    expect(listApprovalRecords(db, planId).map((x) => x.id)).toEqual(['a1']);
  });
  it('state machine allows design_ready -> approved_for_execution', () => {
    transitionRequirement(db, reqId, 'queued_for_analysis', { from: 'draft' });
    transitionRequirement(db, reqId, 'analyzing', { from: 'queued_for_analysis' });
    transitionRequirement(db, reqId, 'design_ready', { from: 'analyzing' });
    expect(transitionRequirement(db, reqId, 'approved_for_execution', { from: 'design_ready' }).status).toBe('approved_for_execution');
  });
});
