import type Database from 'better-sqlite3';
import type { Express } from 'express';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { requireWorkspace } from './runtime.js';
import { appendAuditEvent } from './audit.js';
import {
  countReposByKind,
  deleteRepo,
  getRepoForWorkspace,
  insertRepo,
  listRepos,
  updateRepoSync,
  type RepoRow,
} from './persistence.js';
import { cloneRepo, managedReposDir, refreshRepo } from './git.js';

type SqliteDb = Database.Database;

export interface RepoRouteDeps {
  db: SqliteDb;
  dataDir: string;
}

function rowToBinding(r: RepoRow): RepoRow {
  return r;
}

function parseAuthScope(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  try { return JSON.stringify(raw); } catch { return null; }
}

export function registerRepoRoutes(app: Express, deps: RepoRouteDeps): void {
  app.get('/api/workspaces/:workspaceId/repos', (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    res.json({ repos: listRepos(deps.db, req.params.workspaceId) });
  });

  app.post('/api/workspaces/:workspaceId/repos', async (req, res) => {
    const ws = requireWorkspace(deps.db, req.params.workspaceId, res);
    if (!ws) return;

    const kind = req.body?.kind;
    const sourceType = req.body?.sourceType;
    const sourceRef =
      typeof req.body?.sourceRef === 'string' && req.body.sourceRef.trim() ? req.body.sourceRef.trim() : null;
    if (kind !== 'code' && kind !== 'knowledge') { res.status(400).json({ error: 'kind must be code|knowledge' }); return; }
    if (sourceType !== 'git' && sourceType !== 'local') { res.status(400).json({ error: 'sourceType must be git|local' }); return; }
    if (!sourceRef) { res.status(400).json({ error: 'sourceRef required' }); return; }
    if (kind === 'knowledge' && countReposByKind(deps.db, ws.id, 'knowledge') >= 1) {
      res.status(400).json({ error: 'a knowledge repository is already bound to this workspace' });
      return;
    }

    const id = randomUUID();
    const authScope = parseAuthScope(req.body?.authScope);

    if (sourceType === 'local') {
      const resolved = path.resolve(sourceRef);
      try {
        const stat = fs.statSync(resolved);
        if (!stat.isDirectory()) { res.status(400).json({ error: 'local sourceRef is not a directory' }); return; }
      } catch {
        res.status(400).json({ error: 'local sourceRef does not exist' }); return;
      }
      insertRepo(deps.db, { id, workspaceId: ws.id, kind, sourceType, sourceRef: resolved, authScope, localRoot: resolved });
      updateRepoSync(deps.db, id, { status: 'ok' });
      const out = getRepoForWorkspace(deps.db, ws.id, id)!;
      appendAuditEvent(deps.db, { workspaceId: ws.id, actor: 'local', objectType: 'repo', objectId: id, eventType: 'repo_bound', afterState: out });
      res.status(201).json({ repo: out });
      return;
    }

    // git: clone into a managed dir
    const dest = path.join(managedReposDir(deps.dataDir, ws.id), id);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    insertRepo(deps.db, { id, workspaceId: ws.id, kind, sourceType, sourceRef, authScope, localRoot: dest });
    updateRepoSync(deps.db, id, { status: 'syncing' });
    try {
      await cloneRepo(sourceRef, dest);
      updateRepoSync(deps.db, id, { status: 'ok' });
    } catch (err) {
      updateRepoSync(deps.db, id, { status: 'error', error: (err as Error).message });
      const out = getRepoForWorkspace(deps.db, ws.id, id)!;
      appendAuditEvent(deps.db, { workspaceId: ws.id, actor: 'local', objectType: 'repo', objectId: id, eventType: 'repo_bound', afterState: out });
      res.status(201).json({ repo: out }); // created but sync errored — surfaced via syncStatus/syncError
      return;
    }
    const out = getRepoForWorkspace(deps.db, ws.id, id)!;
    appendAuditEvent(deps.db, { workspaceId: ws.id, actor: 'local', objectType: 'repo', objectId: id, eventType: 'repo_bound', afterState: out });
    res.status(201).json({ repo: out });
  });

  app.post('/api/workspaces/:workspaceId/repos/:repoId/refresh', async (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    const repo = getRepoForWorkspace(deps.db, req.params.workspaceId, req.params.repoId);
    if (!repo) { res.status(404).json({ error: 'repo not found' }); return; }
    if (repo.sourceType === 'local') {
      updateRepoSync(deps.db, repo.id, { status: 'ok' });
    } else {
      updateRepoSync(deps.db, repo.id, { status: 'syncing' });
      try {
        await refreshRepo(repo.localRoot);
        updateRepoSync(deps.db, repo.id, { status: 'ok' });
      } catch (err) {
        updateRepoSync(deps.db, repo.id, { status: 'error', error: (err as Error).message });
      }
    }
    const out = getRepoForWorkspace(deps.db, repo.workspaceId, repo.id)!;
    appendAuditEvent(deps.db, { workspaceId: repo.workspaceId, actor: 'local', objectType: 'repo', objectId: repo.id, eventType: 'repo_refreshed', afterState: out });
    res.json({ repo: out });
  });

  app.delete('/api/workspaces/:workspaceId/repos/:repoId', (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    const repo = getRepoForWorkspace(deps.db, req.params.workspaceId, req.params.repoId);
    if (!repo) { res.status(404).json({ error: 'repo not found' }); return; }
    // Only delete on-disk contents for managed (git) clones under our managed dir.
    if (repo.sourceType === 'git' && repo.localRoot.startsWith(managedReposDir(deps.dataDir, repo.workspaceId))) {
      try { fs.rmSync(repo.localRoot, { recursive: true, force: true }); } catch { /* best effort */ }
    }
    deleteRepo(deps.db, repo.id);
    appendAuditEvent(deps.db, { workspaceId: repo.workspaceId, actor: 'local', objectType: 'repo', objectId: repo.id, eventType: 'repo_removed', beforeState: repo });
    res.status(204).end();
  });
}
