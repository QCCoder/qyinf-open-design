import type Database from 'better-sqlite3';
import type { Express } from 'express';
import { registerAuditRoutes } from './audit.js';
import { registerBacklogRoutes } from './backlog-routes.js';
import { registerExecutionRoutes } from './execution-routes.js';
import { registerRepoRoutes } from './repo-routes.js';
import { registerResourceRoutes } from './resource-routes.js';
import { registerReviewRoutes } from './review-routes.js';
import { registerSkillPluginRoutes } from './skill-plugin-routes.js';
import { registerSkillInstallationRoutes } from './skill-installation-routes.js';
import { registerWorkspaceRoutes } from './workspace-routes.js';

type SqliteDb = Database.Database;

export interface LoopRouteDeps {
  db: SqliteDb;
  dataDir: string;
  skillsRoots: readonly string[];
}

/**
 * Single registration point for the whole Loop Agent domain. Later slices
 * (skill install, backlog, analysis, review) add their registrars here —
 * server.ts only calls this once.
 */
export function registerLoopRoutes(app: Express, deps: LoopRouteDeps): void {
  registerWorkspaceRoutes(app, { db: deps.db });
  registerAuditRoutes(app, { db: deps.db });
  registerRepoRoutes(app, { db: deps.db, dataDir: deps.dataDir });
  registerResourceRoutes(app, { db: deps.db, dataDir: deps.dataDir });
  registerSkillPluginRoutes(app, { db: deps.db, skillsRoots: deps.skillsRoots });
  registerSkillInstallationRoutes(app, { db: deps.db });
  registerBacklogRoutes(app, { db: deps.db, dataDir: deps.dataDir });
  registerReviewRoutes(app, { db: deps.db });
  registerExecutionRoutes(app, { db: deps.db, dataDir: deps.dataDir });
}
