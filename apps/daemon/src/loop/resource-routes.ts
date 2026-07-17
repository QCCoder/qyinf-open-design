import type Database from 'better-sqlite3';
import type { Express } from 'express';
import { randomUUID } from 'node:crypto';

import { requireWorkspace } from './runtime.js';
import { appendAuditEvent } from './audit.js';
import {
  deleteWorkspaceResource,
  getRepoForWorkspace,
  insertWorkspaceResource,
  lightResourceRowToWorkspaceResource,
  listUnifiedWorkspaceResources,
  repoToWorkspaceResource,
} from './persistence.js';
import { bindRepository, isRepoBindingError, removeRepository } from './repo-binding.js';
import type { WorkspaceResourcePurpose, WorkspaceResourceSourceType } from '@open-design/contracts';

type SqliteDb = Database.Database;

/**
 * Unified Workspace Resource routes. `code`/`knowledge` delegate to the
 * Repository Binding path (clone/local), while `design_brand`/`other` are
 * recorded as light resources that capture intent + source without invoking
 * the legacy OD design-system importer.
 */

export interface ResourceRouteDeps {
  db: SqliteDb;
  dataDir: string;
}

const REPO_PREFIX = 'repo:';

function parsePurpose(value: unknown): WorkspaceResourcePurpose | null {
  return value === 'code' || value === 'knowledge' || value === 'design_brand' || value === 'other'
    ? value
    : null;
}

function parseSourceType(value: unknown): WorkspaceResourceSourceType | null {
  return value === 'git' || value === 'local' ? value : null;
}

export function registerResourceRoutes(app: Express, deps: ResourceRouteDeps): void {
  app.get('/api/workspaces/:workspaceId/resources', (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    res.json({ resources: listUnifiedWorkspaceResources(deps.db, req.params.workspaceId) });
  });

  app.post('/api/workspaces/:workspaceId/resources', async (req, res) => {
    const ws = requireWorkspace(deps.db, req.params.workspaceId, res);
    if (!ws) return;

    const purpose = parsePurpose(req.body?.purpose);
    if (!purpose) {
      res.status(400).json({ error: 'purpose must be code|knowledge|design_brand|other' });
      return;
    }
    const sourceType = parseSourceType(req.body?.sourceType);
    if (!sourceType) {
      res.status(400).json({ error: 'sourceType must be git|local' });
      return;
    }
    const sourceRef =
      typeof req.body?.sourceRef === 'string' && req.body.sourceRef.trim() ? req.body.sourceRef.trim() : '';
    if (!sourceRef) {
      res.status(400).json({ error: 'sourceRef required' });
      return;
    }
    const displayName =
      typeof req.body?.displayName === 'string' && req.body.displayName.trim()
        ? req.body.displayName.trim()
        : null;

    if (purpose === 'code' || purpose === 'knowledge') {
      try {
        const repo = await bindRepository(deps.db, deps.dataDir, ws, {
          kind: purpose,
          sourceType,
          sourceRef,
        });
        const resource = repoToWorkspaceResource(repo);
        appendAuditEvent(deps.db, {
          workspaceId: ws.id,
          actor: 'local',
          objectType: 'workspace_resource',
          objectId: resource.id,
          eventType: 'workspace_resource_added',
          afterState: resource,
        });
        res.status(201).json({ resource });
      } catch (err) {
        if (isRepoBindingError(err)) {
          res.status(400).json({ error: err.message });
          return;
        }
        throw err;
      }
      return;
    }

    // design_brand | other: light record only — no stat, no clone, no importer.
    const row = insertWorkspaceResource(deps.db, {
      id: randomUUID(),
      workspaceId: ws.id,
      purpose,
      sourceType,
      sourceRef,
      displayName,
    });
    const resource = lightResourceRowToWorkspaceResource(row);
    appendAuditEvent(deps.db, {
      workspaceId: ws.id,
      actor: 'local',
      objectType: 'workspace_resource',
      objectId: row.id,
      eventType: 'workspace_resource_added',
      afterState: resource,
    });
    res.status(201).json({ resource });
  });

  app.delete('/api/workspaces/:workspaceId/resources/:resourceId', (req, res) => {
    const ws = requireWorkspace(deps.db, req.params.workspaceId, res);
    if (!ws) return;
    const resourceId = req.params.resourceId;

    if (resourceId.startsWith(REPO_PREFIX)) {
      const repoId = resourceId.slice(REPO_PREFIX.length);
      const repo = getRepoForWorkspace(deps.db, ws.id, repoId);
      if (!repo) {
        res.status(404).json({ error: 'resource not found' });
        return;
      }
      removeRepository(deps.db, deps.dataDir, repo);
      res.status(204).end();
      return;
    }

    const row = deleteWorkspaceResource(deps.db, ws.id, resourceId);
    if (!row) {
      res.status(404).json({ error: 'resource not found' });
      return;
    }
    appendAuditEvent(deps.db, {
      workspaceId: ws.id,
      actor: 'local',
      objectType: 'workspace_resource',
      objectId: row.id,
      eventType: 'workspace_resource_removed',
      beforeState: lightResourceRowToWorkspaceResource(row),
    });
    res.status(204).end();
  });
}
