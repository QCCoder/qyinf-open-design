import type Database from 'better-sqlite3';
import type { Express } from 'express';
import type {
  InstallWorkspaceCapabilityResponse,
  ListWorkspaceCapabilityBindingsResponse,
} from '@open-design/contracts';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { findSkillById, listSkills } from '../skills.js';
import { appendAuditEvent } from './audit.js';
import { requireWorkspace } from './runtime.js';
import {
  listWorkspaceCapabilityBindings,
  upsertWorkspaceCapabilityBinding,
  insertLibraryItem, getLibraryItem, getLibraryItemBySourceRef, listLibraryItems, updateLibraryItem, deleteLibraryItem, countInstallationsOfItem,
  insertVersion, listVersions, getVersion, latestVersionString,
} from './persistence.js';

type SqliteDb = Database.Database;

export interface SkillPluginRouteDeps {
  db: SqliteDb;
  skillsRoots: readonly string[];
}

/**
 * Auto-bump the minor segment of a `MAJOR.MINOR.PATCH` skill version. New
 * authored versions are content additions, so a minor bump (`0.1.0 -> 0.2.0`)
 * matches the intent better than a patch bump. Returns `0.1.0` when there is
 * no previous version.
 */
function bumpVersion(prev: string | null): string {
  if (!prev) return '0.1.0';
  const parts = prev.split('.').map((n) => Number.parseInt(n, 10));
  const next = (parts.length ? parts : [0, 0, 0]).slice(0, 3);
  while (next.length < 3) next.push(0);
  next[1] = (next[1] ?? 0) + 1;
  next[2] = 0;
  return next.join('.');
}

function definitionSnapshot(definition: unknown, name: string, description: string | null): string {
  return JSON.stringify({ name, description, definition: definition ?? null });
}

function digestOf(s: string): string {
  // Simple, stable, non-crypto digest (deterministic change detection).
  let h = 5381;
  for (let i = 0; i < s.length; i += 1) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `d${(h >>> 0).toString(16)}`;
}

