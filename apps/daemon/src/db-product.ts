// Product management SQLite schema and CRUD for workspaces, users, memberships,
// workspace labels, and the per-workspace readable-number sequence counter.
// Product item / task / association CRUD layers on top of these tables live
// behind their own modules; this module owns the foundational schema plus the
// workspace-scoped primitives they share.
//
// All functions take an explicit `db` handle (better-sqlite3) so they can be
// composed inside a single transaction by higher-level service code. Migration
// is idempotent — `migrateProductTables` is called from `db.ts::migrate()` at
// daemon startup and is safe to re-run on existing databases.

import type { Database as SqliteDb } from 'better-sqlite3';
import type {
  ProductItemKind,
  MembershipRole,
} from '@open-design/product';

type DbRow = Record<string, unknown>;

/**
 * Create the product-management tables. Idempotent — uses CREATE TABLE IF NOT
 * EXISTS for every table and index, so re-running on an existing database is a
 * no-op. Called once from `db.ts::migrate()` after the core tables are in
 * place.
 *
 * Tables owned here:
 *   - workspaces / users / memberships / workspace_labels / workspace_sequences
 *   - product_items / requirements / bugs / product_item_labels
 *   - bug_requirement_associations
 *   - product_tasks / task_product_items / product_task_labels
 */
