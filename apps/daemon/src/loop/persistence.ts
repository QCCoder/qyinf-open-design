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
