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
  Decision,
  ProductItemKind,
  ProductItemLifecycleState,
  ProductTaskStatus,
  ProductTaskPriority,
  DeliveryTargetKind,
  MembershipRole,
} from '@open-design/product';
import { assertTransition } from '@open-design/product';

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

/**
 * Parse a `requirements.decisions_json` column value into a `Decision[]`.
 * The column defaults to `'[]'` and decisions are append-only via a path
 * deferred past I-001, so in practice this returns `[]` today. Parse failures
 * (unexpected shape, malformed JSON) surface as `[]` so a corrupt row never
 * takes down the wire — the route still returns a usable requirement detail.
 */
function parseDecisionsJson(raw: string): Decision[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (d): d is Decision =>
        typeof d === 'object'
        && d !== null
        && typeof (d as Decision).id === 'string'
        && typeof (d as Decision).deciderMembershipId === 'string'
        && typeof (d as Decision).decidedAt === 'number'
        && typeof (d as Decision).summary === 'string',
    );
  } catch {
    return [];
  }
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

// ---------- product_items / requirements / bugs ----------
//
// Lifecycle rule of thumb:
//   - `draft -> active -> closed -> archived`, with `closed/active -> active`
//     as the restore path. `assertTransition` enforces the legal map.
//   - `closed` writes `resolution` + `closed_at`.
//   - `archived` writes `archived_at`.
//   - `active`/`draft` (restore paths) only updates state + version.
//
// All reads/writes are workspace-scoped. Cross-workspace lookups return
// `undefined` (summary/detail) or 0 rows (list), and cross-workspace lifecycle
// updates fall through to `res.changes === 0` which throws a generic conflict
// error; Task 13's route layer maps that to the proper HTTP status.

const PRODUCT_ITEM_SUMMARY_COLS = `id, workspace_id AS workspaceId, kind,
  readable_number AS readableNumber, creator_membership_id AS creatorMembershipId,
  owner_membership_id AS ownerMembershipId, lifecycle_state AS lifecycleState,
  version, created_at AS createdAt, updated_at AS updatedAt`;

/**
 * Row-shaped summary without `labels` — the product_items table has no labels
 * column, so a pure row normalizer has nothing to populate. Callers attach
 * `labels` via `getProductItemLabels` (single) or `getProductItemLabelsBatch`
 * (list) to produce a contract-shaped `ProductItemSummary`.
 */
type ProductItemSummaryBase = Omit<ProductItemSummary, 'labels'>;

function normalizeProductItemSummary(row: DbRow): ProductItemSummaryBase {
  return {
    id: row.id as string,
    workspaceId: row.workspaceId as string,
    kind: row.kind as ProductItemKind,
    readableNumber: row.readableNumber as string,
    creatorMembershipId: row.creatorMembershipId as string,
    ownerMembershipId: (row.ownerMembershipId as string | null) ?? null,
    lifecycleState: row.lifecycleState as ProductItemLifecycleState,
    version: Number(row.version),
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  };
}

export interface ProductItemSummary {
  id: string;
  workspaceId: string;
  kind: ProductItemKind;
  readableNumber: string;
  creatorMembershipId: string;
  ownerMembershipId: string | null;
  lifecycleState: ProductItemLifecycleState;
  labels: ProductItemLabelRef[];
  version: number;
  createdAt: number;
  updatedAt: number;
}

export interface ProductItemLabelRef {
  id: string;
  workspaceId: string;
  name: string;
  color: string | null;
  disabled: boolean;
}

export interface ProductItemDetail extends ProductItemSummary {
  labels: ProductItemLabelRef[];
  resolution: string | null;
  closedAt: number | null;
  archivedAt: number | null;
  requirement: {
    goal: string;
    background: string | null;
    acceptanceCriteria: string | null;
    decisions: Decision[];
  } | null;
  bug: {
    symptom: string;
    environment: string | null;
    reproduction: string | null;
    expectedBehavior: string | null;
    verification: string | null;
  } | null;
  taskSummary: { total: number; byStatus: Record<string, number> };
}

