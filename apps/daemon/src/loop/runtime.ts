import type Database from 'better-sqlite3';
import type { Response } from 'express';
import { getWorkspace } from './persistence.js';

type SqliteDb = Database.Database;

/**
 * Shared guard for every workspace-scoped Loop route. On miss it writes a
 * 404 and returns null; the caller returns early. On hit it returns the row.
 * Phase 4 will add ownership checks here (single-operator until then).
 */
export function requireWorkspace(
  db: SqliteDb,
  workspaceId: string,
  res: Response,
) {
  const ws = getWorkspace(db, workspaceId);
  if (!ws) {
    res.status(404).json({ error: 'workspace not found' });
    return null;
  }
  return ws;
}
