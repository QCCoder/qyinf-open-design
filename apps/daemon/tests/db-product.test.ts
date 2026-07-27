import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, openDatabase } from '../src/db.js';
import {
  migrateProductTables,
  insertWorkspace,
  getWorkspace,
  insertUser,
  insertMembership,
  getMembership,
  insertLabel,
  listLabels,
  nextReadableNumber,
} from '../src/db-product.js';

describe('db-product workspace/membership/label', () => {
  let tmp: string;
  let db: ReturnType<typeof openDatabase>;

  beforeEach(() => {
    tmp = mkdtempSync(path.join(os.tmpdir(), 'od-product-'));
    db = openDatabase(path.join(tmp, 'projects'), { dataDir: path.join(tmp, '.od') });
    migrateProductTables(db);
  });

  afterEach(() => {
    closeDatabase();
    rmSync(tmp, { recursive: true, force: true });
  });

  it('inserts and reads a workspace + membership + label', () => {
    const ws = insertWorkspace(db, { id: 'ws_a', name: 'A', slug: 'a' });
    expect(ws?.slug).toBe('a');
    expect(getWorkspace(db, 'ws_a')?.slug).toBe('a');
    insertUser(db, { id: 'usr_1', identityLabel: 'alice' });
    const mem = insertMembership(db, {
      id: 'mem_1',
      workspaceId: 'ws_a',
      userId: 'usr_1',
      role: 'developer',
    });
    expect(mem?.userId).toBe('usr_1');
    expect(getMembership(db, 'ws_a', 'mem_1')?.userId).toBe('usr_1');
    expect(() => getMembership(db, 'ws_b', 'mem_1')).not.toThrow(); // returns undefined, cross-ws not found
    expect(getMembership(db, 'ws_b', 'mem_1')).toBeUndefined();
    const lbl = insertLabel(db, { id: 'lbl_1', workspaceId: 'ws_a', name: 'p0', color: '#f00' });
    expect(lbl?.name).toBe('p0');
    expect(listLabels(db, 'ws_a')).toHaveLength(1);
    expect(() =>
      insertLabel(db, { id: 'lbl_2', workspaceId: 'ws_a', name: 'p0', color: '#0f0' }),
    ).toThrow(); // unique name per workspace
  });

  it('readable numbers increment per workspace+kind', () => {
    insertWorkspace(db, { id: 'ws_a', name: 'A', slug: 'a' });
    expect(nextReadableNumber(db, 'ws_a', 'requirement')).toBe(1);
    expect(nextReadableNumber(db, 'ws_a', 'requirement')).toBe(2);
    expect(nextReadableNumber(db, 'ws_a', 'bug')).toBe(1); // independent kind counter
    expect(nextReadableNumber(db, 'ws_a', 'requirement')).toBe(3);
  });
});