export function insertRequirement(
  db: SqliteDb,
  input: {
    workspaceId: string;
    creatorMembershipId: string;
    goal: string;
    readableNumber: string;
    background?: string | null;
    acceptanceCriteria?: string | null;
    ownerMembershipId?: string | null;
  },
): { id: string } {
  const id = `pi_${input.readableNumber.toLowerCase()}`;
  const ts = now();
  db.prepare(
    `INSERT INTO product_items (
       id, workspace_id, kind, readable_number, creator_membership_id,
       owner_membership_id, lifecycle_state, version, created_at, updated_at
     ) VALUES (?, ?, 'requirement', ?, ?, ?, 'draft', 1, ?, ?)`,
  ).run(
    id,
    input.workspaceId,
    input.readableNumber,
    input.creatorMembershipId,
    input.ownerMembershipId ?? null,
    ts,
    ts,
  );
  db.prepare(
    `INSERT INTO requirements (product_item_id, goal, background, acceptance_criteria, decisions_json)
     VALUES (?, ?, ?, ?, '[]')`,
  ).run(
    id,
    input.goal,
    input.background ?? null,
    input.acceptanceCriteria ?? null,
  );
  return { id };
}

export function insertBug(
  db: SqliteDb,
  input: {
    workspaceId: string;
    creatorMembershipId: string;
    symptom: string;
    readableNumber: string;
    environment?: string | null;
    reproduction?: string | null;
    expectedBehavior?: string | null;
    verification?: string | null;
    ownerMembershipId?: string | null;
  },
): { id: string } {
  const id = `pi_${input.readableNumber.toLowerCase()}`;
  const ts = now();
  db.prepare(
    `INSERT INTO product_items (
       id, workspace_id, kind, readable_number, creator_membership_id,
       owner_membership_id, lifecycle_state, version, created_at, updated_at
     ) VALUES (?, ?, 'bug', ?, ?, ?, 'draft', 1, ?, ?)`,
  ).run(
    id,
    input.workspaceId,
    input.readableNumber,
    input.creatorMembershipId,
    input.ownerMembershipId ?? null,
    ts,
    ts,
  );
  db.prepare(
    `INSERT INTO bugs (product_item_id, symptom, environment, reproduction, expected_behavior, verification)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.symptom,
    input.environment ?? null,
    input.reproduction ?? null,
    input.expectedBehavior ?? null,
    input.verification ?? null,
  );
  return { id };
}

export function getProductItemSummary(
  db: SqliteDb,
  workspaceId: string,
  id: string,
): ProductItemSummary | undefined {
  const row = db
    .prepare(
      `SELECT ${PRODUCT_ITEM_SUMMARY_COLS} FROM product_items WHERE workspace_id = ? AND id = ?`,
    )
    .get(workspaceId, id) as DbRow | undefined;
  if (!row) return undefined;
  return {
    ...normalizeProductItemSummary(row),
    labels: getProductItemLabels(db, workspaceId, id),
  };
}

/**
 * Batch variant of `getProductItemLabels`: loads labels for many product item
 * ids in two queries (one for the link rows, one for the labels) instead of
 * one-per-item. Used by `listProductItems` so the LIST endpoint can attach
 * `labels: Label[]` to every row without going N+1.
 *
 * Returns a Map keyed by `productItemId`; ids with no labels map to `[]`.
 */
function getProductItemLabelsBatch(
  db: SqliteDb,
  workspaceId: string,
  ids: string[],
): Map<string, ProductItemLabelRef[]> {
  const out = new Map<string, ProductItemLabelRef[]>();
  if (ids.length === 0) return out;
  for (const id of ids) out.set(id, []);
  const placeholders = ids.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT pil.product_item_id AS productItemId,
              l.id, l.workspace_id AS workspaceId, l.name, l.color, l.disabled
         FROM product_item_labels pil
         JOIN workspace_labels l ON l.id = pil.label_id
        WHERE l.workspace_id = ?
          AND pil.product_item_id IN (${placeholders})`,
    )
    .all(workspaceId, ...ids) as DbRow[];
  for (const row of rows) {
    const itemId = row.productItemId as string;
    const entry = out.get(itemId);
    if (!entry) continue;
    entry.push({
      id: row.id as string,
      workspaceId: row.workspaceId as string,
      name: row.name as string,
      color: (row.color as string | null) ?? null,
      disabled: Number(row.disabled) === 1,
    });
  }
  return out;
}

