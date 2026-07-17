import type Database from 'better-sqlite3';
import type { Express } from 'express';
import type {
  InstallWorkspaceCapabilityRequest,
  InstallWorkspaceCapabilityResponse,
  ListWorkspaceCapabilityBindingsResponse,
  WorkspaceCapabilityType,
} from '@open-design/contracts';
import {
  countInstallations,
  countPendingReviews,
  countRepos,
  ensureMainWorkspace,
  getWorkspace,
  insertWorkspace,
  listWorkspaceCapabilityBindings,
  listUnifiedWorkspaceResources,
  listWorkspaces,
  summarizeBacklog,
  upsertWorkspaceCapabilityBinding,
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

  app.get('/api/workspaces/default', (_req, res) => {
    res.json({ workspace: ensureMainWorkspace(deps.db) });
  });

  app.get('/api/workspaces/:workspaceId/capabilities', (req, res) => {
    const ws = getWorkspace(deps.db, req.params.workspaceId);
    if (!ws) {
      res.status(404).json({ error: 'workspace not found' });
      return;
    }
    const rawType = req.query.type;
    const type: WorkspaceCapabilityType | undefined =
      rawType === 'design-system' || rawType === 'skill' || rawType === 'plugin'
        ? rawType
        : undefined;
    const body: ListWorkspaceCapabilityBindingsResponse = {
      bindings: listWorkspaceCapabilityBindings(deps.db, ws.id, type),
    };
    res.json(body);
  });

  app.post('/api/workspaces/:workspaceId/capabilities/install', (req, res) => {
    const ws = getWorkspace(deps.db, req.params.workspaceId);
    if (!ws) {
      res.status(404).json({ error: 'workspace not found' });
      return;
    }
    const body = req.body as Partial<InstallWorkspaceCapabilityRequest>;
    if (
      body.capabilityType !== 'design-system' &&
      body.capabilityType !== 'skill' &&
      body.capabilityType !== 'plugin'
    ) {
      res.status(400).json({ error: 'capabilityType required' });
      return;
    }
    if (typeof body.capabilityId !== 'string' || !body.capabilityId.trim()) {
      res.status(400).json({ error: 'capabilityId required' });
      return;
    }
    const response: InstallWorkspaceCapabilityResponse = {
      binding: upsertWorkspaceCapabilityBinding(deps.db, {
        workspaceId: ws.id,
        capabilityType: body.capabilityType,
        capabilityId: body.capabilityId.trim(),
        versionId: body.versionId ?? null,
      }),
    };
    res.status(201).json(response);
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
    const resources = listUnifiedWorkspaceResources(deps.db, ws.id);
    const resourceCounts = resources.reduce<Record<string, number>>((acc, resource) => {
      acc[resource.purpose] = (acc[resource.purpose] ?? 0) + 1;
      return acc;
    }, {});
    res.json({
      workspace: ws,
      backlog: summarizeBacklog(deps.db, ws.id),
      pendingReviews: countPendingReviews(deps.db, ws.id),
      installations: countInstallations(deps.db, ws.id),
      repos: countRepos(deps.db, ws.id),
      resources,
      resourceCounts,
    });
  });
}
