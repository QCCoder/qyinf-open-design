import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import type {
  WorkspaceCapabilityBinding,
  WorkspaceCapabilityType,
  WorkspaceResource,
  WorkspaceResourceSourceType,
  WorkspaceResourceStatus,
} from '@open-design/contracts';

type SqliteDb = Database.Database;

/** Add a column to an existing table idempotently. SQLite has no
 *  ADD COLUMN IF NOT EXISTS before 3.35; PRAGMA table_info is the safe guard
 *  that also keeps fresh DBs (created with the column already present) clean. */
function ensureColumn(db: SqliteDb, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (cols.some((c) => c.name === column)) return;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
}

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
      base_branch TEXT NOT NULL DEFAULT 'master',
      push_remote TEXT NOT NULL DEFAULT 'origin',
      sync_status TEXT NOT NULL DEFAULT 'idle',
      sync_error TEXT,
      last_synced_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_workspace_repositories_workspace
      ON workspace_repositories (workspace_id);

    CREATE TABLE IF NOT EXISTS workspace_capability_bindings (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      capability_type TEXT NOT NULL,
      capability_id TEXT NOT NULL,
      version_id TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      UNIQUE(workspace_id, capability_type, capability_id)
    );
    CREATE INDEX IF NOT EXISTS idx_workspace_capability_bindings_workspace
      ON workspace_capability_bindings (workspace_id, capability_type);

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

    CREATE TABLE IF NOT EXISTS backlog_requirements (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      content TEXT NOT NULL,
      source TEXT,
      priority TEXT,
      trigger_mode TEXT NOT NULL DEFAULT 'manual',   -- auto | manual
      status TEXT NOT NULL DEFAULT 'draft',
      idempotency_key TEXT,
      closed_at INTEGER,
      closed_reason TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_backlog_workspace ON backlog_requirements (workspace_id);

    CREATE TABLE IF NOT EXISTS analysis_runs (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      requirement_id TEXT NOT NULL,
      agent_id TEXT,
      status TEXT NOT NULL,             -- running | succeeded | failed
      raw_text TEXT,
      error_message TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS design_plans (
      id TEXT PRIMARY KEY,
      requirement_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      scope_json TEXT NOT NULL,
      dependencies_json TEXT NOT NULL,
      risks_json TEXT NOT NULL,
      acceptance_json TEXT NOT NULL,
      source_run_id TEXT,
      plan_status TEXT NOT NULL DEFAULT 'draft',   -- draft|superseded|approved|rejected|changes_requested
      created_at INTEGER NOT NULL,
      UNIQUE(requirement_id, version)
    );
    CREATE INDEX IF NOT EXISTS idx_design_plans_requirement ON design_plans (requirement_id);

    CREATE TABLE IF NOT EXISTS approval_records (
      id TEXT PRIMARY KEY,
      design_plan_id TEXT NOT NULL,
      decision TEXT NOT NULL,            -- approve | changes_requested | reject
      decider TEXT NOT NULL DEFAULT 'local',
      decider_user_id TEXT,
      opinion TEXT,
      reviewed_version INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_approval_plan ON approval_records (design_plan_id);

    CREATE TABLE IF NOT EXISTS execution_tasks (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      requirement_id TEXT NOT NULL,
      design_plan_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      branch_name TEXT,
      agent_runtime TEXT,
      summary TEXT,
      failure_reason TEXT,
      created_at INTEGER NOT NULL,
      started_at INTEGER,
      completed_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_execution_tasks_workspace
      ON execution_tasks (workspace_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS execution_repository_runs (
      id TEXT PRIMARY KEY,
      execution_task_id TEXT NOT NULL,
      repository_id TEXT NOT NULL,
      base_branch TEXT NOT NULL,
      push_remote TEXT NOT NULL,
      worktree_path TEXT,
      branch_name TEXT,
      base_revision TEXT,
      head_revision TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      commit_sha TEXT,
      pushed_ref TEXT,
      failure_reason TEXT,
      created_at INTEGER NOT NULL,
      completed_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_exec_repo_runs_task ON execution_repository_runs (execution_task_id);

    CREATE TABLE IF NOT EXISTS execution_validation_runs (
      id TEXT PRIMARY KEY,
      execution_task_id TEXT NOT NULL,
      repository_run_id TEXT NOT NULL,
      command TEXT NOT NULL,
      argv_json TEXT NOT NULL,
      cwd TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      exit_code INTEGER,
      stdout_excerpt TEXT,
      stderr_excerpt TEXT,
      started_at INTEGER,
      completed_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_exec_validation_task ON execution_validation_runs (execution_task_id);

    CREATE TABLE IF NOT EXISTS execution_events (
      id TEXT PRIMARY KEY,
      execution_task_id TEXT NOT NULL,
      repository_run_id TEXT,
      event_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_execution_events_task ON execution_events (execution_task_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS workspace_resources (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      purpose TEXT NOT NULL,            -- design_brand | other (code/knowledge live in workspace_repositories)
      source_type TEXT NOT NULL,        -- git | local
      source_ref TEXT NOT NULL,
      display_name TEXT,
      status TEXT NOT NULL DEFAULT 'ok',
      error TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_workspace_resources_workspace
      ON workspace_resources (workspace_id);
  `);

  // Execution-config columns on workspace_repositories: fresh DBs get them from
  // the CREATE TABLE above; existing DBs are upgraded idempotently here.
  ensureColumn(db, 'workspace_repositories', 'base_branch', "TEXT NOT NULL DEFAULT 'master'");
  ensureColumn(db, 'workspace_repositories', 'push_remote', "TEXT NOT NULL DEFAULT 'origin'");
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

export function ensureMainWorkspace(db: SqliteDb): WorkspaceRow {
  const existing = listWorkspaces(db)[0];
  if (existing) return existing;
  return insertWorkspace(db, {
    name: 'Main Workspace',
    storagePath: 'workspaces/main',
  });
}

interface UpsertWorkspaceCapabilityBindingInput {
  workspaceId: string;
  capabilityType: WorkspaceCapabilityType;
  capabilityId: string;
  versionId?: string | null;
}

function mapCapabilityBinding(row: Record<string, unknown>): WorkspaceCapabilityBinding {
  return {
    id: String(row.id),
    workspaceId: String(row.workspaceId),
    capabilityType: row.capabilityType as WorkspaceCapabilityType,
    capabilityId: String(row.capabilityId),
    versionId: row.versionId == null ? null : String(row.versionId),
    enabled: Boolean(row.enabled),
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  };
}

export function upsertWorkspaceCapabilityBinding(
  db: SqliteDb,
  input: UpsertWorkspaceCapabilityBindingInput,
): WorkspaceCapabilityBinding {
  const now = Date.now();
  const id = randomUUID();
  db.prepare(`
    INSERT INTO workspace_capability_bindings
      (id, workspace_id, capability_type, capability_id, version_id, enabled, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    ON CONFLICT(workspace_id, capability_type, capability_id)
    DO UPDATE SET
      version_id = excluded.version_id,
      enabled = 1,
      updated_at = excluded.updated_at
  `).run(
    id,
    input.workspaceId,
    input.capabilityType,
    input.capabilityId,
    input.versionId ?? null,
    now,
    now,
  );
  const row = db.prepare(`
    SELECT
      id,
      workspace_id AS workspaceId,
      capability_type AS capabilityType,
      capability_id AS capabilityId,
      version_id AS versionId,
      enabled,
      created_at AS createdAt,
      updated_at AS updatedAt
    FROM workspace_capability_bindings
    WHERE workspace_id = ? AND capability_type = ? AND capability_id = ?
  `).get(input.workspaceId, input.capabilityType, input.capabilityId) as Record<string, unknown>;
  return mapCapabilityBinding(row);
}

export function listWorkspaceCapabilityBindings(
  db: SqliteDb,
  workspaceId: string,
  capabilityType?: WorkspaceCapabilityType,
): WorkspaceCapabilityBinding[] {
  const sql = capabilityType
    ? `SELECT id, workspace_id AS workspaceId, capability_type AS capabilityType,
              capability_id AS capabilityId, version_id AS versionId, enabled,
              created_at AS createdAt, updated_at AS updatedAt
         FROM workspace_capability_bindings
        WHERE workspace_id = ? AND capability_type = ?
        ORDER BY created_at ASC`
    : `SELECT id, workspace_id AS workspaceId, capability_type AS capabilityType,
              capability_id AS capabilityId, version_id AS versionId, enabled,
              created_at AS createdAt, updated_at AS updatedAt
         FROM workspace_capability_bindings
        WHERE workspace_id = ?
        ORDER BY created_at ASC`;
  const rows = capabilityType
    ? db.prepare(sql).all(workspaceId, capabilityType)
    : db.prepare(sql).all(workspaceId);
  return (rows as Record<string, unknown>[]).map(mapCapabilityBinding);
}

export interface RepoRow {
  id: string;
  workspaceId: string;
  kind: 'code' | 'knowledge';
  sourceType: 'git' | 'local';
  sourceRef: string;
  authScope: unknown | null;
  localRoot: string;
  baseBranch: string;
  pushRemote: string;
  syncStatus: 'idle' | 'syncing' | 'ok' | 'error';
  syncError: string | null;
  lastSyncedAt: number | null;
  createdAt: number;
}

const REPO_COLS = `
  id, workspace_id AS workspaceId, kind, source_type AS sourceType,
  source_ref AS sourceRef, auth_scope AS authScope, local_root AS localRoot,
  base_branch AS baseBranch, push_remote AS pushRemote,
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
  baseBranch?: string;
  pushRemote?: string;
}

export function insertRepo(db: SqliteDb, input: InsertRepoInput): RepoRow {
  const createdAt = Date.now();
  db.prepare(
    `INSERT INTO workspace_repositories
      (id, workspace_id, kind, source_type, source_ref, auth_scope, local_root,
       base_branch, push_remote, sync_status, created_at)
     VALUES (@id, @workspace_id, @kind, @source_type, @source_ref, @auth_scope, @local_root,
       @base_branch, @push_remote, 'idle', @created_at)`,
  ).run({
    id: input.id,
    workspace_id: input.workspaceId,
    kind: input.kind,
    source_type: input.sourceType,
    source_ref: input.sourceRef,
    auth_scope: input.authScope,
    local_root: input.localRoot,
    base_branch: input.baseBranch ?? 'master',
    push_remote: input.pushRemote ?? 'origin',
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

export function updateRepoExecConfig(
  db: SqliteDb,
  id: string,
  patch: { baseBranch?: string; pushRemote?: string },
): void {
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (patch.baseBranch !== undefined) { sets.push('base_branch = ?'); vals.push(patch.baseBranch); }
  if (patch.pushRemote !== undefined) { sets.push('push_remote = ?'); vals.push(patch.pushRemote); }
  if (sets.length === 0) return;
  db.prepare(`UPDATE workspace_repositories SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
}

export function deleteRepo(db: SqliteDb, id: string): void {
  db.prepare(`DELETE FROM workspace_repositories WHERE id = ?`).run(id);
}

// ---------- light workspace resources (design_brand | other) ----------
//
// `code` and `knowledge` resources are persisted as Repository Bindings
// (workspace_repositories) and projected into the unified view below. Only
// `design_brand` and `other` — which capture intent + source without invoking
// the legacy OD design-system importer — are stored here as light records.

export interface WorkspaceResourceRow {
  id: string;
  workspaceId: string;
  purpose: 'design_brand' | 'other';
  sourceType: WorkspaceResourceSourceType;
  sourceRef: string;
  displayName: string | null;
  status: WorkspaceResourceStatus;
  error: string | null;
  createdAt: number;
}

const RESOURCE_COLS = `
  id, workspace_id AS workspaceId, purpose, source_type AS sourceType,
  source_ref AS sourceRef, display_name AS displayName, status, error,
  created_at AS createdAt
`;

export function insertWorkspaceResource(
  db: SqliteDb,
  input: {
    id: string;
    workspaceId: string;
    purpose: 'design_brand' | 'other';
    sourceType: WorkspaceResourceSourceType;
    sourceRef: string;
    displayName: string | null;
  },
): WorkspaceResourceRow {
  const createdAt = Date.now();
  db.prepare(
    `INSERT INTO workspace_resources
      (id, workspace_id, purpose, source_type, source_ref, display_name, status, error, created_at)
     VALUES (@id, @workspace_id, @purpose, @source_type, @source_ref, @display_name, 'ok', NULL, @created_at)`,
  ).run({
    id: input.id,
    workspace_id: input.workspaceId,
    purpose: input.purpose,
    source_type: input.sourceType,
    source_ref: input.sourceRef,
    display_name: input.displayName,
    created_at: createdAt,
  });
  return getWorkspaceResource(db, input.workspaceId, input.id)!;
}

export function getWorkspaceResource(db: SqliteDb, workspaceId: string, id: string): WorkspaceResourceRow | null {
  return (
    (db
      .prepare(`SELECT ${RESOURCE_COLS} FROM workspace_resources WHERE workspace_id = ? AND id = ?`)
      .get(workspaceId, id) as WorkspaceResourceRow | undefined) ?? null
  );
}

export function listWorkspaceResources(db: SqliteDb, workspaceId: string): WorkspaceResourceRow[] {
  return db
    .prepare(`SELECT ${RESOURCE_COLS} FROM workspace_resources WHERE workspace_id = ? ORDER BY created_at ASC, id ASC`)
    .all(workspaceId) as WorkspaceResourceRow[];
}

export function deleteWorkspaceResource(db: SqliteDb, workspaceId: string, id: string): WorkspaceResourceRow | null {
  const existing = getWorkspaceResource(db, workspaceId, id);
  if (!existing) return null;
  db.prepare(`DELETE FROM workspace_resources WHERE workspace_id = ? AND id = ?`).run(workspaceId, id);
  return existing;
}

/** Project a Repository Binding row into the unified Workspace Resource shape. */
export function repoToWorkspaceResource(repo: RepoRow): WorkspaceResource {
  return {
    id: `repo:${repo.id}`,
    workspaceId: repo.workspaceId,
    purpose: repo.kind,
    sourceType: repo.sourceType,
    sourceRef: repo.sourceRef,
    displayName: null,
    repositoryId: repo.id,
    localRoot: repo.localRoot,
    status: repo.syncStatus,
    error: repo.syncError,
    createdAt: repo.createdAt,
  };
}

/** Project a light resource row into the unified Workspace Resource shape. */
export function lightResourceRowToWorkspaceResource(row: WorkspaceResourceRow): WorkspaceResource {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    purpose: row.purpose,
    sourceType: row.sourceType,
    sourceRef: row.sourceRef,
    displayName: row.displayName,
    repositoryId: null,
    localRoot: null,
    status: row.status,
    error: row.error,
    createdAt: row.createdAt,
  };
}

/**
 * Unified Workspace Resource view for a workspace: repo-backed code/knowledge
 * bindings plus light design_brand/other records, ordered oldest-first. The
 * Overview and resource list endpoints consume this so they never branch on
 * the underlying storage.
 */
export function listUnifiedWorkspaceResources(db: SqliteDb, workspaceId: string): WorkspaceResource[] {
  const repoResources = listRepos(db, workspaceId).map(repoToWorkspaceResource);
  const lightResources = listWorkspaceResources(db, workspaceId).map(lightResourceRowToWorkspaceResource);
  return [...repoResources, ...lightResources].sort(
    (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
  );
}

// ---------- overview aggregate helpers ----------

export function countRepos(db: SqliteDb, workspaceId: string): number {
  return (
    (db
      .prepare(`SELECT COUNT(*) AS n FROM workspace_repositories WHERE workspace_id = ?`)
      .get(workspaceId) as { n: number } | undefined)?.n ?? 0
  );
}

export function countInstallations(db: SqliteDb, workspaceId: string): number {
  return (
    (db
      .prepare(`SELECT COUNT(*) AS n FROM workspace_skill_installations WHERE workspace_id = ?`)
      .get(workspaceId) as { n: number } | undefined)?.n ?? 0
  );
}

export function summarizeBacklog(
  db: SqliteDb,
  workspaceId: string,
): { total: number; byStatus: Record<string, number> } {
  const rows = db
    .prepare(`SELECT status, COUNT(*) AS n FROM backlog_requirements WHERE workspace_id = ? GROUP BY status`)
    .all(workspaceId) as { status: string; n: number }[];
  const byStatus: Record<string, number> = {};
  let total = 0;
  for (const row of rows) {
    byStatus[row.status] = row.n;
    total += row.n;
  }
  return { total, byStatus };
}

/**
 * Requirements sitting at `design_ready` have a Design Plan awaiting human
 * review (Review Gate), so they are the workspace's pending review count.
 */
export function countPendingReviews(db: SqliteDb, workspaceId: string): number {
  return (
    (db
      .prepare(`SELECT COUNT(*) AS n FROM backlog_requirements WHERE workspace_id = ? AND status = 'design_ready'`)
      .get(workspaceId) as { n: number } | undefined)?.n ?? 0
  );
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

// ---------- backlog requirements / analysis runs / design plans ----------

export type BacklogStatus =
  | 'draft'
  | 'queued_for_analysis'
  | 'analyzing'
  | 'design_ready'
  | 'failed'
  | 'blocked'
  | 'approved_for_execution'
  | 'executing'
  | 'delivered'
  | 'closed';

const ALLOWED_TRANSITIONS: Record<BacklogStatus, readonly BacklogStatus[]> = {
  draft: ['queued_for_analysis', 'closed'],
  queued_for_analysis: ['analyzing', 'draft', 'closed'],
  analyzing: ['design_ready', 'failed', 'blocked', 'closed'],
  design_ready: ['queued_for_analysis', 'approved_for_execution', 'closed'],
  failed: ['queued_for_analysis', 'closed'],
  blocked: ['queued_for_analysis', 'closed'],
  approved_for_execution: ['executing', 'closed'],
  executing: ['delivered', 'failed', 'blocked', 'closed'],
  delivered: ['closed'],
  closed: [],
};

export interface RequirementRow {
  id: string;
  workspaceId: string;
  content: string;
  source: string | null;
  priority: string | null;
  triggerMode: 'auto' | 'manual';
  status: BacklogStatus;
  idempotencyKey: string | null;
  closedAt: number | null;
  closedReason: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface AnalysisRunRow {
  id: string;
  workspaceId: string;
  requirementId: string;
  agentId: string | null;
  status: 'running' | 'succeeded' | 'failed';
  rawText: string | null;
  errorMessage: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface DesignPlanRow {
  id: string;
  requirementId: string;
  version: number;
  scopeJson: string;
  dependenciesJson: string;
  risksJson: string;
  acceptanceJson: string;
  sourceRunId: string | null;
  planStatus: 'draft' | 'superseded' | 'approved' | 'rejected' | 'changes_requested';
  createdAt: number;
}

const REQ_COLS = `id, workspace_id AS workspaceId, content, source, priority,
  trigger_mode AS triggerMode, status, idempotency_key AS idempotencyKey,
  closed_at AS closedAt, closed_reason AS closedReason,
  created_at AS createdAt, updated_at AS updatedAt`;
const AR_COLS = `id, workspace_id AS workspaceId, requirement_id AS requirementId,
  agent_id AS agentId, status, raw_text AS rawText, error_message AS errorMessage,
  created_at AS createdAt, updated_at AS updatedAt`;
const DP_COLS = `id, requirement_id AS requirementId, version, scope_json AS scopeJson,
  dependencies_json AS dependenciesJson, risks_json AS risksJson,
  acceptance_json AS acceptanceJson, source_run_id AS sourceRunId,
  plan_status AS planStatus, created_at AS createdAt`;

export function insertRequirement(
  db: SqliteDb,
  input: { id: string; workspaceId: string; content: string; source: string | null; priority: string | null; triggerMode: 'auto' | 'manual'; idempotencyKey?: string | null },
): RequirementRow {
  const now = Date.now();
  db.prepare(
    `INSERT INTO backlog_requirements
      (id, workspace_id, content, source, priority, trigger_mode, status, idempotency_key, closed_at, closed_reason, created_at, updated_at)
     VALUES (@id, @workspace_id, @content, @source, @priority, @trigger_mode, 'draft', @idempotency_key, NULL, NULL, @now, @now)`,
  ).run({
    id: input.id,
    workspace_id: input.workspaceId,
    content: input.content,
    source: input.source,
    priority: input.priority,
    trigger_mode: input.triggerMode,
    idempotency_key: input.idempotencyKey ?? null,
    now,
  });
  return getRequirement(db, input.id)!;
}

export function listRequirements(db: SqliteDb, workspaceId: string): RequirementRow[] {
  return db
    .prepare(`SELECT ${REQ_COLS} FROM backlog_requirements WHERE workspace_id = ? ORDER BY created_at ASC, id ASC`)
    .all(workspaceId) as RequirementRow[];
}

export function getRequirement(db: SqliteDb, id: string): RequirementRow | null {
  return (db.prepare(`SELECT ${REQ_COLS} FROM backlog_requirements WHERE id = ?`).get(id) as RequirementRow | undefined) ?? null;
}

export function getRequirementForWorkspace(db: SqliteDb, workspaceId: string, id: string): RequirementRow | null {
  return (db
    .prepare(`SELECT ${REQ_COLS} FROM backlog_requirements WHERE id = ? AND workspace_id = ?`)
    .get(id, workspaceId) as RequirementRow | undefined) ?? null;
}

export function updateRequirementStatus(db: SqliteDb, id: string, status: BacklogStatus): void {
  db.prepare(`UPDATE backlog_requirements SET status = ?, updated_at = ? WHERE id = ?`).run(status, Date.now(), id);
}

export function setRequirementClosed(db: SqliteDb, id: string, reason: string | null): void {
  db.prepare(
    `UPDATE backlog_requirements SET status = 'closed', closed_at = ?, closed_reason = ?, updated_at = ? WHERE id = ?`,
  ).run(Date.now(), reason, Date.now(), id);
}

export function updateRequirementContent(
  db: SqliteDb,
  id: string,
  patch: { content?: string; priority?: string | null; triggerMode?: 'auto' | 'manual' },
): void {
  const sets: string[] = ['updated_at = ?']; const vals: unknown[] = [Date.now()];
  if (patch.content !== undefined) { sets.push('content = ?'); vals.push(patch.content); }
  if (patch.priority !== undefined) { sets.push('priority = ?'); vals.push(patch.priority); }
  if (patch.triggerMode !== undefined) { sets.push('trigger_mode = ?'); vals.push(patch.triggerMode); }
  db.prepare(`UPDATE backlog_requirements SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
}

export function transitionRequirement(
  db: SqliteDb,
  id: string,
  to: BacklogStatus,
  opts: { from?: BacklogStatus } = {},
): RequirementRow {
  const row = getRequirement(db, id);
  if (!row) throw new Error('requirement not found');
  const from = row.status as BacklogStatus;
  if (opts.from && opts.from !== from) throw new Error(`expected status ${opts.from}, was ${from}`);
  const allowed = ALLOWED_TRANSITIONS[from] ?? [];
  if (!allowed.includes(to)) throw new Error(`invalid transition ${from} -> ${to}`);
  updateRequirementStatus(db, id, to);
  return getRequirement(db, id)!;
}

export function insertAnalysisRun(
  db: SqliteDb,
  input: { id: string; workspaceId: string; requirementId: string; agentId: string | null; status: 'running' | 'succeeded' | 'failed'; rawText: string | null; errorMessage?: string | null },
): AnalysisRunRow {
  const now = Date.now();
  db.prepare(
    `INSERT INTO analysis_runs
      (id, workspace_id, requirement_id, agent_id, status, raw_text, error_message, created_at, updated_at)
     VALUES (@id, @workspace_id, @requirement_id, @agent_id, @status, @raw_text, @error_message, @now, @now)`,
  ).run({
    id: input.id,
    workspace_id: input.workspaceId,
    requirement_id: input.requirementId,
    agent_id: input.agentId,
    status: input.status,
    raw_text: input.rawText,
    error_message: input.errorMessage ?? null,
    now,
  });
  return (db.prepare(`SELECT ${AR_COLS} FROM analysis_runs WHERE id = ?`).get(input.id) as AnalysisRunRow | undefined)!;
}

export function setAnalysisRunStatus(
  db: SqliteDb,
  id: string,
  status: 'running' | 'succeeded' | 'failed',
  patch: { rawText?: string | null; errorMessage?: string | null } = {},
): void {
  const sets: string[] = ['status = ?', 'updated_at = ?']; const vals: unknown[] = [status, Date.now()];
  if (patch.rawText !== undefined) { sets.push('raw_text = ?'); vals.push(patch.rawText); }
  if (patch.errorMessage !== undefined) { sets.push('error_message = ?'); vals.push(patch.errorMessage); }
  db.prepare(`UPDATE analysis_runs SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
}

export function insertDesignPlan(
  db: SqliteDb,
  input: { id: string; requirementId: string; version: number; scopeJson: string; dependenciesJson: string; risksJson: string; acceptanceJson: string; sourceRunId: string | null },
): DesignPlanRow {
  const createdAt = Date.now();
  db.prepare(
    `INSERT INTO design_plans
      (id, requirement_id, version, scope_json, dependencies_json, risks_json, acceptance_json, source_run_id, plan_status, created_at)
     VALUES (@id, @requirement_id, @version, @scope_json, @dependencies_json, @risks_json, @acceptance_json, @source_run_id, 'draft', @created_at)`,
  ).run({
    id: input.id,
    requirement_id: input.requirementId,
    version: input.version,
    scope_json: input.scopeJson,
    dependencies_json: input.dependenciesJson,
    risks_json: input.risksJson,
    acceptance_json: input.acceptanceJson,
    source_run_id: input.sourceRunId,
    created_at: createdAt,
  });
  return getDesignPlan(db, input.id)!;
}

export function listDesignPlans(db: SqliteDb, requirementId: string): DesignPlanRow[] {
  return db
    .prepare(`SELECT ${DP_COLS} FROM design_plans WHERE requirement_id = ? ORDER BY version ASC, id ASC`)
    .all(requirementId) as DesignPlanRow[];
}

export function getDesignPlan(db: SqliteDb, id: string): DesignPlanRow | null {
  return (db.prepare(`SELECT ${DP_COLS} FROM design_plans WHERE id = ?`).get(id) as DesignPlanRow | undefined) ?? null;
}

export function getDesignPlanForRequirement(db: SqliteDb, requirementId: string, id: string): DesignPlanRow | null {
  return (db
    .prepare(`SELECT ${DP_COLS} FROM design_plans WHERE id = ? AND requirement_id = ?`)
    .get(id, requirementId) as DesignPlanRow | undefined) ?? null;
}

export function setDesignPlanStatus(
  db: SqliteDb,
  id: string,
  status: 'draft' | 'superseded' | 'approved' | 'rejected' | 'changes_requested',
): void {
  db.prepare(`UPDATE design_plans SET plan_status = ? WHERE id = ?`).run(status, id);
}

export function nextDesignPlanVersion(db: SqliteDb, requirementId: string): number {
  const row = db
    .prepare(`SELECT MAX(version) AS maxVersion FROM design_plans WHERE requirement_id = ?`)
    .get(requirementId) as { maxVersion: number | null } | undefined;
  return (row?.maxVersion ?? 0) + 1;
}

export function supersedePriorDesignPlans(db: SqliteDb, requirementId: string, exceptId: string): void {
  db.prepare(
    `UPDATE design_plans SET plan_status = 'superseded' WHERE requirement_id = ? AND id != ?`,
  ).run(requirementId, exceptId);
}

// ---------- approval records (review gate) ----------

export interface ApprovalRecordRow {
  id: string;
  designPlanId: string;
  decision: 'approve' | 'changes_requested' | 'reject';
  decider: string;
  deciderUserId: string | null;
  opinion: string | null;
  reviewedVersion: number;
  createdAt: number;
}

const APR_COLS = `id, design_plan_id AS designPlanId, decision, decider,
  decider_user_id AS deciderUserId, opinion, reviewed_version AS reviewedVersion,
  created_at AS createdAt`;

export function insertApprovalRecord(
  db: SqliteDb,
  input: { id: string; designPlanId: string; decision: 'approve' | 'changes_requested' | 'reject'; decider: string; deciderUserId?: string | null; opinion?: string | null; reviewedVersion: number },
): ApprovalRecordRow {
  const createdAt = Date.now();
  db.prepare(
    `INSERT INTO approval_records
      (id, design_plan_id, decision, decider, decider_user_id, opinion, reviewed_version, created_at)
     VALUES (@id, @design_plan_id, @decision, @decider, @decider_user_id, @opinion, @reviewed_version, @created_at)`,
  ).run({
    id: input.id,
    design_plan_id: input.designPlanId,
    decision: input.decision,
    decider: input.decider,
    decider_user_id: input.deciderUserId ?? null,
    opinion: input.opinion ?? null,
    reviewed_version: input.reviewedVersion,
    created_at: createdAt,
  });
  return (db.prepare(`SELECT ${APR_COLS} FROM approval_records WHERE id = ?`).get(input.id) as ApprovalRecordRow | undefined)!;
}

export function listApprovalRecords(db: SqliteDb, designPlanId: string): ApprovalRecordRow[] {
  return db
    .prepare(`SELECT ${APR_COLS} FROM approval_records WHERE design_plan_id = ? ORDER BY created_at ASC, id ASC`)
    .all(designPlanId) as ApprovalRecordRow[];
}

// ---------- execution tasks / repository runs / validation runs / events ----------

export interface ExecutionTaskRow {
  id: string; workspaceId: string; requirementId: string; designPlanId: string;
  status: 'queued' | 'preparing_worktrees' | 'running_agent' | 'validating' | 'committing' | 'pushing' | 'delivered' | 'failed' | 'blocked' | 'canceled';
  branchName: string | null; agentRuntime: string | null; summary: string | null; failureReason: string | null;
  createdAt: number; startedAt: number | null; completedAt: number | null;
}
export interface ExecutionRepositoryRunRow {
  id: string; executionTaskId: string; repositoryId: string; baseBranch: string; pushRemote: string;
  worktreePath: string | null; branchName: string | null; baseRevision: string | null; headRevision: string | null;
  status: 'pending' | 'preparing' | 'running' | 'validating' | 'committing' | 'pushing' | 'delivered' | 'failed' | 'blocked';
  commitSha: string | null; pushedRef: string | null; failureReason: string | null;
  createdAt: number; completedAt: number | null;
}
export interface ExecutionValidationRunRow {
  id: string; executionTaskId: string; repositoryRunId: string; command: string; argvJson: string; cwd: string;
  status: 'pending' | 'allowed' | 'rejected' | 'running' | 'passed' | 'failed';
  exitCode: number | null; stdoutExcerpt: string | null; stderrExcerpt: string | null;
  startedAt: number | null; completedAt: number | null;
}
export interface ExecutionEventRow {
  id: string; executionTaskId: string; repositoryRunId: string | null;
  eventType: 'execution_created' | 'worktree_preparing' | 'worktree_ready' | 'agent_started' | 'agent_completed' | 'validation_started' | 'validation_completed' | 'commit_created' | 'push_completed' | 'cleanup_completed' | 'execution_delivered' | 'execution_failed' | 'execution_blocked' | 'execution_canceled';
  payloadJson: string; createdAt: number;
}

const ET_COLS = `id, workspace_id AS workspaceId, requirement_id AS requirementId, design_plan_id AS designPlanId,
  status, branch_name AS branchName, agent_runtime AS agentRuntime, summary, failure_reason AS failureReason,
  created_at AS createdAt, started_at AS startedAt, completed_at AS completedAt`;
const ERR_COLS = `id, execution_task_id AS executionTaskId, repository_id AS repositoryId,
  base_branch AS baseBranch, push_remote AS pushRemote, worktree_path AS worktreePath,
  branch_name AS branchName, base_revision AS baseRevision, head_revision AS headRevision,
  status, commit_sha AS commitSha, pushed_ref AS pushedRef, failure_reason AS failureReason,
  created_at AS createdAt, completed_at AS completedAt`;
const EVR_COLS = `id, execution_task_id AS executionTaskId, repository_run_id AS repositoryRunId,
  command, argv_json AS argvJson, cwd, status, exit_code AS exitCode,
  stdout_excerpt AS stdoutExcerpt, stderr_excerpt AS stderrExcerpt,
  started_at AS startedAt, completed_at AS completedAt`;
const EE_COLS = `id, execution_task_id AS executionTaskId, repository_run_id AS repositoryRunId,
  event_type AS eventType, payload_json AS payloadJson, created_at AS createdAt`;

export function insertExecutionTask(
  db: SqliteDb,
  input: { id: string; workspaceId: string; requirementId: string; designPlanId: string; branchName?: string | null; agentRuntime?: string | null },
): ExecutionTaskRow {
  const createdAt = Date.now();
  db.prepare(
    `INSERT INTO execution_tasks (id, workspace_id, requirement_id, design_plan_id, status, branch_name, agent_runtime, summary, failure_reason, created_at, started_at, completed_at)
     VALUES (@id, @workspace_id, @requirement_id, @design_plan_id, 'queued', @branch_name, @agent_runtime, NULL, NULL, @created_at, NULL, NULL)`,
  ).run({
    id: input.id, workspace_id: input.workspaceId, requirement_id: input.requirementId,
    design_plan_id: input.designPlanId, branch_name: input.branchName ?? null,
    agent_runtime: input.agentRuntime ?? null, created_at: createdAt,
  });
  return getExecutionTask(db, input.id)!;
}

export function getExecutionTask(db: SqliteDb, id: string): ExecutionTaskRow | null {
  return (db.prepare(`SELECT ${ET_COLS} FROM execution_tasks WHERE id = ?`).get(id) as ExecutionTaskRow | undefined) ?? null;
}

export function listExecutionTasks(db: SqliteDb, workspaceId: string): ExecutionTaskRow[] {
  return db.prepare(`SELECT ${ET_COLS} FROM execution_tasks WHERE workspace_id = ? ORDER BY created_at DESC, id DESC`).all(workspaceId) as ExecutionTaskRow[];
}

export function setExecutionTaskStatus(
  db: SqliteDb,
  id: string,
  status: ExecutionTaskRow['status'],
  patch: { summary?: string | null; failureReason?: string | null; started?: boolean; completed?: boolean } = {},
): void {
  const sets: string[] = ['status = ?']; const vals: unknown[] = [status];
  if (patch.summary !== undefined) { sets.push('summary = ?'); vals.push(patch.summary); }
  if (patch.failureReason !== undefined) { sets.push('failure_reason = ?'); vals.push(patch.failureReason); }
  if (patch.started) { sets.push('started_at = ?'); vals.push(Date.now()); }
  if (patch.completed) { sets.push('completed_at = ?'); vals.push(Date.now()); }
  db.prepare(`UPDATE execution_tasks SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
}

export function insertRepositoryRun(
  db: SqliteDb,
  input: { id: string; executionTaskId: string; repositoryId: string; baseBranch: string; pushRemote: string },
): ExecutionRepositoryRunRow {
  const createdAt = Date.now();
  db.prepare(
    `INSERT INTO execution_repository_runs (id, execution_task_id, repository_id, base_branch, push_remote, worktree_path, branch_name, base_revision, head_revision, status, commit_sha, pushed_ref, failure_reason, created_at, completed_at)
     VALUES (@id, @execution_task_id, @repository_id, @base_branch, @push_remote, NULL, NULL, NULL, NULL, 'pending', NULL, NULL, NULL, @created_at, NULL)`,
  ).run({
    id: input.id, execution_task_id: input.executionTaskId, repository_id: input.repositoryId,
    base_branch: input.baseBranch, push_remote: input.pushRemote, created_at: createdAt,
  });
  return (db.prepare(`SELECT ${ERR_COLS} FROM execution_repository_runs WHERE id = ?`).get(input.id) as ExecutionRepositoryRunRow | undefined)!;
}

export function listRepositoryRuns(db: SqliteDb, executionTaskId: string): ExecutionRepositoryRunRow[] {
  return db.prepare(`SELECT ${ERR_COLS} FROM execution_repository_runs WHERE execution_task_id = ? ORDER BY created_at ASC, id ASC`).all(executionTaskId) as ExecutionRepositoryRunRow[];
}

export function updateRepositoryRun(
  db: SqliteDb,
  id: string,
  patch: { status?: ExecutionRepositoryRunRow['status']; worktreePath?: string | null; branchName?: string | null; baseRevision?: string | null; headRevision?: string | null; commitSha?: string | null; pushedRef?: string | null; failureReason?: string | null; completed?: boolean },
): void {
  const sets: string[] = []; const vals: unknown[] = [];
  if (patch.status !== undefined) { sets.push('status = ?'); vals.push(patch.status); }
  if (patch.worktreePath !== undefined) { sets.push('worktree_path = ?'); vals.push(patch.worktreePath); }
  if (patch.branchName !== undefined) { sets.push('branch_name = ?'); vals.push(patch.branchName); }
  if (patch.baseRevision !== undefined) { sets.push('base_revision = ?'); vals.push(patch.baseRevision); }
  if (patch.headRevision !== undefined) { sets.push('head_revision = ?'); vals.push(patch.headRevision); }
  if (patch.commitSha !== undefined) { sets.push('commit_sha = ?'); vals.push(patch.commitSha); }
  if (patch.pushedRef !== undefined) { sets.push('pushed_ref = ?'); vals.push(patch.pushedRef); }
  if (patch.failureReason !== undefined) { sets.push('failure_reason = ?'); vals.push(patch.failureReason); }
  if (patch.completed) { sets.push('completed_at = ?'); vals.push(Date.now()); }
  if (sets.length === 0) return;
  db.prepare(`UPDATE execution_repository_runs SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
}

export function insertValidationRun(
  db: SqliteDb,
  input: { id: string; executionTaskId: string; repositoryRunId: string; command: string; argvJson: string; cwd: string },
): ExecutionValidationRunRow {
  db.prepare(
    `INSERT INTO execution_validation_runs (id, execution_task_id, repository_run_id, command, argv_json, cwd, status, exit_code, stdout_excerpt, stderr_excerpt, started_at, completed_at)
     VALUES (@id, @execution_task_id, @repository_run_id, @command, @argv_json, @cwd, 'pending', NULL, NULL, NULL, NULL, NULL)`,
  ).run({
    id: input.id, execution_task_id: input.executionTaskId, repository_run_id: input.repositoryRunId,
    command: input.command, argv_json: input.argvJson, cwd: input.cwd,
  });
  return (db.prepare(`SELECT ${EVR_COLS} FROM execution_validation_runs WHERE id = ?`).get(input.id) as ExecutionValidationRunRow | undefined)!;
}

export function listValidationRuns(db: SqliteDb, executionTaskId: string): ExecutionValidationRunRow[] {
  return db.prepare(`SELECT ${EVR_COLS} FROM execution_validation_runs WHERE execution_task_id = ? ORDER BY started_at ASC, id ASC`).all(executionTaskId) as ExecutionValidationRunRow[];
}

export function setValidationRunResult(
  db: SqliteDb,
  id: string,
  patch: { status: ExecutionValidationRunRow['status']; exitCode?: number | null; stdoutExcerpt?: string | null; stderrExcerpt?: string | null; startedAt?: number | null; completedAt?: number | null },
): void {
  const sets: string[] = ['status = ?']; const vals: unknown[] = [patch.status];
  if (patch.exitCode !== undefined) { sets.push('exit_code = ?'); vals.push(patch.exitCode); }
  if (patch.stdoutExcerpt !== undefined) { sets.push('stdout_excerpt = ?'); vals.push(patch.stdoutExcerpt); }
  if (patch.stderrExcerpt !== undefined) { sets.push('stderr_excerpt = ?'); vals.push(patch.stderrExcerpt); }
  if (patch.startedAt !== undefined) { sets.push('started_at = ?'); vals.push(patch.startedAt); }
  if (patch.completedAt !== undefined) { sets.push('completed_at = ?'); vals.push(patch.completedAt); }
  db.prepare(`UPDATE execution_validation_runs SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
}

export function insertExecutionEvent(
  db: SqliteDb,
  input: { executionTaskId: string; repositoryRunId?: string | null; eventType: string; payloadJson: string },
): void {
  db.prepare(
    `INSERT INTO execution_events (id, execution_task_id, repository_run_id, event_type, payload_json, created_at)
     VALUES (@id, @execution_task_id, @repository_run_id, @event_type, @payload_json, @created_at)`,
  ).run({
    id: randomUUID(), execution_task_id: input.executionTaskId,
    repository_run_id: input.repositoryRunId ?? null, event_type: input.eventType,
    payload_json: input.payloadJson, created_at: Date.now(),
  });
}

export function listExecutionEvents(db: SqliteDb, executionTaskId: string): ExecutionEventRow[] {
  return db.prepare(`SELECT ${EE_COLS} FROM execution_events WHERE execution_task_id = ? ORDER BY created_at ASC, id ASC`).all(executionTaskId) as ExecutionEventRow[];
}