export function getProductItemDetail(
  db: SqliteDb,
  workspaceId: string,
  id: string,
): ProductItemDetail | undefined {
  const base = getProductItemSummary(db, workspaceId, id);
  if (!base) return undefined;
  const requirement =
    base.kind === 'requirement'
      ? (db
          .prepare(
            `SELECT goal, background, acceptance_criteria AS acceptanceCriteria,
                    decisions_json AS decisionsJson
             FROM requirements WHERE product_item_id = ?`,
          )
          .get(id) as DbRow | undefined)
      : undefined;
  const bug =
    base.kind === 'bug'
      ? (db
          .prepare(
            `SELECT symptom, environment, reproduction,
                    expected_behavior AS expectedBehavior, verification
             FROM bugs WHERE product_item_id = ?`,
          )
          .get(id) as DbRow | undefined)
      : undefined;
  const resolutionRow = db
    .prepare(
      `SELECT resolution, closed_at AS closedAt, archived_at AS archivedAt
       FROM product_items WHERE id = ?`,
    )
    .get(id) as DbRow;
  // Task 10 owns `product_tasks`/`task_product_items`; for now we count rows
  // in `task_product_items` directly so the summary stays correct once tasks
  // start landing. `byStatus` stays empty until Task 11 joins statuses.
  const taskRows = db
    .prepare(`SELECT 1 FROM task_product_items WHERE product_item_id = ?`)
    .all(id) as DbRow[];
  return {
    ...base,
    labels: base.labels,
    resolution: (resolutionRow.resolution as string | null) ?? null,
    closedAt:
      resolutionRow.closedAt == null ? null : Number(resolutionRow.closedAt),
    archivedAt:
      resolutionRow.archivedAt == null
        ? null
        : Number(resolutionRow.archivedAt),
    requirement: requirement
      ? {
          goal: requirement.goal as string,
          background: (requirement.background as string | null) ?? null,
          acceptanceCriteria:
            (requirement.acceptanceCriteria as string | null) ?? null,
          // `decisions_json` defaults to '[]' and is append-only via a path
          // deferred past I-001, so the column is always '[]' here. Parse
          // defensively so a corrupt row surfaces as an empty list rather than
          // a TypeError on the wire.
          decisions: parseDecisionsJson(
            (requirement.decisionsJson as string | null | undefined) ?? '[]',
          ),
        }
      : null,
    bug: bug
      ? {
          symptom: bug.symptom as string,
          environment: (bug.environment as string | null) ?? null,
          reproduction: (bug.reproduction as string | null) ?? null,
          expectedBehavior: (bug.expectedBehavior as string | null) ?? null,
          verification: (bug.verification as string | null) ?? null,
        }
      : null,
    taskSummary: { total: taskRows.length, byStatus: {} },
  };
}

export function listProductItems(
  db: SqliteDb,
  workspaceId: string,
  filter: {
    kind?: ProductItemKind;
    lifecycle?: ProductItemLifecycleState;
    ownerMembershipId?: string;
  },
): ProductItemSummary[] {
  let sql = `SELECT ${PRODUCT_ITEM_SUMMARY_COLS} FROM product_items WHERE workspace_id = ?`;
  const args: unknown[] = [workspaceId];
  if (filter.kind) {
    sql += ` AND kind = ?`;
    args.push(filter.kind);
  }
  if (filter.lifecycle) {
    sql += ` AND lifecycle_state = ?`;
    args.push(filter.lifecycle);
  }
  if (filter.ownerMembershipId) {
    sql += ` AND owner_membership_id = ?`;
    args.push(filter.ownerMembershipId);
  }
  sql += ` ORDER BY updated_at DESC`;
  const rows = db.prepare(sql).all(...args) as DbRow[];
  const summaries = rows.map(normalizeProductItemSummary);
  // Attach `labels: Label[]` to every row so the LIST response matches the
  // `ProductItemSummary` contract. Batch the lookup so a workspace with N
  // items costs 2 queries, not N+1.
  const labelsByItemId = getProductItemLabelsBatch(
    db,
    workspaceId,
    summaries.map((s) => s.id),
  );
  return summaries.map((s) => ({
    ...s,
    labels: labelsByItemId.get(s.id) ?? [],
  }));
}

