import type Database from 'better-sqlite3';
import type { Express } from 'express';
import fs from 'node:fs';
import path from 'node:path';

import { requireWorkspace } from './runtime.js';
import { appendAuditEvent } from './audit.js';
import {
  getRepoForWorkspace,
  listRepos,
  updateRepoExecConfig,
  updateRepoSync,
} from './persistence.js';
import { refreshRepo } from './git.js';
import { bindRepository, isRepoBindingError, removeRepository } from './repo-binding.js';
import type { RepoFileEntry } from '@open-design/contracts';

type SqliteDb = Database.Database;

// Cap a single-level directory listing so a repo with a huge dir can't blow up the response.
const MAX_FILE_ENTRIES = 1000;

function listRepoDir(root: string, absTarget: string): RepoFileEntry[] {
  const entries = fs.readdirSync(absTarget, { withFileTypes: true });
  const out: RepoFileEntry[] = [];
  for (const de of entries) {
    if (out.length >= MAX_FILE_ENTRIES) break;
    const full = path.join(absTarget, de.name);
    // Skip symlinks before stat-ing: the analysis context walker reads repo
    // trees, and a symlinked entry could escape the managed repo root. `stat`
    // would follow the link; `lstat` lets us detect and drop it here.
    try {
      if (fs.lstatSync(full).isSymbolicLink()) continue;
    } catch { /* skip unreadable */ }
    try {
      const st = fs.statSync(full);
      out.push({ name: de.name, type: de.isDirectory() ? 'dir' : 'file', size: st.size });
    } catch { /* skip unreadable */ }
  }
  return out;
}

export interface RepoRouteDeps {
  db: SqliteDb;
  dataDir: string;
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

    const sourceRef =
      typeof req.body?.sourceRef === 'string' && req.body.sourceRef.trim() ? req.body.sourceRef.trim() : '';
    try {
      const repo = await bindRepository(deps.db, deps.dataDir, ws, {
        kind: req.body?.kind,
        sourceType: req.body?.sourceType,
        sourceRef,
        authScope: parseAuthScope(req.body?.authScope),
        baseBranch: typeof req.body?.baseBranch === 'string' ? req.body.baseBranch : undefined,
        pushRemote: typeof req.body?.pushRemote === 'string' ? req.body.pushRemote : undefined,
      });
      res.status(201).json({ repo: repo });
    } catch (err) {
      if (isRepoBindingError(err)) {
        res.status(400).json({ error: err.message });
        return;
      }
      throw err;
    }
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
    removeRepository(deps.db, deps.dataDir, repo);
    res.status(204).end();
  });

  app.patch('/api/workspaces/:workspaceId/repos/:repoId', (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    const repo = getRepoForWorkspace(deps.db, req.params.workspaceId, req.params.repoId);
    if (!repo) { res.status(404).json({ error: 'repo not found' }); return; }
    const patch: { baseBranch?: string; pushRemote?: string } = {};
    if (typeof req.body?.baseBranch === 'string' && req.body.baseBranch.trim()) patch.baseBranch = req.body.baseBranch.trim();
    if (typeof req.body?.pushRemote === 'string' && req.body.pushRemote.trim()) patch.pushRemote = req.body.pushRemote.trim();
    if (Object.keys(patch).length === 0) { res.status(400).json({ error: 'no updatable fields (baseBranch, pushRemote)' }); return; }
    updateRepoExecConfig(deps.db, repo.id, patch);
    const out = getRepoForWorkspace(deps.db, repo.workspaceId, repo.id)!;
    appendAuditEvent(deps.db, { workspaceId: repo.workspaceId, actor: 'local', objectType: 'repo', objectId: repo.id, eventType: 'repo_exec_config_updated', afterState: out });
    res.json({ repo: out });
  });

  app.get('/api/workspaces/:workspaceId/repos/:repoId/files', (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    const repo = getRepoForWorkspace(deps.db, req.params.workspaceId, req.params.repoId);
    if (!repo) { res.status(404).json({ error: 'repo not found' }); return; }
    const root = path.resolve(repo.localRoot);
    const rel = typeof req.query.path === 'string' ? req.query.path : '';
    const target = path.resolve(root, rel);
    // Containment guard: target must equal root or live beneath it.
    if (target !== root && !target.startsWith(root + path.sep)) {
      res.status(403).json({ error: 'path escapes repository root' });
      return;
    }
    try {
      const st = fs.statSync(target);
      if (!st.isDirectory()) { res.status(400).json({ error: 'path is not a directory' }); return; }
    } catch {
      res.status(404).json({ error: 'path not found' }); return;
    }
    res.json({ entries: listRepoDir(root, target) });
  });
}
