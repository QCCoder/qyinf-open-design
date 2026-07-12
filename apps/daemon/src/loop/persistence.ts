import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';

type SqliteDb = Database.Database;

export interface WorkspaceRow {
  id: string;
  name: string;
  storagePath: string;
  createdAt: number;
}

const WORKSPACE_COLS = `id, name, storage_path as storagePath, created_at as createdAt`;

export function migrateLoop(db: SqliteDb): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      storage_path TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY,
      workspace_id TEXT,
      actor TEXT NOT NULL DEFAULT 'local',
      actor_user_id TEXT,
      object_type TEXT NOT NULL,
      object_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      before_state TEXT,
      after_state TEXT,
      context TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_log_workspace_created ON audit_log (workspace_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS workspace_repositories (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      source_type TEXT NOT NULL,
      source_ref TEXT NOT NULL,
      auth_scope TEXT,
      local_root TEXT NOT NULL,
      sync_status TEXT NOT NULL DEFAULT 'idle',
      sync_error TEXT,
      last_synced_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_workspace_repositories_workspace
      ON workspace_repositories (workspace_id);

    CREATE TABLE IF NOT EXISTS skill_plugin_library_items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      source_kind TEXT NOT NULL,        -- scan-file | authored
      source_ref TEXT NOT NULL,         -- SKILL.md path | inline marker
      definition_json TEXT,             -- authored inline definition (nullable)
      current_version_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS skill_plugin_versions (
      id TEXT PRIMARY KEY,
      library_item_id TEXT NOT NULL,
      version TEXT NOT NULL,
      content_ref TEXT NOT NULL,        -- SKILL.md path | inline
      content_digest TEXT,
      definition_snapshot TEXT NOT NULL,-- json snapshot
      source TEXT NOT NULL,             -- scan-import | authored
      created_at INTEGER NOT NULL,
      UNIQUE(library_item_id, version)
    );

    CREATE TABLE IF NOT EXISTS workspace_skill_installations (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      library_item_id TEXT NOT NULL,
      installed_version_id TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      run_config TEXT,
      authorized_resources TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_skill_install_ws_item
      ON workspace_skill_installations (workspace_id, library_item_id);
  `);
}

export function insertWorkspace(
  db: SqliteDb,
  input: { name: string; storagePath: string },
): WorkspaceRow {
  const id = randomUUID();
  const createdAt = Date.now();
  db.prepare(
    `INSERT INTO workspaces (id, name, storage_path, created_at) VALUES (?, ?, ?, ?)`,
  ).run(id, input.name, input.storagePath, createdAt);
  return { id, name: input.name, storagePath: input.storagePath, createdAt };
}

export function listWorkspaces(db: SqliteDb): WorkspaceRow[] {
  return db
    .prepare(`SELECT ${WORKSPACE_COLS} FROM workspaces ORDER BY created_at ASC`)
    .all() as WorkspaceRow[];
}

export function getWorkspace(db: SqliteDb, id: string): WorkspaceRow | null {
  const row = db
    .prepare(`SELECT ${WORKSPACE_COLS} FROM workspaces WHERE id = ?`)
    .get(id) as WorkspaceRow | undefined;
  return row ?? null;
}

export function workspaceExists(db: SqliteDb, id: string): boolean {
  return !!db.prepare(`SELECT 1 FROM workspaces WHERE id = ?`).get(id);
}

export interface RepoRow {
  id: string;
  workspaceId: string;
  kind: 'code' | 'knowledge';
  sourceType: 'git' | 'local';
  sourceRef: string;
  authScope: unknown | null;
  localRoot: string;
  syncStatus: 'idle' | 'syncing' | 'ok' | 'error';
  syncError: string | null;
  lastSyncedAt: number | null;
  createdAt: number;
}

const REPO_COLS = `
  id, workspace_id AS workspaceId, kind, source_type AS sourceType,
  source_ref AS sourceRef, auth_scope AS authScope, local_root AS localRoot,
  sync_status AS syncStatus, sync_error AS syncError,
  last_synced_at AS lastSyncedAt, created_at AS createdAt
`;

export interface InsertRepoInput {
  id: string;
  workspaceId: string;
  kind: 'code' | 'knowledge';
  sourceType: 'git' | 'local';
  sourceRef: string;
  authScope: string | null;
  localRoot: string;
}

export function insertRepo(db: SqliteDb, input: InsertRepoInput): RepoRow {
  const createdAt = Date.now();
  db.prepare(
    `INSERT INTO workspace_repositories
      (id, workspace_id, kind, source_type, source_ref, auth_scope, local_root, sync_status, created_at)
     VALUES (@id, @workspace_id, @kind, @source_type, @source_ref, @auth_scope, @local_root, 'idle', @created_at)`,
  ).run({
    id: input.id,
    workspace_id: input.workspaceId,
    kind: input.kind,
    source_type: input.sourceType,
    source_ref: input.sourceRef,
    auth_scope: input.authScope,
    local_root: input.localRoot,
    created_at: createdAt,
  });
  return getRepo(db, input.id)!;
}

export function listRepos(db: SqliteDb, workspaceId: string): RepoRow[] {
  return db
    .prepare(`SELECT ${REPO_COLS} FROM workspace_repositories WHERE workspace_id = ? ORDER BY created_at ASC, id ASC`)
    .all(workspaceId) as RepoRow[];
}

export function getRepo(db: SqliteDb, id: string): RepoRow | null {
  const row = db.prepare(`SELECT ${REPO_COLS} FROM workspace_repositories WHERE id = ?`).get(id) as RepoRow | undefined;
  return row ?? null;
}

export function getRepoForWorkspace(db: SqliteDb, workspaceId: string, repoId: string): RepoRow | null {
  const row = db
    .prepare(`SELECT ${REPO_COLS} FROM workspace_repositories WHERE id = ? AND workspace_id = ?`)
    .get(repoId, workspaceId) as RepoRow | undefined;
  return row ?? null;
}

export function countReposByKind(db: SqliteDb, workspaceId: string, kind: 'code' | 'knowledge'): number {
  const row = db
    .prepare(`SELECT COUNT(*) AS n FROM workspace_repositories WHERE workspace_id = ? AND kind = ?`)
    .get(workspaceId, kind) as { n: number } | undefined;
  return row?.n ?? 0;
}

export function updateRepoSync(
  db: SqliteDb,
  id: string,
  patch: { status: 'syncing' | 'ok' | 'error'; error?: string | null },
): void {
  const lastSyncedAt = patch.status === 'ok' ? Date.now() : null;
  const syncError = patch.status === 'error' ? (patch.error ?? null) : null;
  db.prepare(
    `UPDATE workspace_repositories SET sync_status = ?, sync_error = ?, last_synced_at = COALESCE(?, last_synced_at) WHERE id = ?`,
  ).run(patch.status, syncError, lastSyncedAt, id);
}

export function setRepoSyncing(db: SqliteDb, id: string): void {
  updateRepoSync(db, id, { status: 'syncing' });
}

export function deleteRepo(db: SqliteDb, id: string): void {
  db.prepare(`DELETE FROM workspace_repositories WHERE id = ?`).run(id);
}

// ---------- skill plugin library / versions / installations ----------

export interface LibraryItemRow {
  id: string; name: string; description: string | null;
  sourceKind: 'scan-file' | 'authored'; sourceRef: string;
  definitionJson: string | null; currentVersionId: string | null;
  createdAt: number; updatedAt: number;
}
export interface VersionRow {
  id: string; libraryItemId: string; version: string;
  contentRef: string; contentDigest: string | null;
  definitionSnapshot: string; source: 'scan-import' | 'authored'; createdAt: number;
}
export interface InstallationRow {
  id: string; workspaceId: string; libraryItemId: string; installedVersionId: string;
  enabled: number; runConfig: string | null; authorizedResources: string | null;
  createdAt: number; updatedAt: number;
}

const LIB_COLS = `id, name, description, source_kind AS sourceKind, source_ref AS sourceRef,
  definition_json AS definitionJson, current_version_id AS currentVersionId,
  created_at AS createdAt, updated_at AS updatedAt`;
const VER_COLS = `id, library_item_id AS libraryItemId, version, content_ref AS contentRef,
  content_digest AS contentDigest, definition_snapshot AS definitionSnapshot, source,
  created_at AS createdAt`;
const INST_COLS = `id, workspace_id AS workspaceId, library_item_id AS libraryItemId,
  installed_version_id AS installedVersionId, enabled, run_config AS runConfig,
  authorized_resources AS authorizedResources, created_at AS createdAt, updated_at AS updatedAt`;

export function insertLibraryItem(db: SqliteDb, input: { id: string; name: string; description: string | null; sourceKind: 'scan-file' | 'authored'; sourceRef: string; definitionJson?: string | null }): LibraryItemRow {
  const now = Date.now();
  db.prepare(`INSERT INTO skill_plugin_library_items (id, name, description, source_kind, source_ref, definition_json, current_version_id, created_at, updated_at) VALUES (@id, @name, @description, @source_kind, @source_ref, @definition_json, NULL, @now, @now)`)
    .run({ id: input.id, name: input.name, description: input.description, source_kind: input.sourceKind, source_ref: input.sourceRef, definition_json: input.definitionJson ?? null, now });
  return getLibraryItem(db, input.id)!;
}
export function listLibraryItems(db: SqliteDb): LibraryItemRow[] {
  return db.prepare(`SELECT ${LIB_COLS} FROM skill_plugin_library_items ORDER BY created_at ASC, id ASC`).all() as LibraryItemRow[];
}
export function getLibraryItem(db: SqliteDb, id: string): LibraryItemRow | null {
  return (db.prepare(`SELECT ${LIB_COLS} FROM skill_plugin_library_items WHERE id = ?`).get(id) as LibraryItemRow | undefined) ?? null;
}
export function getLibraryItemBySourceRef(db: SqliteDb, sourceKind: 'scan-file' | 'authored', sourceRef: string): LibraryItemRow | null {
  return (db.prepare(`SELECT ${LIB_COLS} FROM skill_plugin_library_items WHERE source_kind = ? AND source_ref = ?`).get(sourceKind, sourceRef) as LibraryItemRow | undefined) ?? null;
}
export function updateLibraryItem(db: SqliteDb, id: string, patch: { name?: string; description?: string | null; currentVersionId?: string | null }): void {
  const sets: string[] = ['updated_at = ?']; const vals: unknown[] = [Date.now()];
  if (patch.name !== undefined) { sets.push('name = ?'); vals.push(patch.name); }
  if (patch.description !== undefined) { sets.push('description = ?'); vals.push(patch.description); }
  if (patch.currentVersionId !== undefined) { sets.push('current_version_id = ?'); vals.push(patch.currentVersionId); }
  db.prepare(`UPDATE skill_plugin_library_items SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
}
export function deleteLibraryItem(db: SqliteDb, id: string): void {
  db.prepare(`DELETE FROM skill_plugin_library_items WHERE id = ?`).run(id);
}
export function countInstallationsOfItem(db: SqliteDb, libraryItemId: string): number {
  return ((db.prepare(`SELECT COUNT(*) AS n FROM workspace_skill_installations WHERE library_item_id = ?`).get(libraryItemId) as { n: number } | undefined)?.n ?? 0);
}

export function insertVersion(db: SqliteDb, input: { id: string; libraryItemId: string; version: string; contentRef: string; contentDigest: string | null; definitionSnapshot: string; source: 'scan-import' | 'authored' }): VersionRow {
  db.prepare(`INSERT INTO skill_plugin_versions (id, library_item_id, version, content_ref, content_digest, definition_snapshot, source, created_at) VALUES (@id, @library_item_id, @version, @content_ref, @content_digest, @definition_snapshot, @source, @created_at)`)
    .run({ id: input.id, library_item_id: input.libraryItemId, version: input.version, content_ref: input.contentRef, content_digest: input.contentDigest, definition_snapshot: input.definitionSnapshot, source: input.source, created_at: Date.now() });
  return getVersion(db, input.id)!;
}
export function listVersions(db: SqliteDb, libraryItemId: string): VersionRow[] {
  return db.prepare(`SELECT ${VER_COLS} FROM skill_plugin_versions WHERE library_item_id = ? ORDER BY created_at ASC, id ASC`).all(libraryItemId) as VersionRow[];
}
export function getVersion(db: SqliteDb, id: string): VersionRow | null {
  return (db.prepare(`SELECT ${VER_COLS} FROM skill_plugin_versions WHERE id = ?`).get(id) as VersionRow | undefined) ?? null;
}
export function latestVersionString(db: SqliteDb, libraryItemId: string): string | null {
  const rows = listVersions(db, libraryItemId);
  if (rows.length === 0) return null;
  // max by semver-ish string compare on the dotted numeric triple
  return rows.map((r) => r.version).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))[rows.length - 1] ?? null;
}