export function updateProductItemLifecycle(
  db: SqliteDb,
  workspaceId: string,
  id: string,
  input: {
    from: ProductItemLifecycleState;
    to: ProductItemLifecycleState;
    version: number;
    resolution?: string | null;
  },
): void {
  // Throw on illegal transitions before touching the DB. Task 13's route layer
  // maps `ProductItemLifecycleError` to a 4xx; the generic conflict Error
  // below covers optimistic-version / wrong from-state / cross-workspace.
  assertTransition(input.from, input.to);
  const ts = now();
  let res: { changes: number };
  if (input.to === 'closed') {
    res = db
      .prepare(
        `UPDATE product_items
           SET lifecycle_state = ?,
               version = version + 1,
               updated_at = ?,
               resolution = ?,
               closed_at = ?
         WHERE workspace_id = ? AND id = ? AND lifecycle_state = ? AND version = ?`,
      )
      .run(
        input.to,
        ts,
        input.resolution ?? null,
        ts,
        workspaceId,
        id,
        input.from,
        input.version,
      );
  } else if (input.to === 'archived') {
    res = db
      .prepare(
        `UPDATE product_items
           SET lifecycle_state = ?,
               version = version + 1,
               updated_at = ?,
               archived_at = ?
         WHERE workspace_id = ? AND id = ? AND lifecycle_state = ? AND version = ?`,
      )
      .run(
        input.to,
        ts,
        ts,
        workspaceId,
        id,
        input.from,
        input.version,
      );
  } else {
    // `active` (restore from closed/archived) or `draft`. Only state + version
    // advance; resolution/closed_at/archived_at are left untouched.
    res = db
      .prepare(
        `UPDATE product_items
           SET lifecycle_state = ?,
               version = version + 1,
               updated_at = ?
         WHERE workspace_id = ? AND id = ? AND lifecycle_state = ? AND version = ?`,
      )
      .run(input.to, ts, workspaceId, id, input.from, input.version);
  }
  if (res.changes === 0) {
    throw new Error('PRODUCT_ITEM_NOT_FOUND or version conflict');
  }
}

/**
 * Set or clear the owner of a product item. `ownerMembershipId` may be `null`
 * to clear; the route layer (Task 13) is responsible for enforcing the
 * "active items must have an owner" invariant before calling this — the
 * storage function sets exactly what it is told.
 *
 * Optimistic version guard: rows matched == 0 (cross-workspace, missing id,
 * or stale `version`) throws a generic Error for Task 13 to map to HTTP 409.
 */
export function setProductItemOwner(
  db: SqliteDb,
  workspaceId: string,
  id: string,
  ownerMembershipId: string | null,
  version: number,
): void {
  const ts = now();
  const res = db
    .prepare(
      `UPDATE product_items
         SET owner_membership_id = ?,
             version = version + 1,
             updated_at = ?
       WHERE workspace_id = ? AND id = ? AND version = ?`,
    )
    .run(ownerMembershipId, ts, workspaceId, id, version);
  if (res.changes === 0) {
    throw new Error('PRODUCT_ITEM_NOT_FOUND or version conflict');
  }
}

/**
 * Read the label set attached to a product item, workspace-scoped. Returns
 * `[]` if the item has no labels or exists in another workspace (no join
 * row matches the workspace filter).
 */
export function getProductItemLabels(
  db: SqliteDb,
  workspaceId: string,
  id: string,
): ProductItemLabelRef[] {
  const rows = db
    .prepare(
      `SELECT l.id, l.workspace_id AS workspaceId, l.name, l.color, l.disabled
         FROM workspace_labels l
         JOIN product_item_labels pil ON pil.label_id = l.id
        WHERE pil.product_item_id = ? AND l.workspace_id = ?`,
    )
    .all(id, workspaceId) as DbRow[];
  return rows.map((row) => ({
    id: row.id as string,
    workspaceId: row.workspaceId as string,
    name: row.name as string,
    color: (row.color as string | null) ?? null,
    disabled: Number(row.disabled) === 1,
  }));
}

/**
 * Replace the label set of a product item. Runs in a single transaction:
 *   (a) verify every id in `labelIds` belongs to `workspace_labels` for this
 *       workspace — throw `LABEL_NOT_FOUND` if any are missing;
 *   (b) delete existing `product_item_labels` rows for this item;
 *   (c) insert the new (workspace_id, product_item_id, label_id) rows;
 *   (d) bump `product_items.version` with the optimistic `WHERE` — if 0 rows
 *       match (cross-workspace, missing item, or stale `version`), throw.
 * Returns the new label set via `getProductItemLabels`.
 *
 * `labelIds` may be empty (clears all labels). Duplicate ids are de-duped
 * defensively before the existence check and insert loop.
 */
