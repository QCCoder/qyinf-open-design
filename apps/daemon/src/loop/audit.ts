import type Database from 'better-sqlite3';
import type { Express } from 'express';
import { randomUUID } from 'node:crypto';

type SqliteDb = Database.Database;

export interface AuditEventRow {
  id: string;
  workspaceId: string | null;
  actor: 'local' | 'system';
  actorUserId: string | null;
  objectType: string;
  objectId: string;
  eventType: string;
  beforeState: unknown;
  afterState: unknown;
  context: unknown;
  createdAt: number;
}

const AUDIT_COLS = `
  id, workspace_id AS workspaceId, actor, actor_user_id AS actorUserId,
  object_type AS objectType, object_id AS objectId, event_type AS eventType,
  before_state AS beforeState, after_state AS afterState, context,
  created_at AS createdAt
`;

export interface AppendAuditInput {
  workspaceId: string | null;
  actor?: 'local' | 'system';
  actorUserId?: string | null;
  objectType: string;
  objectId: string;
  eventType: string;
  beforeState?: unknown;
  afterState?: unknown;
  context?: unknown;
}

export function appendAuditEvent(db: SqliteDb, input: AppendAuditInput): AuditEventRow {
  const row = {
    id: randomUUID(),
    workspace_id: input.workspaceId,
    actor: input.actor ?? 'local',
    actor_user_id: input.actorUserId ?? null,
    object_type: input.objectType,
    object_id: input.objectId,
    event_type: input.eventType,
    before_state: JSON.stringify(input.beforeState ?? null),
    after_state: JSON.stringify(input.afterState ?? null),
    context: JSON.stringify(input.context ?? null),
    created_at: Date.now(),
  };
  db.prepare(
    `INSERT INTO audit_log
      (id, workspace_id, actor, actor_user_id, object_type, object_id, event_type, before_state, after_state, context, created_at)
     VALUES (@id, @workspace_id, @actor, @actor_user_id, @object_type, @object_id, @event_type, @before_state, @after_state, @context, @created_at)`,
  ).run(row);
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    actor: row.actor as 'local' | 'system',
    actorUserId: row.actor_user_id,
    objectType: row.object_type,
    objectId: row.object_id,
    eventType: row.event_type,
    beforeState: JSON.parse(row.before_state),
    afterState: JSON.parse(row.after_state),
    context: JSON.parse(row.context),
    createdAt: row.created_at,
  };
}

export function listAuditEvents(
  db: SqliteDb,
  workspaceId: string,
  filters: { objectType?: string; eventType?: string } = {},
): AuditEventRow[] {
  const where = ['workspace_id = ?'];
  const params: unknown[] = [workspaceId];
  if (filters.objectType) {
    where.push('object_type = ?');
    params.push(filters.objectType);
  }
  if (filters.eventType) {
    where.push('event_type = ?');
    params.push(filters.eventType);
  }
  // rowid DESC breaks ties when multiple events share the same millisecond
  // (Date.now() resolution), keeping newest-insert first deterministically.
  return db
    .prepare(`SELECT ${AUDIT_COLS} FROM audit_log WHERE ${where.join(' AND ')} ORDER BY created_at DESC, rowid DESC`)
    .all(...params) as AuditEventRow[];
}

export interface AuditRouteDeps {
  db: SqliteDb;
}

export function registerAuditRoutes(app: Express, deps: AuditRouteDeps): void {
  app.get('/api/workspaces/:workspaceId/audit', (req, res) => {
    const filters: { objectType?: string; eventType?: string } = {};
    if (typeof req.query.object_type === 'string') filters.objectType = req.query.object_type;
    if (typeof req.query.event_type === 'string') filters.eventType = req.query.event_type;
    res.json({ events: listAuditEvents(deps.db, req.params.workspaceId, filters) });
  });
}
