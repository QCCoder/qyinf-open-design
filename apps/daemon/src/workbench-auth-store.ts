import Database from 'better-sqlite3';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { SessionUser } from '@open-design/contracts';

type SqliteDb = Database.Database;

export interface WorkbenchTeamMembership {
  id: string;
  name: string;
  role: 'owner' | 'member';
}

export interface WorkbenchAuthStore {
  authenticate(email: string, password: string): SessionUser | null;
  getUser(userId: string): SessionUser | null;
  listTeamsForUser(userId: string): WorkbenchTeamMembership[];
}

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  password_hash: string;
}

interface TeamMembershipRow {
  id: string;
  name: string;
  role: 'owner' | 'member';
}

export function hashWorkbenchPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyWorkbenchPassword(password: string, encoded: string): boolean {
  const [salt, expectedHex] = encoded.split(':');
  if (!salt || !expectedHex) return false;
  const actual = Buffer.from(scryptSync(password, salt, 64).toString('hex'), 'utf8');
  const expected = Buffer.from(expectedHex, 'utf8');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function rowToUser(row: UserRow | undefined): SessionUser | null {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    avatarUrl: row.avatar_url ?? null,
  };
}

function openWorkbenchAuthDb(dataDir: string): SqliteDb {
  mkdirSync(dataDir, { recursive: true });
  const db = new Database(join(dataDir, 'workbench-auth.sqlite'));
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS wb_users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      avatar_url TEXT,
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wb_teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wb_team_members (
      team_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (team_id, user_id)
    );
  `);
  return db;
}

function seedWorkbenchAuthDb(db: SqliteDb): void {
  const now = Date.now();
  const ownerHash = hashWorkbenchPassword('devpass123');
  const teammateHash = hashWorkbenchPassword('devpass123');

  db.prepare(
    `INSERT OR IGNORE INTO wb_users (id, email, display_name, avatar_url, password_hash, created_at, updated_at)
     VALUES (?, ?, ?, NULL, ?, ?, ?)`,
  ).run('user-owner', 'owner@example.com', 'Owner', ownerHash, now, now);
  db.prepare(
    `INSERT OR IGNORE INTO wb_users (id, email, display_name, avatar_url, password_hash, created_at, updated_at)
     VALUES (?, ?, ?, NULL, ?, ?, ?)`,
  ).run('user-teammate', 'teammate@example.com', 'Teammate', teammateHash, now, now);

  db.prepare(
    `INSERT OR IGNORE INTO wb_teams (id, name, created_at)
     VALUES (?, ?, ?)`,
  ).run('team-default', '团队的', now);

  db.prepare(
    `INSERT OR IGNORE INTO wb_team_members (team_id, user_id, role, created_at)
     VALUES (?, ?, ?, ?)`,
  ).run('team-default', 'user-owner', 'owner', now);
}

export function createWorkbenchAuthStore(opts: { dataDir: string }): WorkbenchAuthStore {
  const db = openWorkbenchAuthDb(opts.dataDir);
  seedWorkbenchAuthDb(db);

  return {
    authenticate(email, password) {
      const safeEmail = email.trim().toLowerCase();
      const row = db
        .prepare('SELECT id, email, display_name, avatar_url, password_hash FROM wb_users WHERE email = ?')
        .get(safeEmail) as UserRow | undefined;
      if (!row) return null;
      if (!verifyWorkbenchPassword(password, row.password_hash)) return null;
      return rowToUser(row);
    },

    getUser(userId) {
      const row = db
        .prepare('SELECT id, email, display_name, avatar_url, password_hash FROM wb_users WHERE id = ?')
        .get(userId) as UserRow | undefined;
      return rowToUser(row);
    },

    listTeamsForUser(userId) {
      return db
        .prepare(
          `SELECT t.id, t.name, m.role
             FROM wb_teams t
             JOIN wb_team_members m ON m.team_id = t.id
            WHERE m.user_id = ?
            ORDER BY t.created_at ASC`,
        )
        .all(userId) as TeamMembershipRow[];
    },
  };
}