export function setProductItemLabels(
  db: SqliteDb,
  workspaceId: string,
  id: string,
  labelIds: string[],
  version: number,
): ProductItemLabelRef[] {
  const uniqueLabelIds = Array.from(new Set(labelIds));
  const ts = now();
  const tx = db.transaction(() => {
    if (uniqueLabelIds.length > 0) {
      const placeholders = uniqueLabelIds.map(() => '?').join(',');
      const row = db
        .prepare(
          `SELECT COUNT(*) AS c
             FROM workspace_labels
            WHERE workspace_id = ? AND id IN (${placeholders})`,
        )
        .get(workspaceId, ...uniqueLabelIds) as { c: number };
      if (row.c !== uniqueLabelIds.length) {
        throw new Error('LABEL_NOT_FOUND');
      }
    }
    db.prepare(
      `DELETE FROM product_item_labels WHERE product_item_id = ?`,
    ).run(id);
    for (const labelId of uniqueLabelIds) {
      db.prepare(
        `INSERT INTO product_item_labels (workspace_id, product_item_id, label_id)
         VALUES (?, ?, ?)`,
      ).run(workspaceId, id, labelId);
    }
    const res = db
      .prepare(
        `UPDATE product_items
           SET version = version + 1,
               updated_at = ?
         WHERE workspace_id = ? AND id = ? AND version = ?`,
      )
      .run(ts, workspaceId, id, version);
    if (res.changes === 0) {
      throw new Error('PRODUCT_ITEM_NOT_FOUND or version conflict');
    }
  });
  tx();
  return getProductItemLabels(db, workspaceId, id);
}

/**
 * Update the updatable fields of a requirement detail row. `decisions` are
 * append-only via a separate path (NOT in I-001) and are not touched here.
 *
 * Verifies the product_item is a requirement in this workspace (JOIN
 * product_items), updates only the provided `patch` fields on `requirements`,
 * then bumps `product_items.version` with the optimistic `WHERE`. If the
 * optimistic update matches 0 rows (cross-workspace, missing item, stale
 * version, or item is not a requirement), throws.
 *
 * An empty `patch` is a no-op: no requirement update, no version bump.
 */
export function updateRequirementDetail(
  db: SqliteDb,
  workspaceId: string,
  id: string,
  patch: Partial<{
    goal: string;
    background: string | null;
    acceptanceCriteria: string | null;
  }>,
  version: number,
): void {
  const fields: string[] = [];
  const args: unknown[] = [];
  if (patch.goal !== undefined) {
    fields.push('goal = ?');
    args.push(patch.goal);
  }
  if (patch.background !== undefined) {
    fields.push('background = ?');
    args.push(patch.background);
  }
  if (patch.acceptanceCriteria !== undefined) {
    fields.push('acceptance_criteria = ?');
    args.push(patch.acceptanceCriteria);
  }
  if (fields.length === 0) {
    // Nothing to update — do not touch the version counter. Route layer
    // should not call with an empty patch; treat as a defensive no-op.
    return;
  }
  const ts = now();
  const tx = db.transaction(() => {
    // Join through product_items to enforce workspace + kind in one shot.
    // changes===0 → missing, cross-workspace, or wrong kind.
    const reqUpdate = db
      .prepare(
        `UPDATE requirements
            SET ${fields.join(', ')}
          WHERE product_item_id = ?
            AND EXISTS (
              SELECT 1 FROM product_items p
               WHERE p.id = product_item_id
                 AND p.workspace_id = ?
                 AND p.kind = 'requirement'
            )`,
      )
      .run(...args, id, workspaceId);
    if (reqUpdate.changes === 0) {
      throw new Error('PRODUCT_ITEM_NOT_FOUND or not a requirement');
    }
    const res = db
      .prepare(
        `UPDATE product_items
           SET version = version + 1,
               updated_at = ?
         WHERE workspace_id = ? AND id = ? AND version = ?`,
      )
      .run(ts, workspaceId, id, version);
    if (res.changes === 0) {
      throw new Error('PRODUCT_ITEM_NOT_FOUND or version conflict');
    }
  });
  tx();
}

/**
 * Update the updatable fields of a bug detail row. Same shape as
 * `updateRequirementDetail` but for the `bugs` table. Verifies the item is
 * a bug in this workspace before updating; throws on missing/cross-workspace
 * or stale `version`.
 *
 * An empty `patch` is a no-op.
 */
