import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { closeDatabase, openDatabase } from '../src/db.js';
import { insertWorkspace } from '../src/loop/persistence.js';
import {
  insertRequirement, listRequirements, getRequirementForWorkspace, updateRequirementStatus,
  transitionRequirement, insertDesignPlan, listDesignPlans, nextDesignPlanVersion, supersedePriorDesignPlans,
  setDesignPlanStatus, insertAnalysisRun, setAnalysisRunStatus,
} from '../src/loop/persistence.js';

describe('loop backlog store + state machine', () => {
  let tempDir: string; let db: ReturnType<typeof openDatabase>; let wsId: string;
  beforeEach(() => { tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-bl-store-')); db = openDatabase(tempDir, { dataDir: tempDir }); wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id; });
  afterEach(() => { closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

  it('creates + lists requirements, defaults to draft', () => {
    const r = insertRequirement(db, { id: 'r1', workspaceId: wsId, content: 'do X', source: 'manual', priority: 'normal', triggerMode: 'auto' });
    expect(r.status).toBe('draft');
    expect(listRequirements(db, wsId).map((x) => x.id)).toEqual(['r1']);
    expect(getRequirementForWorkspace(db, wsId, 'r1')?.id).toBe('r1');
    expect(getRequirementForWorkspace(db, 'other', 'r1')).toBeNull();
  });

  it('state machine: draft→queued_for_analysis→analyzing→design_ready; rejects bad transitions', () => {
    insertRequirement(db, { id: 'r1', workspaceId: wsId, content: 'x', source: 'manual', priority: 'normal', triggerMode: 'auto' });
    expect(transitionRequirement(db, 'r1', 'queued_for_analysis', { from: 'draft' }).status).toBe('queued_for_analysis');
    expect(transitionRequirement(db, 'r1', 'analyzing', { from: 'queued_for_analysis' }).status).toBe('analyzing');
    expect(transitionRequirement(db, 'r1', 'design_ready', { from: 'analyzing' }).status).toBe('design_ready');
    // bad: design_ready -> analyzing (not allowed without re-queue)
    expect(() => transitionRequirement(db, 'r1', 'analyzing', { from: 'design_ready' })).toThrow();
  });

  it('design plans version per requirement + supersede', () => {
    insertRequirement(db, { id: 'r1', workspaceId: wsId, content: 'x', source: 'manual', priority: 'normal', triggerMode: 'auto' });
    insertAnalysisRun(db, { id: 'ar1', workspaceId: wsId, requirementId: 'r1', agentId: 'claude', status: 'succeeded', rawText: '{}' });
    expect(nextDesignPlanVersion(db, 'r1')).toBe(1);
    const v1 = insertDesignPlan(db, { id: 'dp1', requirementId: 'r1', version: 1, scopeJson: '{}', dependenciesJson: '[]', risksJson: '[]', acceptanceJson: '{}', sourceRunId: 'ar1' });
    expect(nextDesignPlanVersion(db, 'r1')).toBe(2);
    const v2 = insertDesignPlan(db, { id: 'dp2', requirementId: 'r1', version: 2, scopeJson: '{}', dependenciesJson: '[]', risksJson: '[]', acceptanceJson: '{}', sourceRunId: 'ar1' });
    supersedePriorDesignPlans(db, 'r1', 'dp2');
    expect(listDesignPlans(db, 'r1').find((d) => d.id === 'dp1')?.planStatus).toBe('superseded');
    expect(listDesignPlans(db, 'r1').find((d) => d.id === 'dp2')?.planStatus).toBe('draft');
  });
});