export function migrateProductTables(db: SqliteDb): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      identity_label TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS memberships (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at INTEGER NOT NULL,
      FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_memberships_workspace ON memberships(workspace_id);

    CREATE TABLE IF NOT EXISTS workspace_labels (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      name TEXT NOT NULL,
      color TEXT,
      disabled INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      UNIQUE(workspace_id, name),
      FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS workspace_sequences (
      workspace_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      next_seq INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY(workspace_id, kind)
    );

    CREATE TABLE IF NOT EXISTS product_items (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      readable_number TEXT NOT NULL,
      creator_membership_id TEXT NOT NULL,
      owner_membership_id TEXT,
      lifecycle_state TEXT NOT NULL DEFAULT 'draft',
      resolution TEXT,
      closed_at INTEGER,
      archived_at INTEGER,
      version INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      CHECK(kind IN ('requirement','bug')),
      CHECK(lifecycle_state IN ('draft','active','closed','archived')),
      UNIQUE(workspace_id, readable_number),
      FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_product_items_workspace
      ON product_items(workspace_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS requirements (
      product_item_id TEXT PRIMARY KEY,
      goal TEXT NOT NULL,
      background TEXT,
      acceptance_criteria TEXT,
      decisions_json TEXT NOT NULL DEFAULT '[]',
      FOREIGN KEY(product_item_id) REFERENCES product_items(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bugs (
      product_item_id TEXT PRIMARY KEY,
      symptom TEXT NOT NULL,
      environment TEXT,
      reproduction TEXT,
      expected_behavior TEXT,
      verification TEXT,
      FOREIGN KEY(product_item_id) REFERENCES product_items(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS product_item_labels (
      workspace_id TEXT NOT NULL,
      product_item_id TEXT NOT NULL,
      label_id TEXT NOT NULL,
      PRIMARY KEY(product_item_id, label_id),
      FOREIGN KEY(product_item_id) REFERENCES product_items(id) ON DELETE CASCADE,
      FOREIGN KEY(label_id) REFERENCES workspace_labels(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bug_requirement_associations (
      workspace_id TEXT NOT NULL,
      bug_id TEXT NOT NULL,
      requirement_id TEXT NOT NULL,
      creator_membership_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY(bug_id, requirement_id),
      FOREIGN KEY(bug_id) REFERENCES product_items(id) ON DELETE CASCADE,
      FOREIGN KEY(requirement_id) REFERENCES product_items(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS product_tasks (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      readable_number TEXT NOT NULL,
      title TEXT NOT NULL,
      owner_membership_id TEXT,
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'pending',
      delivery_target_kind TEXT,
      delivery_target TEXT NOT NULL DEFAULT '',
      acceptance_criteria TEXT NOT NULL DEFAULT '',
      version INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      CHECK(status IN ('pending','in_progress','waiting','pending_acceptance','done','cancelled')),
      UNIQUE(workspace_id, readable_number),
      FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_product_tasks_workspace
      ON product_tasks(workspace_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS task_product_items (
      workspace_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      product_item_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      creator_membership_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY(task_id, product_item_id),
      UNIQUE(task_id, kind),
      CHECK(kind IN ('requirement','bug')),
      FOREIGN KEY(task_id) REFERENCES product_tasks(id) ON DELETE CASCADE,
      FOREIGN KEY(product_item_id) REFERENCES product_items(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS product_task_labels (
      workspace_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      label_id TEXT NOT NULL,
      PRIMARY KEY(task_id, label_id),
      FOREIGN KEY(task_id) REFERENCES product_tasks(id) ON DELETE CASCADE,
      FOREIGN KEY(label_id) REFERENCES workspace_labels(id) ON DELETE CASCADE
    );
  `);
}

function now(): number {
  return Date.now();
}

// ---------- workspaces ----------

export interface WorkspaceRecord {
  id: string;
  name: string;
  slug: string;
  createdAt: number;
}

const WORKSPACE_COLS = `id, name, slug, created_at AS createdAt`;

function normalizeWorkspace(row: DbRow): WorkspaceRecord {
  return {
    id: row.id as string,
    name: row.name as string,
    slug: row.slug as string,
    createdAt: Number(row.createdAt),
  };
}

export function insertWorkspace(
  db: SqliteDb,
  input: { id: string; name: string; slug: string },
): WorkspaceRecord | undefined {
  db.prepare(
    `INSERT INTO workspaces (id, name, slug, created_at) VALUES (?, ?, ?, ?)`,
  ).run(input.id, input.name, input.slug, now());
  return getWorkspace(db, input.id);
}

export function getWorkspace(db: SqliteDb, id: string): WorkspaceRecord | undefined {
  const row = db
    .prepare(`SELECT ${WORKSPACE_COLS} FROM workspaces WHERE id = ?`)
    .get(id) as DbRow | undefined;
  return row ? normalizeWorkspace(row) : undefined;
}

export function listWorkspaces(db: SqliteDb): WorkspaceRecord[] {
  const rows = db
    .prepare(`SELECT ${WORKSPACE_COLS} FROM workspaces ORDER BY created_at ASC`)
    .all() as DbRow[];
  return rows.map(normalizeWorkspace);
}

// ---------- users ----------

export interface UserRecord {
  id: string;
  identityLabel: string;
  createdAt: number;
}

export function insertUser(
  db: SqliteDb,
  input: { id: string; identityLabel: string },
): UserRecord {
  db.prepare(
    `INSERT INTO users (id, identity_label, created_at) VALUES (?, ?, ?)`,
  ).run(input.id, input.identityLabel, now());
  const row = db
    .prepare(
      `SELECT id, identity_label AS identityLabel, created_at AS createdAt FROM users WHERE id = ?`,
    )
    .get(input.id) as DbRow;
  return {
    id: row.id as string,
    identityLabel: row.identityLabel as string,
    createdAt: Number(row.createdAt),
  };
}

export function getUser(db: SqliteDb, id: string): UserRecord | undefined {
  const row = db
    .prepare(
      `SELECT id, identity_label AS identityLabel, created_at AS createdAt FROM users WHERE id = ?`,
    )
    .get(id) as DbRow | undefined;
  if (!row) return undefined;
  return {
    id: row.id as string,
    identityLabel: row.identityLabel as string,
    createdAt: Number(row.createdAt),
  };
}

// ---------- memberships ----------

export interface MembershipRecord {
  id: string;
  workspaceId: string;
  userId: string;
  role: MembershipRole;
  status: string;
  createdAt: number;
}

const MEMBERSHIP_COLS = `id, workspace_id AS workspaceId, user_id AS userId,
  role, status, created_at AS createdAt`;

function normalizeMembership(row: DbRow): MembershipRecord {
  return {
    id: row.id as string,
    workspaceId: row.workspaceId as string,
    userId: row.userId as string,
    role: row.role as MembershipRole,
    status: row.status as string,
    createdAt: Number(row.createdAt),
  };
}

export function insertMembership(
  db: SqliteDb,
  input: {
    id: string;
    workspaceId: string;
    userId: string;
    role: MembershipRole;
  },
): MembershipRecord | undefined {
  db.prepare(
    `INSERT INTO memberships (id, workspace_id, user_id, role, status, created_at)
     VALUES (?, ?, ?, ?, 'active', ?)`,
  ).run(input.id, input.workspaceId, input.userId, input.role, now());
  return getMembership(db, input.workspaceId, input.id);
}

export function getMembership(
  db: SqliteDb,
  workspaceId: string,
  id: string,
): MembershipRecord | undefined {
  const row = db
    .prepare(
      `SELECT ${MEMBERSHIP_COLS} FROM memberships WHERE workspace_id = ? AND id = ?`,
    )
    .get(workspaceId, id) as DbRow | undefined;
  return row ? normalizeMembership(row) : undefined;
}

export function listMemberships(db: SqliteDb, workspaceId: string): MembershipRecord[] {
  const rows = db
    .prepare(`SELECT ${MEMBERSHIP_COLS} FROM memberships WHERE workspace_id = ?`)
    .all(workspaceId) as DbRow[];
  return rows.map(normalizeMembership);
}

// ---------- workspace_labels ----------

export interface WorkspaceLabelRecord {
  id: string;
  workspaceId: string;
  name: string;
  color: string | null;
  disabled: boolean;
  createdAt: number;
}

const LABEL_COLS = `id, workspace_id AS workspaceId, name, color, disabled,
  created_at AS createdAt`;

function normalizeLabel(row: DbRow): WorkspaceLabelRecord {
  return {
    id: row.id as string,
    workspaceId: row.workspaceId as string,
    name: row.name as string,
    color: (row.color as string | null) ?? null,
    disabled: Number(row.disabled) === 1,
    createdAt: Number(row.createdAt),
  };
}

export function insertLabel(
  db: SqliteDb,
  input: {
    id: string;
    workspaceId: string;
    name: string;
    color: string | null;
  },
): WorkspaceLabelRecord {
  db.prepare(
    `INSERT INTO workspace_labels (id, workspace_id, name, color, disabled, created_at)
     VALUES (?, ?, ?, ?, 0, ?)`,
  ).run(input.id, input.workspaceId, input.name, input.color, now());
  const row = db
    .prepare(`SELECT ${LABEL_COLS} FROM workspace_labels WHERE id = ?`)
    .get(input.id) as DbRow;
  return normalizeLabel(row);
}

export function listLabels(db: SqliteDb, workspaceId: string): WorkspaceLabelRecord[] {
  const rows = db
    .prepare(
      `SELECT ${LABEL_COLS} FROM workspace_labels WHERE workspace_id = ? ORDER BY name ASC`,
    )
    .all(workspaceId) as DbRow[];
  return rows.map(normalizeLabel);
}

export function updateLabel(
  db: SqliteDb,
  workspaceId: string,
  id: string,
  patch: { name?: string; color?: string | null; disabled?: boolean },
): WorkspaceLabelRecord | undefined {
  const existing = db
    .prepare(`SELECT ${LABEL_COLS} FROM workspace_labels WHERE workspace_id = ? AND id = ?`)
    .get(workspaceId, id) as DbRow | undefined;
  if (!existing) return undefined;
  const next = {
    name: typeof patch.name === 'string' ? patch.name : (existing.name as string),
    color:
      patch.color === undefined
        ? (existing.color as string | null)
        : patch.color,
    disabled:
      typeof patch.disabled === 'boolean'
        ? patch.disabled
        : Number(existing.disabled) === 1,
  };
  db.prepare(
    `UPDATE workspace_labels SET name = ?, color = ?, disabled = ? WHERE id = ?`,
  ).run(next.name, next.color, next.disabled ? 1 : 0, id);
  const row = db
    .prepare(`SELECT ${LABEL_COLS} FROM workspace_labels WHERE id = ?`)
    .get(id) as DbRow;
  return normalizeLabel(row);
}

// ---------- readable-number sequence ----------

/**
 * Atomically consume the next per-(workspace, kind) sequence counter and
 * return the human-readable number that should be assigned to the new
 * product item or product task.
 *
 * Sequence counters start at 1. The first call for a (workspace, kind) pair
 * returns 1 and persists `next_seq = 2`. Subsequent calls increment and
 * return the prior `next_seq`. Each `kind` (e.g. `'requirement'`, `'bug'`,
 * `'task'`) maintains an independent counter.
 *
 * The read-then-update/insert pair is wrapped in a better-sqlite3 transaction
 * so concurrent callers cannot observe the same `next_seq`.
 */
export function nextReadableNumber(
  db: SqliteDb,
  workspaceId: string,
  kind: ProductItemKind | 'task',
): number {
  const tx = db.transaction(() => {
    const row = db
      .prepare(
        `SELECT next_seq AS n FROM workspace_sequences WHERE workspace_id = ? AND kind = ?`,
      )
      .get(workspaceId, kind) as { n: number } | undefined;
    const seq = row?.n ?? 1;
    if (row) {
      db.prepare(
        `UPDATE workspace_sequences SET next_seq = ? WHERE workspace_id = ? AND kind = ?`,
      ).run(seq + 1, workspaceId, kind);
    } else {
      db.prepare(
        `INSERT INTO workspace_sequences (workspace_id, kind, next_seq) VALUES (?, ?, ?)`,
      ).run(workspaceId, kind, seq + 1);
    }
    return seq;
  });
  return tx();
}
