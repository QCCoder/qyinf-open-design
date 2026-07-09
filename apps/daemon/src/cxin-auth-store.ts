import Database from 'better-sqlite3';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { CxinInviteSummary, CxinSessionUser } from '@open-design/contracts';

type SqliteDb = Database.Database;

export interface CxinTeamMembership {
  id: string;
  name: string;
  role: 'owner' | 'member';
}

export interface CxinAuthStore {
  authenticate(email: string, password: string): CxinSessionUser | null;
  getUser(userId: string): CxinSessionUser | null;
  listTeamsForUser(userId: string): CxinTeamMembership[];
  createInvite(teamId: string, email: string): CxinInviteSummary | null;
  acceptInvite(token: string, userId: string): CxinInviteSummary | null;
  projectOwnerKind(projectId: string, userId: string): 'mine' | 'team';
  projectTeamId(projectId: string): string | null;
}

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
}

interface TeamMembershipRow {
  id: string;
  name: string;
  role: 'owner' | 'member';
}

interface InviteRow {
  id: string;
  team_id: string;
  email: string;
  token: string;
  status: 'pending' | 'accepted';
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, encoded: string): boolean {
  const [salt, expectedHex] = encoded.split(':');
  if (!salt || !expectedHex) return false;
  const actual = Buffer.from(scryptSync(password, salt, 64).toString('hex'), 'utf8');
  const expected = Buffer.from(expectedHex, 'utf8');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function rowToUser(row: UserRow | undefined): CxinSessionUser | null {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
  };
}

function rowToInvite(row: InviteRow | undefined): CxinInviteSummary | null {
  if (!row) return null;
  return {
    id: row.id,
    teamId: row.team_id,
    email: row.email,
    token: row.token,
    status: row.status,
  };
}

function openAuthDb(dataDir: string): SqliteDb {
  mkdirSync(dataDir, { recursive: true });
  const db = new Database(join(dataDir, 'cxin-auth.sqlite'));
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS cxin_users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cxin_teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cxin_team_memberships (
      team_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (team_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS cxin_invites (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL,
      email TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL,
      accepted_by_user_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cxin_project_assignments (
      project_id TEXT PRIMARY KEY,
      team_id TEXT
    );
  `);
  return db;
}

function seedAuthDb(db: SqliteDb): void {
  const now = Date.now();
  const ownerHash = hashPassword('devpass123');
  const teammateHash = hashPassword('devpass123');

  db.prepare(
    `INSERT OR IGNORE INTO cxin_users (id, email, display_name, password_hash, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run('user-owner', 'owner@example.com', 'Owner', ownerHash, now);
  db.prepare(
    `INSERT OR IGNORE INTO cxin_users (id, email, display_name, password_hash, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run('user-teammate', 'teammate@example.com', 'Teammate', teammateHash, now);

  db.prepare(
    `INSERT OR IGNORE INTO cxin_teams (id, name, created_at)
     VALUES (?, ?, ?)`,
  ).run('team-default', '团队的', now);

  db.prepare(
    `INSERT OR IGNORE INTO cxin_team_memberships (team_id, user_id, role, created_at)
     VALUES (?, ?, ?, ?)`,
  ).run('team-default', 'user-owner', 'owner', now);
}

export function createCxinAuthStore(opts: { dataDir: string }): CxinAuthStore {
  const db = openAuthDb(opts.dataDir);
  seedAuthDb(db);

  return {
    authenticate(email, password) {
      const safeEmail = email.trim().toLowerCase();
      const row = db
        .prepare('SELECT id, email, display_name, password_hash FROM cxin_users WHERE email = ?')
        .get(safeEmail) as UserRow | undefined;
      if (!row) return null;
      if (!verifyPassword(password, row.password_hash)) return null;
      return rowToUser(row);
    },

    getUser(userId) {
      const row = db
        .prepare('SELECT id, email, display_name, password_hash FROM cxin_users WHERE id = ?')
        .get(userId) as UserRow | undefined;
      return rowToUser(row);
    },

    listTeamsForUser(userId) {
      return db
        .prepare(
          `SELECT t.id, t.name, m.role
             FROM cxin_teams t
             JOIN cxin_team_memberships m ON m.team_id = t.id
            WHERE m.user_id = ?
            ORDER BY t.created_at ASC`,
        )
        .all(userId) as TeamMembershipRow[];
    },

    createInvite(teamId, email) {
      const team = db.prepare('SELECT id FROM cxin_teams WHERE id = ?').get(teamId) as { id: string } | undefined;
      if (!team) return null;
      const now = Date.now();
      const safeEmail = email.trim().toLowerCase();
      const existing = db
        .prepare(
          `SELECT id, team_id, email, token, status
             FROM cxin_invites
            WHERE team_id = ? AND email = ? AND status = 'pending'
            ORDER BY created_at DESC
            LIMIT 1`,
        )
        .get(teamId, safeEmail) as InviteRow | undefined;
      if (existing) return rowToInvite(existing);

      const row: InviteRow = {
        id: randomUUID(),
        team_id: teamId,
        email: safeEmail,
        token: randomBytes(24).toString('hex'),
        status: 'pending',
      };
      db.prepare(
        `INSERT INTO cxin_invites
         (id, team_id, email, token, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(row.id, row.team_id, row.email, row.token, row.status, now, now);
      return rowToInvite(row);
    },

    acceptInvite(token, userId) {
      const invite = db
        .prepare(
          `SELECT id, team_id, email, token, status
             FROM cxin_invites
            WHERE token = ?`,
        )
        .get(token) as InviteRow | undefined;
      if (!invite || invite.status !== 'pending') return null;

      const user = db
        .prepare('SELECT id, email, display_name, password_hash FROM cxin_users WHERE id = ?')
        .get(userId) as UserRow | undefined;
      if (!user || user.email !== invite.email) return null;

      const now = Date.now();
      db.prepare(
        `INSERT OR IGNORE INTO cxin_team_memberships (team_id, user_id, role, created_at)
         VALUES (?, ?, ?, ?)`,
      ).run(invite.team_id, userId, 'member', now);
      db.prepare(
        `UPDATE cxin_invites
            SET status = 'accepted',
                accepted_by_user_id = ?,
                updated_at = ?
          WHERE id = ?`,
      ).run(userId, now, invite.id);

      return rowToInvite({
        ...invite,
        status: 'accepted',
      });
    },

    projectOwnerKind(projectId, userId) {
      const teamId = this.projectTeamId(projectId);
      if (!teamId) return 'mine';
      const membership = db
        .prepare('SELECT 1 FROM cxin_team_memberships WHERE team_id = ? AND user_id = ?')
        .get(teamId, userId) as { 1: number } | undefined;
      return membership ? 'team' : 'mine';
    },

    projectTeamId(projectId) {
      const row = db
        .prepare('SELECT team_id FROM cxin_project_assignments WHERE project_id = ?')
        .get(projectId) as { team_id: string | null } | undefined;
      return row?.team_id ?? null;
    },
  };
}