export function insertInstallation(db: SqliteDb, input: { id: string; workspaceId: string; libraryItemId: string; installedVersionId: string; enabled: number; runConfig?: string | null; authorizedResources?: string | null }): InstallationRow {
  const now = Date.now();
  db.prepare(`INSERT INTO workspace_skill_installations (id, workspace_id, library_item_id, installed_version_id, enabled, run_config, authorized_resources, created_at, updated_at) VALUES (@id, @workspace_id, @library_item_id, @installed_version_id, @enabled, @run_config, @authorized_resources, @now, @now)`)
    .run({ id: input.id, workspace_id: input.workspaceId, library_item_id: input.libraryItemId, installed_version_id: input.installedVersionId, enabled: input.enabled, run_config: input.runConfig ?? null, authorized_resources: input.authorizedResources ?? null, now });
  return getInstallation(db, input.id)!;
}
export function listInstallations(db: SqliteDb, workspaceId: string): InstallationRow[] {
  return db.prepare(`SELECT ${INST_COLS} FROM workspace_skill_installations WHERE workspace_id = ? ORDER BY created_at ASC, id ASC`).all(workspaceId) as InstallationRow[];
}
export function getInstallation(db: SqliteDb, id: string): InstallationRow | null {
  return (db.prepare(`SELECT ${INST_COLS} FROM workspace_skill_installations WHERE id = ?`).get(id) as InstallationRow | undefined) ?? null;
}
export function getInstallationForWorkspace(db: SqliteDb, workspaceId: string, libraryItemId: string): InstallationRow | null {
  return (db.prepare(`SELECT ${INST_COLS} FROM workspace_skill_installations WHERE workspace_id = ? AND library_item_id = ?`).get(workspaceId, libraryItemId) as InstallationRow | undefined) ?? null;
}
export function updateInstallation(db: SqliteDb, id: string, patch: { enabled?: number; runConfig?: string | null; authorizedResources?: string | null }): void {
  const sets: string[] = ['updated_at = ?']; const vals: unknown[] = [Date.now()];
  if (patch.enabled !== undefined) { sets.push('enabled = ?'); vals.push(patch.enabled); }
  if (patch.runConfig !== undefined) { sets.push('run_config = ?'); vals.push(patch.runConfig); }
  if (patch.authorizedResources !== undefined) { sets.push('authorized_resources = ?'); vals.push(patch.authorizedResources); }
  db.prepare(`UPDATE workspace_skill_installations SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
}
export function deleteInstallation(db: SqliteDb, id: string): void {
  db.prepare(`DELETE FROM workspace_skill_installations WHERE id = ?`).run(id);
}
