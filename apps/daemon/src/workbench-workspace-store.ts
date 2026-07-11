import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type {
  WorkspaceCard,
  WorkspaceDetailResponse,
  WorkspaceHomeResponse,
  WorkspaceProjectCard,
  WorkspaceTeamBucket,
} from '@open-design/contracts';

type SqliteDb = Database.Database;

export type WorkspaceRole = 'owner' | 'member';

export type DeleteWorkspaceResult = 'deleted' | 'not_found' | 'forbidden' | 'not_empty';

export type RenameWorkspaceResult = 'renamed' | 'not_found' | 'forbidden';

export interface CreateWorkspaceInput {
  title: string;
  summary: string;
  ownerUserId: string;
  teamId: string | null;
}

export interface AddWorkspaceProjectInput {
  workspaceId: string;
  projectId: string;
  title: string;
  createdByUserId: string;
}

export interface WorkspaceRecord {
  id: string;
  title: string;
  summary: string;
  ownerUserId: string;
  teamId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface WorkbenchWorkspaceStore {
  createWorkspace(input: CreateWorkspaceInput): WorkspaceRecord;
  listWorkspaceHome(userId: string): WorkspaceHomeResponse;
  getWorkspaceDetail(workspaceId: string, userId: string): WorkspaceDetailResponse | null;
  addWorkspaceProject(input: AddWorkspaceProjectInput): WorkspaceProjectCard;
  listWorkspaceProjects(workspaceId: string, userId: string): WorkspaceProjectCard[];
  isWorkspaceMember(workspaceId: string, userId: string): boolean;
  hasProjectWorkspace(projectId: string): boolean;
  isProjectMember(projectId: string, userId: string): boolean;
  requireWorkspaceRole(workspaceId: string, userId: string, role: WorkspaceRole): boolean;
  deleteWorkspace(workspaceId: string, userId: string): Promise<DeleteWorkspaceResult>;
  renameWorkspace(workspaceId: string, userId: string, title: string): Promise<RenameWorkspaceResult>;
}

interface WorkspaceRow {
  id: string;
  title: string;
  summary: string;
  owner_user_id: string;
  team_id: string | null;
  created_at: number;
  updated_at: number;
}

interface MembershipRow {
  workspace_id: string;
  user_id: string;
  role: WorkspaceRole;
}

interface JoinedWorkspaceRow extends WorkspaceRow {
  member_role: WorkspaceRole;
  project_count: number;
}

interface WorkspaceProjectRow {
  workspace_id: string;
  project_id: string;
  title: string;
  created_by_user_id: string;
  created_at: number;
}

function rowToRecord(row: WorkspaceRow): WorkspaceRecord {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    ownerUserId: row.owner_user_id,
    teamId: row.team_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToCard(row: JoinedWorkspaceRow, ownerKind: 'mine' | 'team'): WorkspaceCard {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    ownerKind,
    teamId: row.team_id,
    role: row.member_role,
    projectCount: row.project_count,
  };
}

function projectRowToCard(row: WorkspaceProjectRow): WorkspaceProjectCard {
  return {
    workspaceId: row.workspace_id,
    projectId: row.project_id,
    title: row.title,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
  };
}

function ensureWorkspaceSchema(db: SqliteDb) {
  const columns = db.prepare('PRAGMA table_info(wb_workspaces)').all() as Array<{
    name: string;
    notnull: number;
  }>;
  const hasWorkspaceTable = columns.length > 0;
  const hasLegacyProjectId = columns.some((column) => column.name === 'project_id');
  if (hasWorkspaceTable && hasLegacyProjectId) {
    db.exec(`
      ALTER TABLE wb_workspaces RENAME TO wb_workspaces_legacy_project;

      CREATE TABLE wb_workspaces (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        owner_user_id TEXT NOT NULL,
        team_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      INSERT INTO wb_workspaces (id, title, summary, owner_user_id, team_id, created_at, updated_at)
      SELECT id, title, summary, owner_user_id, team_id, created_at, updated_at
      FROM wb_workspaces_legacy_project;
    `);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS wb_workspaces (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      owner_user_id TEXT NOT NULL,
      team_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wb_workspace_projects (
      workspace_id TEXT NOT NULL,
      project_id TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      created_by_user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (workspace_id, project_id)
    );
  `);

  if (hasWorkspaceTable && hasLegacyProjectId) {
    db.exec(`
      INSERT OR IGNORE INTO wb_workspace_projects
        (workspace_id, project_id, title, created_by_user_id, created_at)
      SELECT id, project_id, title, owner_user_id, created_at
      FROM wb_workspaces_legacy_project
      WHERE project_id IS NOT NULL AND project_id != '';

      DROP TABLE wb_workspaces_legacy_project;
    `);
  }
}

function openWorkbenchWorkspaceDb(dataDir: string): SqliteDb {
  mkdirSync(dataDir, { recursive: true });
  const db = new Database(join(dataDir, 'workbench-workspace.sqlite'));
  db.pragma('journal_mode = WAL');
  ensureWorkspaceSchema(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS wb_workspace_members (
      workspace_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (workspace_id, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_wb_workspace_members_user ON wb_workspace_members (user_id);
    CREATE INDEX IF NOT EXISTS idx_wb_workspace_projects_workspace
      ON wb_workspace_projects (workspace_id);
    CREATE INDEX IF NOT EXISTS idx_wb_workspace_projects_project
      ON wb_workspace_projects (project_id);
  `);
  return db;
}

export function createWorkbenchWorkspaceStore(opts: { dataDir: string }): WorkbenchWorkspaceStore {
  const db = openWorkbenchWorkspaceDb(opts.dataDir);

  return {
    createWorkspace(input) {
      const now = Date.now();
      const id = randomUUID();
      const insertWorkspace = db.transaction(() => {
        db.prepare(
          `INSERT INTO wb_workspaces
             (id, title, summary, owner_user_id, team_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          id,
          input.title,
          input.summary,
          input.ownerUserId,
          input.teamId,
          now,
          now,
        );
        db.prepare(
          `INSERT INTO wb_workspace_members (workspace_id, user_id, role, created_at)
           VALUES (?, ?, 'owner', ?)`,
        ).run(id, input.ownerUserId, now);
        return id;
      });
      const workspaceId = insertWorkspace();
      const row = db
        .prepare(
          `SELECT id, title, summary, owner_user_id, team_id, created_at, updated_at
             FROM wb_workspaces
            WHERE id = ?`,
        )
        .get(workspaceId) as WorkspaceRow;
      return rowToRecord(row);
    },

    getWorkspaceDetail(workspaceId, userId) {
      const workspace = db
        .prepare(
          `SELECT w.id, w.title, w.summary, w.owner_user_id, w.team_id,
                  w.created_at, w.updated_at, m.role AS member_role,
                  COUNT(p.project_id) AS project_count
             FROM wb_workspaces w
             JOIN wb_workspace_members m ON m.workspace_id = w.id
             LEFT JOIN wb_workspace_projects p ON p.workspace_id = w.id
            WHERE w.id = ? AND m.user_id = ?
            GROUP BY w.id`,
        )
        .get(workspaceId, userId) as JoinedWorkspaceRow | undefined;
      if (!workspace) return null;
      return {
        workspace: rowToCard(workspace, workspace.owner_user_id === userId && workspace.team_id === null ? 'mine' : 'team'),
        projects: this.listWorkspaceProjects(workspaceId, userId),
      };
    },

    addWorkspaceProject(input) {
      const now = Date.now();
      db.prepare(
        `INSERT INTO wb_workspace_projects
           (workspace_id, project_id, title, created_by_user_id, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(input.workspaceId, input.projectId, input.title, input.createdByUserId, now);
      return {
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        title: input.title,
        createdByUserId: input.createdByUserId,
        createdAt: now,
      };
    },

    listWorkspaceProjects(workspaceId, userId) {
      if (!this.isWorkspaceMember(workspaceId, userId)) return [];
      const rows = db
        .prepare(
          `SELECT workspace_id, project_id, title, created_by_user_id, created_at
             FROM wb_workspace_projects
            WHERE workspace_id = ?
            ORDER BY created_at ASC`,
        )
        .all(workspaceId) as WorkspaceProjectRow[];
      return rows.map(projectRowToCard);
    },

    listWorkspaceHome(userId) {
      // Only workspaces the user has actually joined (via wb_workspace_members) are visible.
      const joined = db
        .prepare(
          `SELECT w.id, w.title, w.summary, w.owner_user_id, w.team_id,
                  w.created_at, w.updated_at, m.role AS member_role,
                  COUNT(p.project_id) AS project_count
             FROM wb_workspaces w
             JOIN wb_workspace_members m ON m.workspace_id = w.id
             LEFT JOIN wb_workspace_projects p ON p.workspace_id = w.id
            WHERE m.user_id = ?
            GROUP BY w.id
            ORDER BY w.created_at ASC`,
        )
        .all(userId) as JoinedWorkspaceRow[];

      const mine: WorkspaceCard[] = [];
      // Phase one: teams are optional grouping. We bucket joined workspaces that carry a
      // team_id by that team_id. The bucket display name is resolved by the route layer
      // (which has access to wb_teams via the auth store); here we keep the team id as the
      // name so the structure is stable while teams remain best-effort.
      const teamBuckets = new Map<string, WorkspaceTeamBucket>();

      for (const row of joined) {
        if (row.owner_user_id === userId && row.team_id === null) {
          mine.push(rowToCard(row, 'mine'));
          continue;
        }
        const teamId = row.team_id ?? `shared-${row.id}`;
        let bucket = teamBuckets.get(teamId);
        if (!bucket) {
          bucket = {
            id: teamId,
            name: teamId,
            role: row.member_role,
            workspaces: [],
          };
          teamBuckets.set(teamId, bucket);
        }
        bucket.workspaces.push(rowToCard(row, 'team'));
      }

      return { mine, teams: [...teamBuckets.values()] };
    },

    isWorkspaceMember(workspaceId, userId) {
      const row = db
        .prepare('SELECT 1 FROM wb_workspace_members WHERE workspace_id = ? AND user_id = ?')
        .get(workspaceId, userId) as { 1: number } | undefined;
      return Boolean(row);
    },

    hasProjectWorkspace(projectId) {
      const row = db
        .prepare('SELECT 1 FROM wb_workspace_projects WHERE project_id = ?')
        .get(projectId) as { 1: number } | undefined;
      return Boolean(row);
    },

    isProjectMember(projectId, userId) {
      const row = db
        .prepare(
          `SELECT 1
             FROM wb_workspace_members m
             JOIN wb_workspace_projects p ON p.workspace_id = m.workspace_id
            WHERE p.project_id = ? AND m.user_id = ?`,
        )
        .get(projectId, userId) as { 1: number } | undefined;
      return Boolean(row);
    },

    requireWorkspaceRole(workspaceId, userId, role) {
      const row = db
        .prepare(
          'SELECT role FROM wb_workspace_members WHERE workspace_id = ? AND user_id = ?',
        )
        .get(workspaceId, userId) as MembershipRow | undefined;
      if (!row) return false;
      if (role === 'owner') return row.role === 'owner';
      // 'member' role requirement is satisfied by any membership.
      return row.role === 'owner' || row.role === 'member';
    },

    async deleteWorkspace(workspaceId, userId) {
      // First check if workspace exists
      const workspace = db
        .prepare('SELECT owner_user_id FROM wb_workspaces WHERE id = ?')
        .get(workspaceId) as { owner_user_id: string } | undefined;
      if (!workspace) return 'not_found';

      // Only the creator/owner can delete
      if (workspace.owner_user_id !== userId) return 'forbidden';

      // Check if workspace contains any projects
      const projectCount = db
        .prepare('SELECT COUNT(*) AS count FROM wb_workspace_projects WHERE workspace_id = ?')
        .get(workspaceId) as { count: number };
      if (projectCount.count > 0) return 'not_empty';

      // Delete workspace members first (foreign key dependency)
      db.prepare('DELETE FROM wb_workspace_members WHERE workspace_id = ?').run(workspaceId);

      // Delete the workspace itself
      db.prepare('DELETE FROM wb_workspaces WHERE id = ?').run(workspaceId);

      return 'deleted';
    },

    async renameWorkspace(workspaceId, userId, title) {
      const trimmedTitle = title.trim();
      const workspace = db
        .prepare('SELECT owner_user_id FROM wb_workspaces WHERE id = ?')
        .get(workspaceId) as { owner_user_id: string } | undefined;
      if (!workspace) return 'not_found';
      if (workspace.owner_user_id !== userId) return 'forbidden';

      db.prepare(
        `UPDATE wb_workspaces SET title = ?, updated_at = ? WHERE id = ?`,
      ).run(trimmedTitle, Date.now(), workspaceId);
      return 'renamed';
    },
  };
}
