import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { Express } from 'express';
import { deleteProject, insertConversation, insertProject } from './db.js';
import { ensureProject, isSafeId } from './projects.js';
import { requireWorkbenchAuth, resolveWorkbenchSessionUser } from './workbench-auth-routes.js';
import type { WorkbenchAuthStore } from './workbench-auth-store.js';
import type { WorkbenchWorkspaceStore } from './workbench-workspace-store.js';

type SqliteDb = Database.Database;

export interface RegisterWorkbenchWorkspaceRoutesDeps {
  db: SqliteDb;
  projectsDir: string;
  authStore: WorkbenchAuthStore;
  workspaceStore: WorkbenchWorkspaceStore;
}

function generateProjectId(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const prefix = base && isSafeId(base) ? `${base}-` : 'ws-';
  return `${prefix}${randomUUID().slice(0, 8)}`;
}

export function registerWorkbenchWorkspaceRoutes(
  app: Express,
  deps: RegisterWorkbenchWorkspaceRoutesDeps,
) {
  app.get('/api/workspaces', requireWorkbenchAuth(deps.authStore), (req, res) => {
    const user = resolveWorkbenchSessionUser(req, deps.authStore);
    if (!user) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    res.json(deps.workspaceStore.listWorkspaceHome(user.id));
  });

  app.post('/api/workspaces', requireWorkbenchAuth(deps.authStore), async (req, res) => {
    const user = resolveWorkbenchSessionUser(req, deps.authStore);
    if (!user) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? req.body as Record<string, unknown> : {};
    const title =
      typeof body.title === 'string' && body.title.trim().length > 0
        ? body.title.trim()
        : 'Untitled workspace';
    const summary = typeof body.summary === 'string' ? body.summary : '';

    let workspace;
    try {
      workspace = deps.workspaceStore.createWorkspace({
        title,
        summary,
        ownerUserId: user.id,
        teamId: null,
      });
    } catch (err) {
      res.status(500).json({ error: 'workspace_create_failed' });
      return;
    }

    res.json({ workspaceId: workspace.id });
  });

  app.get('/api/workspaces/:workspaceId', requireWorkbenchAuth(deps.authStore), (req, res) => {
    const user = resolveWorkbenchSessionUser(req, deps.authStore);
    if (!user) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    const workspaceId =
      typeof req.params.workspaceId === 'string' ? req.params.workspaceId : '';
    const detail = deps.workspaceStore.getWorkspaceDetail(workspaceId, user.id);
    if (!detail) {
      res.status(404).json({ error: 'workspace_not_found' });
      return;
    }
    res.json(detail);
  });

  app.post('/api/workspaces/:workspaceId/projects', requireWorkbenchAuth(deps.authStore), async (req, res) => {
    const user = resolveWorkbenchSessionUser(req, deps.authStore);
    if (!user) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    const workspaceId =
      typeof req.params.workspaceId === 'string' ? req.params.workspaceId : '';
    if (!deps.workspaceStore.isWorkspaceMember(workspaceId, user.id)) {
      res.status(404).json({ error: 'workspace_not_found' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? req.body as Record<string, unknown> : {};
    const title =
      typeof body.title === 'string' && body.title.trim().length > 0
        ? body.title.trim()
        : 'Untitled project';
    const summary = typeof body.summary === 'string' ? body.summary : '';

    const projectId = generateProjectId(title);
    const now = Date.now();
    const projectMetadata = { kind: 'prototype', source: 'workbench', workspaceId };
    try {
      insertProject(deps.db, {
        id: projectId,
        name: title,
        pendingPrompt: summary || null,
        metadata: projectMetadata,
        createdAt: now,
        updatedAt: now,
      });
      await ensureProject(deps.projectsDir, projectId, projectMetadata);
      insertConversation(deps.db, {
        id: randomUUID(),
        projectId,
        title: null,
        sessionMode: 'design',
        createdAt: now,
        updatedAt: now,
      });
      deps.workspaceStore.addWorkspaceProject({
        workspaceId,
        projectId,
        title,
        createdByUserId: user.id,
      });
    } catch (err) {
      deleteProject(deps.db, projectId);
      res.status(500).json({ error: 'workspace_project_create_failed' });
      return;
    }

    res.json({ workspaceId, projectId });
  });

  app.delete('/api/workspaces/:workspaceId', requireWorkbenchAuth(deps.authStore), async (req, res) => {
    const user = resolveWorkbenchSessionUser(req, deps.authStore);
    if (!user) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    const workspaceId =
      typeof req.params.workspaceId === 'string' ? req.params.workspaceId : '';

    const result = await deps.workspaceStore.deleteWorkspace(workspaceId, user.id);

    switch (result) {
      case 'deleted':
        res.status(204).send();
        break;
      case 'not_found':
        res.status(404).json({ error: 'workspace_not_found' });
        break;
      case 'forbidden':
        res.status(403).json({ error: 'workspace_delete_forbidden' });
        break;
      case 'not_empty':
        res.status(409).json({ error: 'workspace_not_empty' });
        break;
    }
  });

  app.patch('/api/workspaces/:workspaceId', requireWorkbenchAuth(deps.authStore), async (req, res) => {
    const user = resolveWorkbenchSessionUser(req, deps.authStore);
    if (!user) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    const workspaceId =
      typeof req.params.workspaceId === 'string' ? req.params.workspaceId : '';
    const body = req.body && typeof req.body === 'object' ? req.body as Record<string, unknown> : {};
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (title.length === 0) {
      res.status(400).json({ error: 'workspace_rename_invalid_title' });
      return;
    }

    const result = await deps.workspaceStore.renameWorkspace(workspaceId, user.id, title);

    switch (result) {
      case 'renamed': {
        const detail = deps.workspaceStore.getWorkspaceDetail(workspaceId, user.id);
        res.status(200).json(detail ?? { ok: true });
        break;
      }
      case 'not_found':
        res.status(404).json({ error: 'workspace_not_found' });
        break;
      case 'forbidden':
        res.status(403).json({ error: 'workspace_rename_forbidden' });
        break;
    }
  });
}
