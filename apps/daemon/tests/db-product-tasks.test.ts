import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, openDatabase } from '../src/db.js';
import {
  migrateProductTables,
  insertWorkspace,
  insertUser,
  insertMembership,
  insertRequirement,
  insertBug,
  insertProductTask,
  getProductTask,
  listProductTasks,
  updateProductTask,
  linkTaskProductItem,
  unlinkTaskProductItem,
  listTaskProductItems,
  listProductItemTasks,
  linkBugRequirement,
} from '../src/db-product.js';

describe('db-product tasks + associations', () => {
  let tmp: string;
  let db: ReturnType<typeof openDatabase>;

  beforeEach(() => {
    tmp = mkdtempSync(path.join(os.tmpdir(), 'od-pt-'));
    db = openDatabase(path.join(tmp, 'projects'), { dataDir: path.join(tmp, '.od') });
    migrateProductTables(db);
    insertWorkspace(db, { id: 'ws_a', name: 'A', slug: 'a' });
    insertUser(db, { id: 'usr_1', identityLabel: 'alice' });
    insertMembership(db, {
      id: 'mem_1',
      workspaceId: 'ws_a',
      userId: 'usr_1',
      role: 'developer',
    });
  });

  afterEach(() => {
    closeDatabase();
    rmSync(tmp, { recursive: true, force: true });
  });

  it('creates a task pending by default with medium priority', () => {
    const t = insertProductTask(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      title: 'T',
      readableNumber: 'TASK-1',
    });
    const row = getProductTask(db, 'ws_a', t.id);
    expect(row?.status).toBe('pending');
    expect(row?.priority).toBe('medium');
    expect(row?.title).toBe('T');
    expect(row?.readableNumber).toBe('TASK-1');
    expect(row?.version).toBe(1);
  });

  it('creates a task pending and links one requirement + one bug', () => {
    const r = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G',
      readableNumber: 'REQ-1',
      ownerMembershipId: 'mem_1',
    });
    const b = insertBug(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      symptom: 'S',
      readableNumber: 'BUG-1',
    });
    const t = insertProductTask(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      title: 'T',
      readableNumber: 'TASK-1',
    });
    linkTaskProductItem(db, {
      workspaceId: 'ws_a',
      taskId: t.id,
      productItemId: r.id,
      kind: 'requirement',
      creatorMembershipId: 'mem_1',
    });
    linkTaskProductItem(db, {
      workspaceId: 'ws_a',
      taskId: t.id,
      productItemId: b.id,
      kind: 'bug',
      creatorMembershipId: 'mem_1',
    });
    expect(listTaskProductItems(db, 'ws_a', t.id)).toHaveLength(2);
  });

  it('rejects a second same-kind link via unique(task_id, kind)', () => {
    const r1 = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G1',
      readableNumber: 'REQ-1',
    });
    const r2 = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G2',
      readableNumber: 'REQ-2',
    });
    const t = insertProductTask(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      title: 'T',
      readableNumber: 'TASK-1',
    });
    linkTaskProductItem(db, {
      workspaceId: 'ws_a',
      taskId: t.id,
      productItemId: r1.id,
      kind: 'requirement',
      creatorMembershipId: 'mem_1',
    });
    expect(() =>
      linkTaskProductItem(db, {
        workspaceId: 'ws_a',
        taskId: t.id,
        productItemId: r2.id,
        kind: 'requirement',
        creatorMembershipId: 'mem_1',
      }),
    ).toThrow();
  });

  it('aggregates tasks under a product item', () => {
    const r = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G',
      readableNumber: 'REQ-1',
    });
    const t = insertProductTask(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      title: 'T',
      readableNumber: 'TASK-1',
    });
    linkTaskProductItem(db, {
      workspaceId: 'ws_a',
      taskId: t.id,
      productItemId: r.id,
      kind: 'requirement',
      creatorMembershipId: 'mem_1',
    });
    expect(listProductItemTasks(db, 'ws_a', r.id)).toHaveLength(1);
  });

  it('unlinkTaskProductItem removes the link', () => {
    const r = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G',
      readableNumber: 'REQ-1',
    });
    const t = insertProductTask(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      title: 'T',
      readableNumber: 'TASK-1',
    });
    linkTaskProductItem(db, {
      workspaceId: 'ws_a',
      taskId: t.id,
      productItemId: r.id,
      kind: 'requirement',
      creatorMembershipId: 'mem_1',
    });
    expect(listTaskProductItems(db, 'ws_a', t.id)).toHaveLength(1);
    unlinkTaskProductItem(db, 'ws_a', t.id, r.id);
    expect(listTaskProductItems(db, 'ws_a', t.id)).toHaveLength(0);
    expect(listProductItemTasks(db, 'ws_a', r.id)).toHaveLength(0);
  });

  it('linkBugRequirement connects a bug to a requirement', () => {
    const r = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G',
      readableNumber: 'REQ-1',
    });
    const b = insertBug(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      symptom: 'S',
      readableNumber: 'BUG-1',
    });
    expect(() =>
      linkBugRequirement(db, {
        workspaceId: 'ws_a',
        bugId: b.id,
        requirementId: r.id,
        creatorMembershipId: 'mem_1',
      }),
    ).not.toThrow();
  });

  it('updateProductTask applies patch fields and bumps version', () => {
    const t = insertProductTask(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      title: 'T1',
      readableNumber: 'TASK-1',
    });
    updateProductTask(db, 'ws_a', t.id, {
      version: 1,
      title: 'T2',
      status: 'in_progress',
      priority: 'high',
    });
    const after = getProductTask(db, 'ws_a', t.id);
    expect(after?.title).toBe('T2');
    expect(after?.status).toBe('in_progress');
    expect(after?.priority).toBe('high');
    expect(after?.version).toBe(2);
  });

  it('updateProductTask throws on stale version (changes === 0)', () => {
    const t = insertProductTask(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      title: 'T',
      readableNumber: 'TASK-1',
    });
    expect(() =>
      updateProductTask(db, 'ws_a', t.id, { version: 99, title: 'x' }),
    ).toThrow(/PRODUCT_TASK_NOT_FOUND or version conflict/);
  });

  it('updateProductTask throws on cross-workspace id (no row matched)', () => {
    const t = insertProductTask(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      title: 'T',
      readableNumber: 'TASK-1',
    });
    expect(() =>
      updateProductTask(db, 'ws_b', t.id, { version: 1, title: 'x' }),
    ).toThrow(/PRODUCT_TASK_NOT_FOUND or version conflict/);
  });

  it('getProductTask and listProductTasks do not leak across workspaces', () => {
    insertProductTask(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      title: 'T',
      readableNumber: 'TASK-1',
    });
    const t = insertProductTask(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      title: 'T2',
      readableNumber: 'TASK-2',
    });
    expect(getProductTask(db, 'ws_b', t.id)).toBeUndefined();
    expect(listProductTasks(db, 'ws_b')).toEqual([]);
    // sanity: same workspace sees both
    expect(listProductTasks(db, 'ws_a')).toHaveLength(2);
  });
});
