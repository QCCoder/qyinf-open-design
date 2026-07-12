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
