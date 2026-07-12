import type Database from 'better-sqlite3';
import type { Express } from 'express';
import { randomUUID } from 'node:crypto';
import { appendAuditEvent } from './audit.js';
import { requireWorkspace } from './runtime.js';
import { runAnalysis } from './analysis-orchestrator.js';
import {
  getDesignPlan,
  getRequirement,
  getRequirementForWorkspace,
  insertDesignPlan,
  insertRequirement,
  listDesignPlans,
  listRequirements,
  nextDesignPlanVersion,
  supersedePriorDesignPlans,
  transitionRequirement,
  updateRequirementContent,
  type BacklogStatus,
  type RequirementRow,
  type DesignPlanRow,
} from './persistence.js';

type SqliteDb = Database.Database;

/**
 * Statuses a client may transition to via PATCH /backlog/:req. These are the
 * manually-initiated transitions (queue a draft, send back to draft, close).
 * Every system-driven transition (analyzing, design_ready, failed, blocked,
 * approved_for_execution, executing, delivered) MUST be reached through its
 * privileged route (/analyze, /retry, the Review Gate, …) — never via PATCH.
 *
 * This allowlist exists because `design_ready`'s ALLOWED_TRANSITIONS row now
 * includes `approved_for_execution` (the Review Gate needs it). Without this
 * guard, `PATCH {"status":"approved_for_execution"}` on a design_ready
 * requirement would reach Phase 1's terminal state with no approval record,
 * no review, and no review_decided audit — bypassing the Review Gate.
 */
const CLIENT_SETTABLE_STATUSES = new Set<BacklogStatus>([
  'queued_for_analysis',
  'draft',
  'closed',
]);

export type AgentRunner = (o: {
  agentId: string;
  systemPrompt: string;
  userPrompt: string;
  cwd?: string;
  model?: string;
}) => Promise<string>;

export interface BacklogRouteDeps {
  db: SqliteDb;
  dataDir: string;
  /** Forwarded to /analyze + auto-trigger; unused by CRUD + /pause. */
  agentRunner?: AgentRunner;
  /**
   * Pinned agent id for /analyze + auto-trigger. When omitted, runAnalysis
   * falls back to resolveAgentId (app config → detected CLI). Tests pin this
   * so /analyze never depends on real agent detection.
   */
  agentId?: string;
}

/**
 * Drive a requirement through the analysis → design-plan transition sequence:
 * queued_for_analysis → analyzing → design_ready (or → failed on error). On
 * success, persists a new Design Plan row (next version), supersedes prior
 * plans, audits analysis_started/analysis_succeeded, and returns the refreshed
 * requirement + the new design plan. On error, audits analysis_failed with the
 * message, transitions to failed, and rethrows so the caller can map to its
 * own response shape. Extracted so /analyze (await) and the POST /backlog
 * auto-trigger (fire-and-forget) share one transition→run→persist body.
 *
 * Pre-condition: the row MUST already be queued_for_analysis when called. The
 * /analyze route brings queueable statuses (draft/failed/blocked/design_ready)
 * to queued_for_analysis before calling this; the auto-trigger POST /backlog
 * already queues before firing.
 */
async function analyzeRequirement(
  deps: BacklogRouteDeps,
  r: RequirementRow,
): Promise<{ requirement: RequirementRow; designPlan: DesignPlanRow }> {
  transitionRequirement(deps.db, r.id, 'analyzing', { from: 'queued_for_analysis' });
  appendAuditEvent(deps.db, {
    workspaceId: r.workspaceId,
    actor: 'system',
    objectType: 'backlog',
    objectId: r.id,
    eventType: 'analysis_started',
  });
  try {
    const { analysisRunId, planJson } = await runAnalysis({
      db: deps.db,
      dataDir: deps.dataDir,
      workspaceId: r.workspaceId,
      requirement: { id: r.id, workspaceId: r.workspaceId, content: r.content },
      ...(deps.agentRunner ? { agentRunner: deps.agentRunner } : {}),
      ...(deps.agentId ? { agentId: deps.agentId } : {}),
    });
    const planId = randomUUID();
    const version = nextDesignPlanVersion(deps.db, r.id);
    const dp = insertDesignPlan(deps.db, {
      id: planId,
      requirementId: r.id,
      version,
      scopeJson: JSON.stringify(planJson.scope),
      dependenciesJson: JSON.stringify(planJson.dependencies),
      risksJson: JSON.stringify(planJson.risks),
      acceptanceJson: JSON.stringify(planJson.acceptance),
      sourceRunId: analysisRunId,
    });
    supersedePriorDesignPlans(deps.db, r.id, planId);
    transitionRequirement(deps.db, r.id, 'design_ready', { from: 'analyzing' });
    appendAuditEvent(deps.db, {
      workspaceId: r.workspaceId,
      actor: 'system',
      objectType: 'backlog',
      objectId: r.id,
      eventType: 'analysis_succeeded',
      afterState: dp,
    });
    const refreshed = getRequirement(deps.db, r.id);
    if (!refreshed) throw new Error('requirement disappeared mid-analysis');
    return { requirement: refreshed, designPlan: dp };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    try {
      transitionRequirement(deps.db, r.id, 'failed', { from: 'analyzing' });
    } catch {
      /* already terminal (e.g. concurrent retry); leave as-is */
    }
    appendAuditEvent(deps.db, {
      workspaceId: r.workspaceId,
      actor: 'system',
      objectType: 'backlog',
      objectId: r.id,
      eventType: 'analysis_failed',
      afterState: msg,
    });
    throw err;
  }
}