export function updateBugDetail(
  db: SqliteDb,
  workspaceId: string,
  id: string,
  patch: Partial<{
    symptom: string;
    environment: string | null;
    reproduction: string | null;
    expectedBehavior: string | null;
    verification: string | null;
  }>,
  version: number,
): void {
  const fields: string[] = [];
  const args: unknown[] = [];
  if (patch.symptom !== undefined) {
    fields.push('symptom = ?');
    args.push(patch.symptom);
  }
  if (patch.environment !== undefined) {
    fields.push('environment = ?');
    args.push(patch.environment);
  }
  if (patch.reproduction !== undefined) {
    fields.push('reproduction = ?');
    args.push(patch.reproduction);
  }
  if (patch.expectedBehavior !== undefined) {
    fields.push('expected_behavior = ?');
    args.push(patch.expectedBehavior);
  }
  if (patch.verification !== undefined) {
    fields.push('verification = ?');
    args.push(patch.verification);
  }
  if (fields.length === 0) {
    return;
  }
  const ts = now();
  const tx = db.transaction(() => {
    const bugUpdate = db
      .prepare(
        `UPDATE bugs
            SET ${fields.join(', ')}
          WHERE product_item_id = ?
            AND EXISTS (
              SELECT 1 FROM product_items p
               WHERE p.id = product_item_id
                 AND p.workspace_id = ?
                 AND p.kind = 'bug'
            )`,
      )
      .run(...args, id, workspaceId);
    if (bugUpdate.changes === 0) {
      throw new Error('PRODUCT_ITEM_NOT_FOUND or not a bug');
    }
    const res = db
      .prepare(
        `UPDATE product_items
           SET version = version + 1,
               updated_at = ?
         WHERE workspace_id = ? AND id = ? AND version = ?`,
      )
      .run(ts, workspaceId, id, version);
    if (res.changes === 0) {
      throw new Error('PRODUCT_ITEM_NOT_FOUND or version conflict');
    }
  });
  tx();
}

// ---------- product_tasks / task_product_items / bug_requirement ----------
//
// Lifecycle rule of thumb:
//   - `product_tasks` carry their own status enum (`pending`, `in_progress`,
//     `waiting`, `pending_acceptance`, `done`, `cancelled`) independent of
//     product-item lifecycle. Status transitions are validated at the route
//     layer (Task 14); this module only persists what it is told.
//   - `task_product_items` is the per-task association table. The
//     `UNIQUE(task_id, kind)` constraint backs the "at most one requirement
//     + at most one bug per task" invariant at the storage layer; a second
//     same-kind link surfaces as a better-sqlite3 UNIQUE violation. Task 14's
//     route layer pre-checks via `assertCanLink`, but this layer lets the
//     storage constraint throw as the backstop.
//   - `bug_requirement_associations` is the bug ↔ requirement m:n table. It
//     has no per-side uniqueness; many bugs may trace to one requirement and
//     vice versa.
//
// All reads/writes are workspace-scoped. Cross-workspace lookups return
// `undefined` (single-task read) or `[]` (list reads); cross-workspace writes
// fall through to `res.changes === 0` which throws a generic conflict error
// for the route layer (Task 14) to map to the proper HTTP status.

export interface ProductTaskRecord {
  id: string;
  workspaceId: string;
  readableNumber: string;
  title: string;
  ownerMembershipId: string | null;
  priority: ProductTaskPriority;
  status: ProductTaskStatus;
  deliveryTargetKind: DeliveryTargetKind | null;
  deliveryTarget: string;
  acceptanceCriteria: string;
  version: number;
  createdAt: number;
  updatedAt: number;
}

const PRODUCT_TASK_COLS = `id, workspace_id AS workspaceId,
  readable_number AS readableNumber, title,
  owner_membership_id AS ownerMembershipId, priority, status,
  delivery_target_kind AS deliveryTargetKind, delivery_target AS deliveryTarget,
  acceptance_criteria AS acceptanceCriteria,
  version, created_at AS createdAt, updated_at AS updatedAt`;

function normalizeProductTask(row: DbRow): ProductTaskRecord {
  return {
    id: row.id as string,
    workspaceId: row.workspaceId as string,
    readableNumber: row.readableNumber as string,
    title: row.title as string,
    ownerMembershipId: (row.ownerMembershipId as string | null) ?? null,
    priority: row.priority as ProductTaskPriority,
    status: row.status as ProductTaskStatus,
    deliveryTargetKind: (row.deliveryTargetKind as DeliveryTargetKind | null) ?? null,
    deliveryTarget: (row.deliveryTarget as string) ?? '',
    acceptanceCriteria: (row.acceptanceCriteria as string) ?? '',
    version: Number(row.version),
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  };
}

/**
 * Insert a `product_tasks` row. `status` defaults to `'pending'` and
 * `priority` defaults to `'medium'` per the I-001 product-task contract;
 * callers cannot override `status` here — status transitions are owned by
 * `updateProductTask`. `version` starts at 1.
 */
