import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, openDatabase } from '../src/db.js';
import { runAnalysis, parseDesignPlanJson } from '../src/loop/analysis-orchestrator.js';
import { insertWorkspace, insertRequirement, type RequirementRow } from '../src/loop/persistence.js';

function fetchAnalysisRun(db: ReturnType<typeof openDatabase>, id: string) {
  return db
    .prepare(
      'SELECT agent_id AS agentId, status, raw_text AS rawText, error_message AS errorMessage FROM analysis_runs WHERE id = ?',
    )
    .get(id) as { agentId: string | null; status: string; rawText: string | null; errorMessage: string | null } | undefined;
}

describe('loop analysis orchestrator', () => {
  let tempDir: string;
  let db: ReturnType<typeof openDatabase>;
  let wsId: string;
  let req: RequirementRow;

  beforeEach(() => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-orch-'));
    db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
    req = insertRequirement(db, {
      id: 'r1',
      workspaceId: wsId,
      content: 'add a login page',
      source: 'manual',
      priority: 'normal',
      triggerMode: 'manual',
    });
  });
  afterEach(() => {
    closeDatabase();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('parses a clean Design Plan JSON', () => {
    const plan = parseDesignPlanJson(
      JSON.stringify({ scope: { goal: 'login' }, dependencies: [], risks: [], acceptance: { criteria: [] } }),
    );
    expect(plan.scope).toEqual({ goal: 'login' });
  });

  it('parses a fenced / noisy JSON (tolerant)', () => {
    const plan = parseDesignPlanJson(
      'sure, here is the plan:\n```json\n{"scope":{},"dependencies":[],"risks":[],"acceptance":{}}\n```',
    );
    expect(plan).toBeTruthy();
  });

  it('throws on unparseable output', () => {
    expect(() => parseDesignPlanJson('no json here at all')).toThrow();
  });

  it('runAnalysis uses the injected agentRunner, persists an analysis_run, returns plan', async () => {
    const fake = async () =>
      JSON.stringify({
        scope: { goal: 'login' },
        dependencies: ['auth'],
        risks: [{ r: 'x' }],
        acceptance: { criteria: ['c1'] },
      });
    const result = await runAnalysis({
      db,
      dataDir: tempDir,
      workspaceId: wsId,
      requirement: req,
      agentRunner: fake,
      agentId: 'claude',
    });
    expect(result.planJson.scope).toEqual({ goal: 'login' });
    expect(result.analysisRunId).toMatch(/.+/);
    expect(result.rawText).toContain('login');
    // persisted as succeeded
    const row = fetchAnalysisRun(db, result.analysisRunId);
    expect(row?.status).toBe('succeeded');
    expect(row?.agentId).toBe('claude');
  });

  it('runAnalysis surfaces agent failure (runner throws → runAnalysis throws + analysis_run recorded failed)', async () => {
    const boom = async () => {
      throw new Error('agent exploded');
    };
    await expect(
      runAnalysis({
        db,
        dataDir: tempDir,
        workspaceId: wsId,
        requirement: req,
        agentRunner: boom,
        agentId: 'claude',
      }),
    ).rejects.toThrow('agent exploded');
    // the failed analysis_run row should be recorded
    const rows = db
      .prepare('SELECT status, error_message AS errorMessage FROM analysis_runs WHERE requirement_id = ?')
      .all(req.id) as Array<{ status: string; errorMessage: string | null }>;
    expect(rows.length).toBe(1);
    expect(rows[0]?.status).toBe('failed');
    expect(rows[0]?.errorMessage).toContain('agent exploded');
  });
});
