import type Database from 'better-sqlite3';
import type { Express } from 'express';
import { registerAuditRoutes } from './audit.js';
import { registerWorkspaceRoutes } from './workspace-routes.js';

type SqliteDb = Database.Database;

export interface LoopRouteDeps {
  db: SqliteDb;
}

/**
 * Single registration point for the whole Loop Agent domain. Later slices
 * (repo binding, skill install, backlog, analysis, review) add their
 * registrars here — server.ts only calls this once.
 */
export function registerLoopRoutes(app: Express, deps: LoopRouteDeps): void {
  registerWorkspaceRoutes(app, deps);
  registerAuditRoutes(app, deps);
}
