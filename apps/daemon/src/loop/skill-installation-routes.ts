import type Database from 'better-sqlite3';
import type { Express } from 'express';
import type {
  InstallWorkspaceCapabilityResponse,
  ListWorkspaceCapabilityBindingsResponse,
} from '@open-design/contracts';
import { randomUUID } from 'node:crypto';

import { requireWorkspace } from './runtime.js';
import { appendAuditEvent } from './audit.js';
import {
  listWorkspaceCapabilityBindings,
  upsertWorkspaceCapabilityBinding,
  getLibraryItem, getVersion, getInstallation, getInstallationForWorkspace,
  insertInstallation, listInstallations, updateInstallation, deleteInstallation,
} from './persistence.js';

type SqliteDb = Database.Database;

export interface SkillInstallationRouteDeps {
  db: SqliteDb;
}

function jsonOrNull(v: unknown): string | null {
  return v === undefined || v === null ? null : JSON.stringify(v);
}

export function registerSkillInstallationRoutes(app: Express, deps: SkillInstallationRouteDeps): void {
  app.get('/api/workspaces/:workspaceId/skills', (req, res) => {
    const ws = requireWorkspace(deps.db, req.params.workspaceId, res);
    if (!ws) return;
    const body: ListWorkspaceCapabilityBindingsResponse = {
      bindings: listWorkspaceCapabilityBindings(deps.db, ws.id, 'skill'),
    };
    res.json(body);
  });

  app.post('/api/workspaces/:workspaceId/skills/install', (req, res) => {
    const ws = requireWorkspace(deps.db, req.params.workspaceId, res);
    if (!ws) return;
    const capabilityId = typeof req.body?.capabilityId === 'string' ? req.body.capabilityId.trim() : '';
    if (!capabilityId) {
      res.status(400).json({ error: 'capabilityId required' });
      return;
    }
    const response: InstallWorkspaceCapabilityResponse = {
      binding: upsertWorkspaceCapabilityBinding(deps.db, {
        workspaceId: ws.id,
        capabilityType: 'skill',
        capabilityId,
        versionId: req.body?.versionId ?? null,
      }),
    };
    res.status(201).json(response);
  });

  app.get('/api/workspaces/:workspaceId/skill-installations', (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    res.json({ installations: listInstallations(deps.db, req.params.workspaceId) });
  });

  app.post('/api/workspaces/:workspaceId/skill-installations', (req, res) => {
    const ws = requireWorkspace(deps.db, req.params.workspaceId, res);
    if (!ws) return;
    const libraryItemId = typeof req.body?.libraryItemId === 'string' ? req.body.libraryItemId : null;
    const installedVersionId = typeof req.body?.installedVersionId === 'string' ? req.body.installedVersionId : null;
    if (!libraryItemId || !installedVersionId) { res.status(400).json({ error: 'libraryItemId and installedVersionId required' }); return; }
    const item = getLibraryItem(deps.db, libraryItemId);
    if (!item) { res.status(400).json({ error: 'unknown library item' }); return; }
    const version = getVersion(deps.db, installedVersionId);
    if (!version || version.libraryItemId !== libraryItemId) { res.status(400).json({ error: 'unknown version for item' }); return; }
    if (getInstallationForWorkspace(deps.db, ws.id, libraryItemId)) { res.status(400).json({ error: 'skill already installed in this workspace' }); return; }
    const enabled = typeof req.body?.enabled === 'number' ? (req.body.enabled ? 1 : 0) : 1;
    const id = randomUUID();
    const inst = insertInstallation(deps.db, { id, workspaceId: ws.id, libraryItemId, installedVersionId, enabled, runConfig: jsonOrNull(req.body?.runConfig), authorizedResources: jsonOrNull(req.body?.authorizedResources) });
    appendAuditEvent(deps.db, { workspaceId: ws.id, actor: 'local', objectType: 'skill_installation', objectId: id, eventType: 'skill_installed', afterState: inst });
    res.status(201).json({ installation: inst });
  });

  app.put('/api/workspaces/:workspaceId/skill-installations/:instId', (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    const inst = getInstallation(deps.db, req.params.instId);
    if (!inst || inst.workspaceId !== req.params.workspaceId) { res.status(404).json({ error: 'installation not found' }); return; }
    const patch: { enabled?: number; runConfig?: string | null; authorizedResources?: string | null } = {};
    if (req.body?.enabled !== undefined) patch.enabled = req.body.enabled ? 1 : 0;
    if (req.body?.runConfig !== undefined) patch.runConfig = jsonOrNull(req.body.runConfig);
    if (req.body?.authorizedResources !== undefined) patch.authorizedResources = jsonOrNull(req.body.authorizedResources);
    updateInstallation(deps.db, inst.id, patch);
    const out = getInstallation(deps.db, inst.id)!;
    appendAuditEvent(deps.db, { workspaceId: inst.workspaceId, actor: 'local', objectType: 'skill_installation', objectId: inst.id, eventType: 'skill_install_changed', afterState: out });
    res.json({ installation: out });
  });

  app.delete('/api/workspaces/:workspaceId/skill-installations/:instId', (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    const inst = getInstallation(deps.db, req.params.instId);
    if (!inst || inst.workspaceId !== req.params.workspaceId) { res.status(404).json({ error: 'installation not found' }); return; }
    deleteInstallation(deps.db, inst.id);
    appendAuditEvent(deps.db, { workspaceId: inst.workspaceId, actor: 'local', objectType: 'skill_installation', objectId: inst.id, eventType: 'skill_removed', beforeState: inst });
    res.status(204).end();
  });
}
