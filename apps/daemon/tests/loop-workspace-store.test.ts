import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { closeDatabase, openDatabase } from '../src/db.js';
import {
  insertWorkspace,
  listWorkspaces,
  getWorkspace,
  workspaceExists,
} from '../src/loop/persistence.js';

describe('loop workspace store', () => {
  let tempDir: string;
  let db: ReturnType<typeof openDatabase>;

  beforeEach(() => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-ws-store-'));
    db = openDatabase(tempDir, { dataDir: tempDir });
  });
  afterEach(() => {
    closeDatabase();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('inserts and reads back a workspace', () => {
    const ws = insertWorkspace(db, { name: 'Acme', storagePath: 'workspaces/acme' });
    expect(ws.id).toMatch(/.+/);
    expect(ws.name).toBe('Acme');
    expect(ws.storagePath).toBe('workspaces/acme');
    expect(typeof ws.createdAt).toBe('number');
    expect(getWorkspace(db, ws.id)).toEqual(ws);
  });

  it('lists workspaces oldest-first', () => {
    const a = insertWorkspace(db, { name: 'A', storagePath: 'a' });
    const b = insertWorkspace(db, { name: 'B', storagePath: 'b' });
    expect(listWorkspaces(db).map((w) => w.id)).toEqual([a.id, b.id]);
  });

  it('reports existence', () => {
    const ws = insertWorkspace(db, { name: 'Acme', storagePath: 'a' });
    expect(workspaceExists(db, ws.id)).toBe(true);
    expect(workspaceExists(db, 'nope')).toBe(false);
    expect(getWorkspace(db, 'nope')).toBeNull();
  });
});
