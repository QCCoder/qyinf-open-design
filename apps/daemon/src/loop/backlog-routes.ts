import type Database from 'better-sqlite3';
import type { Express } from 'express';
import { randomUUID } from 'node:crypto';
import { appendAuditEvent } from './audit.js';
import { requireWorkspace } from './runtime.js';
import {
  getRequirementForWorkspace,
  insertRequirement,
  listRequirements,
  transitionRequirement,
  updateRequirementContent,
  type BacklogStatus,
} from './persistence.js';

type SqliteDb = Database.Database;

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
  /** Forwarded to Task 4's /analyze route; unused by CRUD + /pause. */
  agentRunner?: AgentRunner;
}

/**
 * Backlog requirement CRUD + /pause + status transitions. /analyze, /retry,
 * and design-plan GET are wired in Task 4 (after the analysis orchestrator
 * exists); they are intentionally not registered here.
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
    const r = insertRequirement(deps.db, {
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
    appendAuditEvent(deps.db, {
      workspaceId: ws.id,
      actor: 'local',
      objectType: 'backlog',
      objectId: id,
      eventType: 'backlog_created',
      afterState: r,
    });
    res.status(201).json({ requirement: getRequirementForWorkspace(deps.db, ws.id, id) });
    // auto-trigger analysis fire-and-forget is wired in Task 4 (after /analyze exists).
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
    const patch: { content?: string; priority?: string; triggerMode?: 'auto' | 'manual' } = {};
    if (typeof req.body?.content === 'string' && req.body.content.trim()) {
      patch.content = req.body.content.trim();
    }
    if (typeof req.body?.priority === 'string') patch.priority = req.body.priority;
    if (req.body?.triggerMode === 'auto' || req.body?.triggerMode === 'manual') {
      patch.triggerMode = req.body.triggerMode;
    }
    if (Object.keys(patch).length) updateRequirementContent(deps.db, r.id, patch);
    if (typeof req.body?.status === 'string') {
      try {
        transitionRequirement(deps.db, r.id, req.body.status as BacklogStatus);
        appendAuditEvent(deps.db, {
          workspaceId: r.workspaceId,
          actor: 'local',
          objectType: 'backlog',
          objectId: r.id,
          eventType: 'backlog_transitioned',
          beforeState: r.status,
          afterState: req.body.status,
        });
      } catch (e) {
        res.status(400).json({ error: (e as Error).message });
        return;
      }
    }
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

  // /analyze, /retry, design-plan GET added in Task 4.
}