export function insertProductTask(
  db: SqliteDb,
  input: {
    workspaceId: string;
    creatorMembershipId: string;
    title: string;
    readableNumber: string;
    priority?: ProductTaskPriority;
    ownerMembershipId?: string | null;
    deliveryTargetKind?: DeliveryTargetKind | null;
    deliveryTarget?: string;
    acceptanceCriteria?: string;
  },
): { id: string } {
  const id = `pt_${input.readableNumber.toLowerCase()}`;
  const ts = now();
  db.prepare(
    `INSERT INTO product_tasks (
       id, workspace_id, readable_number, title, owner_membership_id,
       priority, status, delivery_target_kind, delivery_target,
       acceptance_criteria, version, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, 1, ?, ?)`,
  ).run(
    id,
    input.workspaceId,
    input.readableNumber,
    input.title,
    input.ownerMembershipId ?? null,
    input.priority ?? 'medium',
    input.deliveryTargetKind ?? null,
    input.deliveryTarget ?? '',
    input.acceptanceCriteria ?? '',
    ts,
    ts,
  );
  return { id };
}

export function getProductTask(
  db: SqliteDb,
  workspaceId: string,
  id: string,
): ProductTaskRecord | undefined {
  const row = db
    .prepare(`SELECT ${PRODUCT_TASK_COLS} FROM product_tasks WHERE workspace_id = ? AND id = ?`)
    .get(workspaceId, id) as DbRow | undefined;
  return row ? normalizeProductTask(row) : undefined;
}

export function listProductTasks(
  db: SqliteDb,
  workspaceId: string,
): ProductTaskRecord[] {
  const rows = db
    .prepare(
      `SELECT ${PRODUCT_TASK_COLS} FROM product_tasks WHERE workspace_id = ? ORDER BY updated_at DESC`,
    )
    .all(workspaceId) as DbRow[];
  return rows.map(normalizeProductTask);
}

/**
 * Update the updatable fields of a `product_tasks` row. Builds the SET clause
 * dynamically from the patch fields, then bumps `version` and guards the
 * write with `WHERE workspace_id = ? AND id = ? AND version = ?`. If the
 * optimistic update matches 0 rows (cross-workspace, missing id, or stale
 * `version`), throws — the route layer (Task 14) maps this to HTTP 409.
 */
export function updateProductTask(
  db: SqliteDb,
  workspaceId: string,
  id: string,
  patch: {
    version: number;
    title?: string;
    status?: ProductTaskStatus;
    priority?: ProductTaskPriority;
    ownerMembershipId?: string | null;
    deliveryTargetKind?: DeliveryTargetKind | null;
    deliveryTarget?: string;
    acceptanceCriteria?: string;
  },
): void {
  const sets: string[] = ['version = version + 1', 'updated_at = ?'];
  const args: unknown[] = [now()];
  const patchCols: Record<string, unknown> = {
    title: patch.title,
    status: patch.status,
    priority: patch.priority,
    owner_membership_id: patch.ownerMembershipId,
    delivery_target_kind: patch.deliveryTargetKind,
    delivery_target: patch.deliveryTarget,
    acceptance_criteria: patch.acceptanceCriteria,
  };
  for (const [col, val] of Object.entries(patchCols)) {
    if (val !== undefined) {
      sets.push(`${col} = ?`);
      args.push(val);
    }
  }
  args.push(workspaceId, id, patch.version);
  const res = db
    .prepare(
      `UPDATE product_tasks SET ${sets.join(', ')} WHERE workspace_id = ? AND id = ? AND version = ?`,
    )
    .run(...args);
  if (res.changes === 0) {
    throw new Error('PRODUCT_TASK_NOT_FOUND or version conflict');
  }
}

/**
 * Link a product item to a task. The `UNIQUE(task_id, kind)` constraint is
 * the storage backstop for the "at most one requirement + at most one bug
 * per task" invariant — a second same-kind link for the same task throws a
 * better-sqlite3 UNIQUE violation. Task 14's route layer pre-checks via
 * `assertCanLink`, but this layer lets the storage constraint surface.
 */
