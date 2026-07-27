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
  insertLabel,
  insertRequirement,
  insertBug,
  getProductItemDetail,
  getProductItemLabels,
  listProductItems,
  updateProductItemLifecycle,
  setProductItemOwner,
  setProductItemLabels,
  updateRequirementDetail,
  updateBugDetail,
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

  // ---------- Task 9 fix: owner, labels, detail CRUD ----------

  it('setProductItemOwner sets and clears the owner and bumps version', () => {
    const r = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G',
      readableNumber: 'REQ-1',
    });
    expect(getProductItemDetail(db, 'ws_a', r.id)?.ownerMembershipId).toBeNull();
    expect(getProductItemDetail(db, 'ws_a', r.id)?.version).toBe(1);

    // Set owner against current version 1.
    setProductItemOwner(db, 'ws_a', r.id, 'mem_1', 1);
    const afterSet = getProductItemDetail(db, 'ws_a', r.id);
    expect(afterSet?.ownerMembershipId).toBe('mem_1');
    expect(afterSet?.version).toBe(2);

    // Clear owner against version 2.
    setProductItemOwner(db, 'ws_a', r.id, null, 2);
    const afterClear = getProductItemDetail(db, 'ws_a', r.id);
    expect(afterClear?.ownerMembershipId).toBeNull();
    expect(afterClear?.version).toBe(3);
  });

  it('setProductItemLabels accepts valid workspace labels and rejects foreign labels', () => {
    insertLabel(db, {
      id: 'lbl_a',
      workspaceId: 'ws_a',
      name: 'A',
      color: '#f00',
    });
    // Seed a second workspace with its own label.
    insertWorkspace(db, { id: 'ws_b', name: 'B', slug: 'b' });
    insertLabel(db, {
      id: 'lbl_b',
      workspaceId: 'ws_b',
      name: 'B',
      color: '#0f0',
    });

    const r = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G',
      readableNumber: 'REQ-1',
    });

    // Empty label set is allowed and clears existing rows.
    const initial = setProductItemLabels(db, 'ws_a', r.id, [], 1);
    expect(initial).toEqual([]);
    expect(getProductItemDetail(db, 'ws_a', r.id)?.version).toBe(2);

    // Valid workspace label sets and reads back via getProductItemLabels.
    const labels = setProductItemLabels(db, 'ws_a', r.id, ['lbl_a'], 2);
    expect(labels).toHaveLength(1);
    expect(labels[0]?.id).toBe('lbl_a');
    expect(getProductItemLabels(db, 'ws_a', r.id)).toHaveLength(1);
    expect(getProductItemDetail(db, 'ws_a', r.id)?.version).toBe(3);

    // Reject a label that belongs to another workspace.
    expect(() =>
      setProductItemLabels(db, 'ws_a', r.id, ['lbl_b'], 3),
    ).toThrow(/LABEL_NOT_FOUND/);
    // Reject a non-existent label id.
    expect(() =>
      setProductItemLabels(db, 'ws_a', r.id, ['lbl_does_not_exist'], 3),
    ).toThrow(/LABEL_NOT_FOUND/);
  });

  it('updateRequirementDetail updates provided fields and bumps version', () => {
    const r = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G1',
      background: 'ctx',
      acceptanceCriteria: 'ac',
      readableNumber: 'REQ-1',
    });
    const beforeVersion = getProductItemDetail(db, 'ws_a', r.id)?.version;
    expect(beforeVersion).toBe(1);

    // Partial patch: only goal changes; background + acceptanceCriteria stay.
    updateRequirementDetail(
      db,
      'ws_a',
      r.id,
      { goal: 'G2' },
      1,
    );
    const after = getProductItemDetail(db, 'ws_a', r.id);
    expect(after?.requirement?.goal).toBe('G2');
    expect(after?.requirement?.background).toBe('ctx');
    expect(after?.requirement?.acceptanceCriteria).toBe('ac');
    expect(after?.version).toBe(2);

    // Updating a bug id via the requirement path throws (wrong kind).
    const b = insertBug(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      symptom: 'S',
      readableNumber: 'BUG-1',
    });
    expect(() =>
      updateRequirementDetail(db, 'ws_a', b.id, { goal: 'x' }, 1),
    ).toThrow(/PRODUCT_ITEM_NOT_FOUND or not a requirement/);
  });

  it('updateBugDetail updates provided fields and bumps version', () => {
    const b = insertBug(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      symptom: 'S1',
      environment: 'prod',
      reproduction: 'r',
      expectedBehavior: 'e',
      verification: 'v',
      readableNumber: 'BUG-1',
    });
    updateBugDetail(db, 'ws_a', b.id, { symptom: 'S2' }, 1);
    const after = getProductItemDetail(db, 'ws_a', b.id);
    expect(after?.bug?.symptom).toBe('S2');
    // Untouched fields persist.
    expect(after?.bug?.environment).toBe('prod');
    expect(after?.bug?.reproduction).toBe('r');
    expect(after?.version).toBe(2);

    // Updating a requirement id via the bug path throws (wrong kind).
    const r = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G',
      readableNumber: 'REQ-1',
    });
    expect(() =>
      updateBugDetail(db, 'ws_a', r.id, { symptom: 'x' }, 1),
    ).toThrow(/PRODUCT_ITEM_NOT_FOUND or not a bug/);
  });

  it('optimistic version mismatch throws on owner/labels/detail updates', () => {
    const r = insertRequirement(db, {
      workspaceId: 'ws_a',
      creatorMembershipId: 'mem_1',
      goal: 'G',
      readableNumber: 'REQ-1',
    });
    // Stale version (current is 1, we pass 99).
    expect(() => setProductItemOwner(db, 'ws_a', r.id, 'mem_1', 99)).toThrow(
      /PRODUCT_ITEM_NOT_FOUND or version conflict/,
    );
    expect(() =>
      setProductItemLabels(db, 'ws_a', r.id, [], 99),
    ).toThrow(/PRODUCT_ITEM_NOT_FOUND or version conflict/);
    expect(() =>
      updateRequirementDetail(db, 'ws_a', r.id, { goal: 'G2' }, 99),
    ).toThrow(/PRODUCT_ITEM_NOT_FOUND or version conflict/);
    // Cross-workspace owner update also falls through to the optimistic guard.
    expect(() => setProductItemOwner(db, 'ws_b', r.id, 'mem_1', 1)).toThrow(
      /PRODUCT_ITEM_NOT_FOUND or version conflict/,
    );
  });
});