/**
 * Backlog requirement CRUD + /pause + status transitions, plus /analyze,
 * /retry, and design-plan GET wired into the analysis orchestrator.
 */
export function registerBacklogRoutes(app: Express, deps: BacklogRouteDeps): void {
  app.get('/api/workspaces/:workspaceId/backlog', (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    res.json({ requirements: listRequirements(deps.db, req.params.workspaceId) });
  });

  app.post('/api/workspaces/:workspaceId/backlog', (req, res) => {
    const ws = requireWorkspace(deps.db, req.params.workspaceId, res);
    if (!ws) return;
    const content =
      typeof req.body?.content === 'string' && req.body.content.trim()
        ? req.body.content.trim()
        : null;
    if (!content) {
      res.status(400).json({ error: 'content required' });
      return;
    }
    const triggerMode = req.body?.triggerMode === 'auto' ? 'auto' : 'manual';
    const source = typeof req.body?.source === 'string' ? req.body.source : null;
    const priority = typeof req.body?.priority === 'string' ? req.body.priority : null;
    const idempotencyKey =
      typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : null;
    const id = randomUUID();
    insertRequirement(deps.db, {
      id,
      workspaceId: ws.id,
      content,
      source,
      priority,
      triggerMode,
      idempotencyKey,
    });
    // auto-trigger: promote draft → queued_for_analysis so Task 4's analysis
    // loop picks it up. manual stays draft until the user queues it.
    if (triggerMode === 'auto') {
      try {
        transitionRequirement(deps.db, id, 'queued_for_analysis', { from: 'draft' });
      } catch {
        /* race or already-transitioned; leave at current status */
      }
    }
    // re-fetch AFTER any auto-trigger transition so the audit afterState (and
    // the 201 body) reflect the real current status, not the pre-transition
    // draft row returned by insertRequirement.
    const current = getRequirementForWorkspace(deps.db, ws.id, id);
    appendAuditEvent(deps.db, {
      workspaceId: ws.id,
      actor: 'local',
      objectType: 'backlog',
      objectId: id,
      eventType: 'backlog_created',
      afterState: current,
    });
    res.status(201).json({ requirement: current });
    // auto-trigger: fire-and-forget the analysis sequence so creation returns
    // immediately. The helper owns transition→run→persist + audit; any failure
    // is recorded via the analysis_failed audit path it emits on the way out.
    if (triggerMode === 'auto' && current) {
      void analyzeRequirement(deps, current).catch(() => {
        /* logged via audit analysis_failed inside the helper */
      });
    }
  });

  app.get('/api/workspaces/:workspaceId/backlog/:reqId', (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    const r = getRequirementForWorkspace(deps.db, req.params.workspaceId, req.params.reqId);
    if (!r) {
      res.status(404).json({ error: 'requirement not found' });
      return;
    }
    res.json({ requirement: r });
  });

  app.patch('/api/workspaces/:workspaceId/backlog/:reqId', (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    const r = getRequirementForWorkspace(deps.db, req.params.workspaceId, req.params.reqId);
    if (!r) {
      res.status(404).json({ error: 'requirement not found' });
      return;
    }
    // attempt the status transition FIRST so a request with valid content +
    // invalid status returns 400 without leaving content edits half-applied.
    if (typeof req.body?.status === 'string') {
      const requested = req.body.status as BacklogStatus;
      // Gate: only manually-initiated transitions are reachable via PATCH.
      // System-driven states (analyzing/design_ready/approved_for_execution/
      // executing/delivered/…) have their own privileged routes. Rejecting
      // here — before transitionRequirement — means a PATCH can NEVER reach
      // approved_for_execution, which is reserved for the Review Gate route.
      if (!CLIENT_SETTABLE_STATUSES.has(requested)) {
        res
          .status(400)
          .json({ error: 'status not settable via PATCH; use /analyze, /review, etc.' });
        return;
      }
      try {
        const updated = transitionRequirement(deps.db, r.id, requested);
        appendAuditEvent(deps.db, {
          workspaceId: r.workspaceId,
          actor: 'local',
          objectType: 'backlog',
          objectId: r.id,
          eventType: 'backlog_transitioned',
          beforeState: r.status,
          // audit the real post-transition status, not the client-supplied string
          afterState: updated.status,
        });
      } catch (e) {
        res.status(400).json({ error: (e as Error).message });
        return;
      }
    }
    const patch: { content?: string; priority?: string; triggerMode?: 'auto' | 'manual' } = {};
    if (typeof req.body?.content === 'string' && req.body.content.trim()) {
      patch.content = req.body.content.trim();
    }
    if (typeof req.body?.priority === 'string') patch.priority = req.body.priority;
    if (req.body?.triggerMode === 'auto' || req.body?.triggerMode === 'manual') {
      patch.triggerMode = req.body.triggerMode;
    }
    if (Object.keys(patch).length) updateRequirementContent(deps.db, r.id, patch);
    res.json({ requirement: getRequirementForWorkspace(deps.db, r.workspaceId, r.id) });
  });

  app.post('/api/workspaces/:workspaceId/backlog/:reqId/pause', (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    const r = getRequirementForWorkspace(deps.db, req.params.workspaceId, req.params.reqId);
    if (!r) {
      res.status(404).json({ error: 'requirement not found' });
      return;
    }
    try {
      const before = r.status;
      const updated = transitionRequirement(deps.db, r.id, 'draft');
      appendAuditEvent(deps.db, {
        workspaceId: r.workspaceId,
        actor: 'local',
        objectType: 'backlog',
        objectId: r.id,
        eventType: 'backlog_transitioned',
        beforeState: before,
        afterState: 'draft',
      });
      res.json({ requirement: updated });
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  app.post('/api/workspaces/:workspaceId/backlog/:reqId/analyze', async (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    const r = getRequirementForWorkspace(deps.db, req.params.workspaceId, req.params.reqId);
    if (!r) {
      res.status(404).json({ error: 'requirement not found' });
      return;
    }
    // Bring any queueable non-terminal status to queued_for_analysis first so a
    // re-run from design_ready/failed/blocked/draft works in one POST. The
    // ALLOWED_TRANSITIONS map permits each of these → queued_for_analysis.
    const queueable: BacklogStatus[] = ['draft', 'failed', 'blocked', 'design_ready'];
    if (queueable.includes(r.status)) {
      try {
        transitionRequirement(deps.db, r.id, 'queued_for_analysis');
      } catch {
        /* concurrent transition; the analyzing step below will surface a real error */
      }
    }
    try {
      const out = await analyzeRequirement(deps, getRequirement(deps.db, r.id)!);
      res.json(out);
    } catch (err) {
      // helper already transitioned to failed + audited analysis_failed
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/workspaces/:workspaceId/backlog/:reqId/retry', (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    const r = getRequirementForWorkspace(deps.db, req.params.workspaceId, req.params.reqId);
    if (!r) {
      res.status(404).json({ error: 'requirement not found' });
      return;
    }
    // Re-queue: failed/blocked/design_ready → queued_for_analysis. The client
    // then POSTs /analyze to actually run. (ALLOWED_TRANSITIONS permits each.)
    try {
      transitionRequirement(deps.db, r.id, 'queued_for_analysis');
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
      return;
    }
    appendAuditEvent(deps.db, {
      workspaceId: r.workspaceId,
      actor: 'local',
      objectType: 'backlog',
      objectId: r.id,
      eventType: 'backlog_transitioned',
      beforeState: r.status,
      afterState: 'queued_for_analysis',
    });
    res.json({ requirement: getRequirement(deps.db, r.id)! });
  });

  app.get('/api/workspaces/:workspaceId/backlog/:reqId/design-plans', (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    // requirement-scoped: 404 if the requirement itself is unknown so a stale
    // client doesn't read plans belonging to a different requirement id.
    const r = getRequirementForWorkspace(deps.db, req.params.workspaceId, req.params.reqId);
    if (!r) {
      res.status(404).json({ error: 'requirement not found' });
      return;
    }
    res.json({ designPlans: listDesignPlans(deps.db, r.id) });
  });

  app.get('/api/workspaces/:workspaceId/design-plans/:planId', (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    const dp = getDesignPlan(deps.db, req.params.planId);
    if (!dp) {
      res.status(404).json({ error: 'design plan not found' });
      return;
    }
    res.json({ designPlan: dp });
  });
}
