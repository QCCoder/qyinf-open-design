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
  getProductItemDetail,
  listProductItems,
  updateProductItemLifecycle,
} from '../src/db-product.js';

function seed(db: ReturnType<typeof openDatabase>) {
  migrateProductTables(db);
  insertWorkspace(db, { id: 'ws_a', name: 'A', slug: 'a' });
  insertUser(db, { id: 'usr_1', identityLabel: 'alice' });
  insertMembership(db, {
    id: 'mem_1',
    workspaceId: 'ws_a',
    userId: 'usr_1',
    role: 'developer',
  });
}

describe('db-product items', () => {
  let tmp: string;
  let db: ReturnType<typeof openDatabase>;

  beforeEach(() => {
    tmp = mkdtempSync(path.join(os.tmpdir(), 'od-pi-'));
    db = openDatabase(path.join(tmp, 'projects'), { dataDir: path.join(tmp, '.od') });
    seed(db);
  });

  afterEach(() => {
    closeDatabase();
    rmSync(tmp, { recursive: true, force: true });
  });

  it('creates a requirement as draft and reads it back with aggregation', () => {
    const r = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G',
      readableNumber: 'REQ-1',
    });
    const detail = getProductItemDetail(db, 'ws_a', r.id);
    expect(detail?.lifecycleState).toBe('draft');
    expect(detail?.requirement?.goal).toBe('G');
    expect(detail?.taskSummary.total).toBe(0);
  });

  it('creates a bug as draft and reads it back with aggregation', () => {
    const b = insertBug(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      symptom: 'S',
      readableNumber: 'BUG-1',
      environment: 'prod',
      reproduction: 'open it',
      expectedBehavior: 'works',
      verification: 'see it work',
    });
    const detail = getProductItemDetail(db, 'ws_a', b.id);
    expect(detail?.lifecycleState).toBe('draft');
    expect(detail?.kind).toBe('bug');
    expect(detail?.bug?.symptom).toBe('S');
    expect(detail?.bug?.environment).toBe('prod');
    expect(detail?.bug?.reproduction).toBe('open it');
    expect(detail?.bug?.expectedBehavior).toBe('works');
    expect(detail?.bug?.verification).toBe('see it work');
    expect(detail?.requirement).toBeNull();
  });

  it('cross-workspace detail lookup returns undefined', () => {
    const r = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G',
      readableNumber: 'REQ-1',
    });
    expect(getProductItemDetail(db, 'ws_b', r.id)).toBeUndefined();
  });

  it('updates lifecycle with optimistic version (active -> closed with resolution)', () => {
    const r = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G',
      readableNumber: 'REQ-1',
      ownerMembershipId: 'mem_1',
    });
    // draft -> active
    updateProductItemLifecycle(db, 'ws_a', r.id, {
      from: 'draft',
      to: 'active',
      version: 1,
    });
    const active = getProductItemDetail(db, 'ws_a', r.id);
    expect(active?.lifecycleState).toBe('active');
    expect(active?.version).toBe(2);
    expect(active?.closedAt).toBeNull();
    // active -> closed with resolution
    updateProductItemLifecycle(db, 'ws_a', r.id, {
      from: 'active',
      to: 'closed',
      version: 2,
      resolution: 'shipped',
    });
    const closed = getProductItemDetail(db, 'ws_a', r.id);
    expect(closed?.lifecycleState).toBe('closed');
    expect(closed?.version).toBe(3);
    expect(closed?.resolution).toBe('shipped');
    expect(closed?.closedAt).not.toBeNull();
    // closed -> archived
    updateProductItemLifecycle(db, 'ws_a', r.id, {
      from: 'closed',
      to: 'archived',
      version: 3,
    });
    const archived = getProductItemDetail(db, 'ws_a', r.id);
    expect(archived?.lifecycleState).toBe('archived');
    expect(archived?.archivedAt).not.toBeNull();
    // archived -> active (restore)
    updateProductItemLifecycle(db, 'ws_a', r.id, {
      from: 'archived',
      to: 'active',
      version: 4,
    });
    expect(getProductItemDetail(db, 'ws_a', r.id)?.lifecycleState).toBe('active');
  });

  it('rejects stale version on lifecycle update', () => {
    const r = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G',
      readableNumber: 'REQ-1',
      ownerMembershipId: 'mem_1',
    });
    updateProductItemLifecycle(db, 'ws_a', r.id, {
      from: 'draft',
      to: 'active',
      version: 1,
    });
    expect(() =>
      updateProductItemLifecycle(db, 'ws_a', r.id, {
        from: 'draft',
        to: 'active',
        version: 1,
      }),
    ).toThrow(); // stale version + wrong from-state
  });

  it('rejects illegal transition via assertTransition', () => {
    const r = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G',
      readableNumber: 'REQ-1',
      ownerMembershipId: 'mem_1',
    });
    expect(() =>
      updateProductItemLifecycle(db, 'ws_a', r.id, {
        from: 'draft',
        to: 'archived',
        version: 1,
      }),
    ).toThrow(/illegal product item lifecycle transition/);
  });

  it('rejects lifecycle update on cross-workspace id (no row matched)', () => {
    const r = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G',
      readableNumber: 'REQ-1',
      ownerMembershipId: 'mem_1',
    });
    expect(() =>
      updateProductItemLifecycle(db, 'ws_b', r.id, {
        from: 'draft',
        to: 'active',
        version: 1,
      }),
    ).toThrow(/PRODUCT_ITEM_NOT_FOUND or version conflict/);
  });

  it('lists items filtered by kind', () => {
    insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G',
      readableNumber: 'REQ-1',
    });
    insertBug(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      symptom: 'S',
      readableNumber: 'BUG-1',
    });
    expect(listProductItems(db, 'ws_a', { kind: 'bug' })).toHaveLength(1);
    expect(listProductItems(db, 'ws_a', { kind: 'requirement' })).toHaveLength(1);
    expect(listProductItems(db, 'ws_a', {})).toHaveLength(2);
  });

  it('lists items filtered by lifecycle and owner', () => {
    const r = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G',
      readableNumber: 'REQ-1',
      ownerMembershipId: 'mem_1',
    });
    insertBug(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      symptom: 'S',
      readableNumber: 'BUG-1',
    });
    expect(
      listProductItems(db, 'ws_a', { lifecycle: 'draft' }),
    ).toHaveLength(2);
    updateProductItemLifecycle(db, 'ws_a', r.id, {
      from: 'draft',
      to: 'active',
      version: 1,
    });
    expect(
      listProductItems(db, 'ws_a', { lifecycle: 'active' }),
    ).toHaveLength(1);
    expect(
      listProductItems(db, 'ws_a', { ownerMembershipId: 'mem_1' }),
    ).toHaveLength(1);
    // cross-workspace list returns empty
    expect(listProductItems(db, 'ws_b', {})).toHaveLength(0);
    void r;
  });
});
