import type Database from 'better-sqlite3';
import type { Express } from 'express';
import {
  getWorkspace,
  insertWorkspace,
  listWorkspaces,
} from './persistence.js';
import { appendAuditEvent } from './audit.js';

type SqliteDb = Database.Database;

export interface WorkspaceRouteDeps {
  db: SqliteDb;
}

export function registerWorkspaceRoutes(app: Express, deps: WorkspaceRouteDeps): void {
  app.get('/api/workspaces', (_req, res) => {
    res.json({ workspaces: listWorkspaces(deps.db) });
  });

  app.post('/api/workspaces', (req, res) => {
    const name =
      typeof req.body?.name === 'string' && req.body.name.trim()
        ? req.body.name.trim()
        : null;
    if (!name) {
      res.status(400).json({ error: 'name required' });
      return;
    }
    const storagePath =
      typeof req.body?.storagePath === 'string' && req.body.storagePath.trim()
        ? req.body.storagePath.trim()
        : `workspaces`;
    const ws = insertWorkspace(deps.db, { name, storagePath });
    appendAuditEvent(deps.db, {
      workspaceId: ws.id,
      actor: 'local',
      objectType: 'workspace',
      objectId: ws.id,
      eventType: 'workspace_created',
      afterState: ws,
    });
    res.status(201).json({ workspace: ws });
  });

  app.get('/api/workspaces/:workspaceId', (req, res) => {
    const ws = getWorkspace(deps.db, req.params.workspaceId);
    if (!ws) {
      res.status(404).json({ error: 'workspace not found' });
      return;
    }
    res.json({ workspace: ws });
  });

  app.get('/api/workspaces/:workspaceId/overview', (req, res) => {
    const ws = getWorkspace(deps.db, req.params.workspaceId);
    if (!ws) {
      res.status(404).json({ error: 'workspace not found' });
      return;
    }
    // Slice 1.1: aggregates are zero until later slices populate them.
    res.json({
      workspace: ws,
      backlog: { total: 0, byStatus: {} },
      pendingReviews: 0,
      installations: 0,
      repos: 0,
    });
  });
}