export function registerSkillPluginRoutes(app: Express, deps: SkillPluginRouteDeps): void {
  app.get('/api/workspaces/:workspaceId/plugins', (req, res) => {
    const ws = requireWorkspace(deps.db, req.params.workspaceId, res);
    if (!ws) return;
    const body: ListWorkspaceCapabilityBindingsResponse = {
      bindings: listWorkspaceCapabilityBindings(deps.db, ws.id, 'plugin'),
    };
    res.json(body);
  });

  app.post('/api/workspaces/:workspaceId/plugins/install', (req, res) => {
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
        capabilityType: 'plugin',
        capabilityId,
        versionId: req.body?.versionId ?? null,
      }),
    };
    res.status(201).json(response);
  });

  app.get('/api/skill-plugins', (_req, res) => {
    res.json({ items: listLibraryItems(deps.db) });
  });

  app.post('/api/skill-plugins', (req, res) => {
    const name = typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim() : null;
    if (!name) { res.status(400).json({ error: 'name required' }); return; }
    const description = typeof req.body?.description === 'string' ? req.body.description : null;
    const definition = req.body?.definition ?? null;
    const id = randomUUID();
    const item = insertLibraryItem(deps.db, { id, name, description, sourceKind: 'authored', sourceRef: 'inline', definitionJson: definition !== null ? JSON.stringify(definition) : null });
    const vid = randomUUID();
    const version = insertVersion(deps.db, { id: vid, libraryItemId: id, version: '0.1.0', contentRef: 'inline', contentDigest: digestOf(definitionSnapshot(definition, name, description)), definitionSnapshot: definitionSnapshot(definition, name, description), source: 'authored' });
    updateLibraryItem(deps.db, id, { currentVersionId: vid });
    const out = getLibraryItem(deps.db, id)!;
    appendAuditEvent(deps.db, { workspaceId: null, actor: 'local', objectType: 'skill_plugin', objectId: id, eventType: 'skill_imported', afterState: out });
    res.status(201).json({ item: out, initialVersion: version });
  });

  app.get('/api/skill-plugins/:itemId', (req, res) => {
    const item = getLibraryItem(deps.db, req.params.itemId);
    if (!item) { res.status(404).json({ error: 'skill plugin not found' }); return; }
    const currentVersion = item.currentVersionId ? getVersion(deps.db, item.currentVersionId) : null;
    res.json({ item, currentVersion });
  });

  app.patch('/api/skill-plugins/:itemId', (req, res) => {
    const item = getLibraryItem(deps.db, req.params.itemId);
    if (!item) { res.status(404).json({ error: 'skill plugin not found' }); return; }
    const patch: { name?: string; description?: string | null; currentVersionId?: string | null } = {};
    if (typeof req.body?.name === 'string' && req.body.name.trim()) patch.name = req.body.name.trim();
    if (req.body?.description !== undefined) patch.description = typeof req.body.description === 'string' ? req.body.description : null;
    if (req.body?.currentVersionId !== undefined) {
      const vid = typeof req.body.currentVersionId === 'string' ? req.body.currentVersionId : null;
      if (vid && !getVersion(deps.db, vid)) { res.status(400).json({ error: 'unknown version' }); return; }
      patch.currentVersionId = vid;
    }
    updateLibraryItem(deps.db, item.id, patch);
    res.json({ item: getLibraryItem(deps.db, item.id)! });
  });

  app.delete('/api/skill-plugins/:itemId', (req, res) => {
    const item = getLibraryItem(deps.db, req.params.itemId);
    if (!item) { res.status(404).json({ error: 'skill plugin not found' }); return; }
    if (countInstallationsOfItem(deps.db, item.id) > 0) {
      res.status(400).json({ error: 'skill plugin is installed in one or more workspaces; uninstall first' });
      return;
    }
    deleteLibraryItem(deps.db, item.id); // versions cascade-deleted below
    deps.db.prepare(`DELETE FROM skill_plugin_versions WHERE library_item_id = ?`).run(item.id);
    appendAuditEvent(deps.db, { workspaceId: null, actor: 'local', objectType: 'skill_plugin', objectId: item.id, eventType: 'skill_removed', beforeState: item });
    res.status(204).end();
  });

  app.post('/api/skill-plugins/:itemId/versions', (req, res) => {
    const item = getLibraryItem(deps.db, req.params.itemId);
    if (!item) { res.status(404).json({ error: 'skill plugin not found' }); return; }
    const definition = req.body?.definition ?? null;
    const explicit = typeof req.body?.version === 'string' && req.body.version.trim() ? req.body.version.trim() : null;
    if (explicit && getVersionByItemAndVersion(deps.db, item.id, explicit)) { res.status(400).json({ error: 'version already exists' }); return; }
    const version = explicit ?? bumpVersion(latestVersionString(deps.db, item.id));
    const vid = randomUUID();
    const snap = definitionSnapshot(definition, item.name, item.description);
    const v = insertVersion(deps.db, { id: vid, libraryItemId: item.id, version, contentRef: 'inline', contentDigest: digestOf(snap), definitionSnapshot: snap, source: 'authored' });
    updateLibraryItem(deps.db, item.id, { currentVersionId: vid });
    res.status(201).json({ version: v });
  });

  app.get('/api/skill-plugins/:itemId/versions', (req, res) => {
    const item = getLibraryItem(deps.db, req.params.itemId);
    if (!item) { res.status(404).json({ error: 'skill plugin not found' }); return; }
    res.json({ versions: listVersions(deps.db, item.id) });
  });

  app.post('/api/skills/import-scan', async (req, res) => {
    const skillId = typeof req.body?.skillId === 'string' && req.body.skillId.trim() ? req.body.skillId.trim() : null;
    if (!skillId) { res.status(400).json({ error: 'skillId required' }); return; }
    const skills = await listSkills(deps.skillsRoots);
    const skill = findSkillById(skills, skillId);
    if (!skill) { res.status(404).json({ error: 'scanned skill not found' }); return; }
    const skillPath = path.join(skill.dir, 'SKILL.md');
    let body = skill.body;
    try { body = fs.readFileSync(skillPath, 'utf8'); } catch { /* fall back to scanned body */ }
    const contentDigest = 'sha256:' + createHash('sha256').update(body).digest('hex').slice(0, 16);
    const snap = JSON.stringify({ name: skill.name, description: skill.description });

    // Idempotent per-item: re-importing the same SKILL.md (keyed by source_ref)
    // adds a NEW version to the EXISTING library item instead of creating a
    // duplicate. Re-import/re-author creates a new version, never overwrites.
    const existing = getLibraryItemBySourceRef(deps.db, 'scan-file', skillPath);
    if (existing) {
      const version = bumpVersion(latestVersionString(deps.db, existing.id));
      const vid = randomUUID();
      const newVersion = insertVersion(deps.db, { id: vid, libraryItemId: existing.id, version, contentRef: skillPath, contentDigest, definitionSnapshot: snap, source: 'scan-import' });
      updateLibraryItem(deps.db, existing.id, { currentVersionId: vid });
      const out = getLibraryItem(deps.db, existing.id)!;
      appendAuditEvent(deps.db, { workspaceId: null, actor: 'local', objectType: 'skill_plugin', objectId: existing.id, eventType: 'skill_imported', afterState: out });
      res.status(201).json({ item: out, version: newVersion });
      return;
    }

    const id = randomUUID();
    const item = insertLibraryItem(deps.db, { id, name: skill.name, description: skill.description || null, sourceKind: 'scan-file', sourceRef: skillPath });
    const vid = randomUUID();
    const version = insertVersion(deps.db, { id: vid, libraryItemId: id, version: '0.1.0', contentRef: skillPath, contentDigest, definitionSnapshot: snap, source: 'scan-import' });
    updateLibraryItem(deps.db, id, { currentVersionId: vid });
    const out = getLibraryItem(deps.db, id)!;
    appendAuditEvent(deps.db, { workspaceId: null, actor: 'local', objectType: 'skill_plugin', objectId: id, eventType: 'skill_imported', afterState: out });
    res.status(201).json({ item: out, version });
  });
}

// small helper kept local to avoid widening Task 1 surface; safe read-only query
function getVersionByItemAndVersion(db: SqliteDb, libraryItemId: string, version: string): boolean {
  return !!db.prepare(`SELECT 1 FROM skill_plugin_versions WHERE library_item_id = ? AND version = ?`).get(libraryItemId, version);
}
