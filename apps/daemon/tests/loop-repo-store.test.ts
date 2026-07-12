import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { closeDatabase, openDatabase } from '../src/db.js';
import { insertWorkspace } from '../src/loop/persistence.js';
import {
  insertRepo,
  listRepos,
  getRepo,
  getRepoForWorkspace,
  countReposByKind,
  updateRepoSync,
  deleteRepo,
} from '../src/loop/persistence.js';

describe('loop repo store', () => {
  let tempDir: string;
  let db: ReturnType<typeof openDatabase>;
  let wsId: string;

  beforeEach(() => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-repo-store-'));
    db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
  });
  afterEach(() => {
    closeDatabase();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('inserts and lists repos for a workspace', () => {
    insertRepo(db, { id: 'r1', workspaceId: wsId, kind: 'code', sourceType: 'git', sourceRef: 'https://x/y', authScope: null, localRoot: '/tmp/r1' });
    insertRepo(db, { id: 'r2', workspaceId: wsId, kind: 'code', sourceType: 'local', sourceRef: '/some/path', authScope: null, localRoot: '/some/path' });
    const repos = listRepos(db, wsId);
    expect(repos.map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(repos[0]).toMatchObject({ kind: 'code', sourceType: 'git', syncStatus: 'idle', lastSyncedAt: null });
  });

  it('counts by kind (knowledge ≤1 guard data)', () => {
    insertRepo(db, { id: 'r1', workspaceId: wsId, kind: 'code', sourceType: 'git', sourceRef: 'u', authScope: null, localRoot: '/r1' });
    insertRepo(db, { id: 'k1', workspaceId: wsId, kind: 'knowledge', sourceType: 'git', sourceRef: 'u2', authScope: null, localRoot: '/k1' });
    expect(countReposByKind(db, wsId, 'code')).toBe(1);
    expect(countReposByKind(db, wsId, 'knowledge')).toBe(1);
  });

  it('updates sync status + error, and resolves scoped repo lookups', () => {
    insertRepo(db, { id: 'r1', workspaceId: wsId, kind: 'code', sourceType: 'git', sourceRef: 'u', authScope: null, localRoot: '/r1' });
    updateRepoSync(db, 'r1', { status: 'ok' });
    expect(getRepo(db, 'r1')?.syncStatus).toBe('ok');
    expect(getRepo(db, 'r1')?.lastSyncedAt).toBeGreaterThan(0);
    updateRepoSync(db, 'r1', { status: 'error', error: 'boom' });
    expect(getRepo(db, 'r1')?.syncStatus).toBe('error');
    expect(getRepo(db, 'r1')?.syncError).toBe('boom');
    expect(getRepoForWorkspace(db, wsId, 'r1')?.id).toBe('r1');
    expect(getRepoForWorkspace(db, 'other-ws', 'r1')).toBeNull();
  });

  it('deletes a repo row', () => {
    insertRepo(db, { id: 'r1', workspaceId: wsId, kind: 'code', sourceType: 'git', sourceRef: 'u', authScope: null, localRoot: '/r1' });
    deleteRepo(db, 'r1');
    expect(getRepo(db, 'r1')).toBeNull();
  });
});