export function linkTaskProductItem(
  db: SqliteDb,
  input: {
    workspaceId: string;
    taskId: string;
    productItemId: string;
    kind: ProductItemKind;
    creatorMembershipId: string;
  },
): void {
  db.prepare(
    `INSERT INTO task_product_items (
       workspace_id, task_id, product_item_id, kind, creator_membership_id, created_at
     ) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    input.workspaceId,
    input.taskId,
    input.productItemId,
    input.kind,
    input.creatorMembershipId,
    now(),
  );
}

/**
 * Remove a single (task, product_item) link row. Workspace-scoped to avoid
 * cross-workspace deletes. No-op (changes === 0) if the link does not exist;
 * route layer (Task 14) decides whether to treat that as an error.
 */
export function unlinkTaskProductItem(
  db: SqliteDb,
  workspaceId: string,
  taskId: string,
  productItemId: string,
): void {
  db.prepare(
    `DELETE FROM task_product_items
      WHERE workspace_id = ? AND task_id = ? AND product_item_id = ?`,
  ).run(workspaceId, taskId, productItemId);
}

/**
 * List the product items linked to a task, workspace-scoped. Returns `[]` if
 * the task does not exist or has no links (including cross-workspace calls).
 */
export function listTaskProductItems(
  db: SqliteDb,
  workspaceId: string,
  taskId: string,
): { productItemId: string; kind: ProductItemKind }[] {
  const rows = db
    .prepare(
      `SELECT product_item_id AS productItemId, kind
         FROM task_product_items
        WHERE workspace_id = ? AND task_id = ?`,
    )
    .all(workspaceId, taskId) as DbRow[];
  return rows.map((row) => ({
    productItemId: row.productItemId as string,
    kind: row.kind as ProductItemKind,
  }));
}

/**
 * List the product items linked to a task with their contract-shaped
 * `TaskProductItemLink` fields (`productItemId`, `kind`, `readableNumber`,
 * `lifecycleState`). Used by `GET /api/product-tasks/:id` so the task DETAIL
 * response embeds the `productItems: TaskProductItemLink[]` the contract
 * requires and the web reads directly.
 *
 * JOINs `product_items` for `readable_number` + `lifecycle_state`, scoped to
 * the workspace. Returns `[]` if the task does not exist or has no links.
 */
export function listTaskProductItemLinks(
  db: SqliteDb,
  workspaceId: string,
  taskId: string,
): { productItemId: string; kind: ProductItemKind; readableNumber: string; lifecycleState: ProductItemLifecycleState }[] {
  const rows = db
    .prepare(
      `SELECT l.product_item_id AS productItemId, l.kind,
              p.readable_number AS readableNumber,
              p.lifecycle_state AS lifecycleState
         FROM task_product_items l
         JOIN product_items p ON p.id = l.product_item_id
        WHERE l.workspace_id = ? AND l.task_id = ?`,
    )
    .all(workspaceId, taskId) as DbRow[];
  return rows.map((row) => ({
    productItemId: row.productItemId as string,
    kind: row.kind as ProductItemKind,
    readableNumber: row.readableNumber as string,
    lifecycleState: row.lifecycleState as ProductItemLifecycleState,
  }));
}

/**
 * Aggregate the tasks linked to a product item, workspace-scoped. Returns
 * `[]` if the item has no linked tasks or exists in another workspace.
 * Used by the product-item detail view's `taskSummary` aggregation; the
 * per-status breakdown is computed by the caller from these rows.
 */
export function listProductItemTasks(
  db: SqliteDb,
  workspaceId: string,
  productItemId: string,
): { id: string; readableNumber: string; title: string; status: ProductTaskStatus }[] {
  const rows = db
    .prepare(
      `SELECT t.id, t.readable_number AS readableNumber, t.title, t.status
         FROM product_tasks t
         JOIN task_product_items l ON l.task_id = t.id
        WHERE l.workspace_id = ? AND l.product_item_id = ?`,
    )
    .all(workspaceId, productItemId) as DbRow[];
  return rows.map((row) => ({
    id: row.id as string,
    readableNumber: row.readableNumber as string,
    title: row.title as string,
    status: row.status as ProductTaskStatus,
  }));
}

/**
 * Link a bug to a requirement via `bug_requirement_associations`. The table
 * has no per-side uniqueness (m:n) — many bugs may trace to one requirement
 * and vice versa. Workspace-scoped for traceability; the route layer (Task 14)
 * is responsible for verifying both items exist in this workspace before
 * calling.
 */
export function linkBugRequirement(
  db: SqliteDb,
  input: {
    workspaceId: string;
    bugId: string;
    requirementId: string;
    creatorMembershipId: string;
  },
): void {
  db.prepare(
    `INSERT INTO bug_requirement_associations (
       workspace_id, bug_id, requirement_id, creator_membership_id, created_at
     ) VALUES (?, ?, ?, ?, ?)`,
  ).run(
    input.workspaceId,
    input.bugId,
    input.requirementId,
    input.creatorMembershipId,
    now(),
  );
}
