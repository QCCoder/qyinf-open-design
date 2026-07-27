import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import express from 'express';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  ProductItemDetailResponse,
  ProductItemListResponse,
} from '@open-design/contracts';
import { closeDatabase, openDatabase } from '../src/db.js';
import { migrateProductTables } from '../src/db-product.js';
import { registerProductRoutes } from '../src/routes/product/index.js';

async function start(app: express.Application): Promise<{ server: http.Server; baseUrl: string }> {
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

interface WorkspaceListResponse {
  workspaces: Array<{ id: string; name: string; slug: string; createdAt: number }>;
}
interface MembershipResponse {
  membership: {
    id: string;
    workspaceId: string;
    userId: string;
    role: string;
    status: string;
    createdAt: number;
  };
}
interface ProductItemResponse {
  productItem: {
    id: string;
    workspaceId: string;
    kind: 'requirement' | 'bug';
    readableNumber: string;
    creatorMembershipId: string;
    ownerMembershipId: string | null;
    lifecycleState: 'draft' | 'active' | 'closed' | 'archived';
    version: number;
    labels: unknown[];
    resolution: string | null;
    closedAt: number | null;
    archivedAt: number | null;
    requirement: {
      goal: string;
      background: string | null;
      acceptanceCriteria: string | null;
      decisionsJson: string;
    } | null;
    bug: {
      symptom: string;
      environment: string | null;
      reproduction: string | null;
      expectedBehavior: string | null;
      verification: string | null;
    } | null;
    taskSummary: { total: number; byStatus: Record<string, number> };
  };
}
interface ProductItemTasksResponse {
  tasks: Array<{ id: string; readableNumber: string; title: string; status: string }>;
}
interface ErrorResponse {
  error: { code: string; message: string };
}

describe('product item routes', () => {
  let tmp: string;
  let app: express.Application;
  let server: http.Server;
  let baseUrl: string;

  // Workspace A and B seeds; we resolve their dynamic ids through the list
  // endpoint because the routes generate `ws_<uuid>` ids.
  let wsAId: string;
  let wsBId: string;
  let memOwnerA: string; // owner membership in ws_a
  let memOwnerB: string; // owner membership in ws_b
  let memCreatorA: string; // creator membership in ws_a (separate from owner)

  beforeEach(async () => {
    tmp = mkdtempSync(path.join(os.tmpdir(), 'od-pi-'));
    const db = openDatabase(path.join(tmp, 'projects'), { dataDir: path.join(tmp, '.od') });
    migrateProductTables(db);
    app = express();
    app.use(express.json());
    registerProductRoutes(app, { db });
    ({ server, baseUrl } = await start(app));

    // Seed workspace A + B
    await fetch(`${baseUrl}/api/workspaces`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'A', slug: 'a' }),
    });
    await fetch(`${baseUrl}/api/workspaces`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'B', slug: 'b' }),
    });
    const list = (await (
      await fetch(`${baseUrl}/api/workspaces`)
    ).json()) as WorkspaceListResponse;
    wsAId = list.workspaces.find((w) => w.slug === 'a')!.id;
    wsBId = list.workspaces.find((w) => w.slug === 'b')!.id;

    // Seed memberships through the route so it goes through insertUser+insertMembership.
    // Owner in A (and creator in A so they are distinct memberships to mirror real flows).
    const ownerRespA = await fetch(`${baseUrl}/api/workspaces/${wsAId}/memberships`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId: 'usr_owner_a', identityLabel: 'owner-a', role: 'owner' }),
    });
    memOwnerA = ((await ownerRespA.json()) as MembershipResponse).membership.id;
    const creatorRespA = await fetch(`${baseUrl}/api/workspaces/${wsAId}/memberships`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId: 'usr_creator_a', identityLabel: 'creator-a', role: 'developer' }),
    });
    memCreatorA = ((await creatorRespA.json()) as MembershipResponse).membership.id;
    const ownerRespB = await fetch(`${baseUrl}/api/workspaces/${wsBId}/memberships`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId: 'usr_owner_b', identityLabel: 'owner-b', role: 'owner' }),
    });
    memOwnerB = ((await ownerRespB.json()) as MembershipResponse).membership.id;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    closeDatabase();
    rmSync(tmp, { recursive: true, force: true });
  });

  async function createRequirement(
    headers: Record<string, string>,
    body: Record<string, unknown>,
  ): Promise<{ status: number; json: ProductItemResponse | ErrorResponse }> {
    const r = await fetch(`${baseUrl}/api/product-items`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ kind: 'requirement', ...body }),
    });
    return { status: r.status, json: (await r.json()) as ProductItemResponse | ErrorResponse };
  }

  async function activate(
    headers: Record<string, string>,
    id: string,
    body: Record<string, unknown>,
  ): Promise<{ status: number; json: ProductItemResponse | ErrorResponse }> {
    const r = await fetch(`${baseUrl}/api/product-items/${id}/activate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    return { status: r.status, json: (await r.json()) as ProductItemResponse | ErrorResponse };
  }

  async function closeItem(
    headers: Record<string, string>,
    id: string,
    body: Record<string, unknown>,
  ): Promise<{ status: number; json: ProductItemResponse | ErrorResponse }> {
    const r = await fetch(`${baseUrl}/api/product-items/${id}/close`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    return { status: r.status, json: (await r.json()) as ProductItemResponse | ErrorResponse };
  }

  // Invariant 1: activate without owner → 409 PRODUCT_ITEM_OWNER_REQUIRED; with same-workspace owner → 200.
  it('rejects activate without owner with 409 PRODUCT_ITEM_OWNER_REQUIRED', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const created = await createRequirement(ctxA, {
      goal: 'G1',
      creatorMembershipId: memCreatorA,
    });
    expect(created.status).toBe(201);
    const id = (created.json as ProductItemResponse).productItem.id;

    const noOwner = await activate(ctxA, id, {});
    expect(noOwner.status).toBe(409);
    expect((noOwner.json as ErrorResponse).error.code).toBe('PRODUCT_ITEM_OWNER_REQUIRED');
  });

  it('allows activate with same-workspace owner', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const created = await createRequirement(ctxA, {
      goal: 'G1',
      creatorMembershipId: memCreatorA,
    });
    const id = (created.json as ProductItemResponse).productItem.id;

    const ok = await activate(ctxA, id, { ownerMembershipId: memOwnerA });
    expect(ok.status).toBe(200);
    const item = (ok.json as ProductItemResponse).productItem;
    expect(item.lifecycleState).toBe('active');
    expect(item.ownerMembershipId).toBe(memOwnerA);
  });

  // Invariant 2: close without resolution → 409; with → 200.
  it('rejects close without resolution with 409 and accepts with resolution', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const created = await createRequirement(ctxA, {
      goal: 'G2',
      ownerMembershipId: memOwnerA,
    });
    const id = (created.json as ProductItemResponse).productItem.id;

    const activated = await activate(ctxA, id, { ownerMembershipId: memOwnerA });
    const version = (activated.json as ProductItemResponse).productItem.version;

    const noResolution = await closeItem(ctxA, id, { version });
    expect(noResolution.status).toBe(409);
    expect((noResolution.json as ErrorResponse).error.code).toBe(
      'PRODUCT_ITEM_LIFECYCLE_INVALID',
    );

    const withResolution = await closeItem(ctxA, id, {
      version,
      resolution: 'shipped',
    });
    expect(withResolution.status).toBe(200);
    const item = (withResolution.json as ProductItemResponse).productItem;
    expect(item.lifecycleState).toBe('closed');
    expect(item.resolution).toBe('shipped');
  });

  // Invariant 3: cross-workspace GET detail → 404 PRODUCT_ITEM_NOT_FOUND.
  it('returns 404 PRODUCT_ITEM_NOT_FOUND on cross-workspace detail read', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const created = await createRequirement(ctxA, { goal: 'G3' });
    const id = (created.json as ProductItemResponse).productItem.id;

    // Use ws_b's membership header to read ws_a's item.
    const r = await fetch(`${baseUrl}/api/product-items/${id}`, {
      headers: { 'x-od-membership-id': memOwnerB },
    });
    expect(r.status).toBe(404);
    const body = (await r.json()) as ErrorResponse;
    expect(body.error.code).toBe('PRODUCT_ITEM_NOT_FOUND');
  });

  // Invariant 4: split — POST /api/product-items/:id/tasks creates a task (pending) linked to the item.
  it('creates a pending task linked to the item via split endpoint', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const created = await createRequirement(ctxA, { goal: 'G4' });
    const id = (created.json as ProductItemResponse).productItem.id;

    const splitResp = await fetch(`${baseUrl}/api/product-items/${id}/tasks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...ctxA },
      body: JSON.stringify({ title: 'T1', priority: 'high' }),
    });
    expect(splitResp.status).toBe(201);
    const splitJson = (await splitResp.json()) as { task: { id: string; status: string; priority: string; title: string } };
    expect(splitJson.task.status).toBe('pending');
    expect(splitJson.task.priority).toBe('high');
    expect(splitJson.task.title).toBe('T1');

    // Verify aggregation sees the linked task.
    const agg = await fetch(`${baseUrl}/api/product-items/${id}/tasks`, {
      headers: ctxA,
    });
    const aggJson = (await agg.json()) as ProductItemTasksResponse;
    expect(aggJson.tasks).toHaveLength(1);
    expect(aggJson.tasks[0]?.id).toBe(splitJson.task.id);
  });

  // Invariant 5: close/restore/archive a product item does NOT modify any associated task.
  it('closing a product item does not mutate its linked task status', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const created = await createRequirement(ctxA, {
      goal: 'G5',
      ownerMembershipId: memOwnerA,
    });
    const id = (created.json as ProductItemResponse).productItem.id;

    // Activate then split a task (defaults to pending).
    const activated = await activate(ctxA, id, { ownerMembershipId: memOwnerA });
    const version = (activated.json as ProductItemResponse).productItem.version;

    const splitResp = await fetch(`${baseUrl}/api/product-items/${id}/tasks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...ctxA },
      body: JSON.stringify({ title: 'T1' }),
    });
    expect(splitResp.status).toBe(201);
    const splitJson = (await splitResp.json()) as { task: { id: string; status: string } };

    // Sanity: the task starts pending.
    const beforeAgg = (await (
      await fetch(`${baseUrl}/api/product-items/${id}/tasks`, { headers: ctxA })
    ).json()) as ProductItemTasksResponse;
    expect(beforeAgg.tasks[0]?.status).toBe('pending');

    // Close the product item.
    const closed = await closeItem(ctxA, id, { version, resolution: 'done' });
    expect(closed.status).toBe(200);

    // Task status is unchanged — closing the item is read-only on tasks.
    const afterAgg = (await (
      await fetch(`${baseUrl}/api/product-items/${id}/tasks`, { headers: ctxA })
    ).json()) as ProductItemTasksResponse;
    expect(afterAgg.tasks[0]?.id).toBe(splitJson.task.id);
    expect(afterAgg.tasks[0]?.status).toBe('pending');
  });

  // Extra coverage: list with filters and PATCH structured fields.
  it('lists items filtered by kind and lifecycle', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    await createRequirement(ctxA, { goal: 'G-list' });
    await fetch(`${baseUrl}/api/product-items`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...ctxA },
      body: JSON.stringify({ kind: 'bug', symptom: 'S' }),
    });

    const reqList = (await (
      await fetch(`${baseUrl}/api/product-items?kind=requirement`, { headers: ctxA })
    ).json()) as ProductItemListResponse;
    expect(reqList.productItems.every((p) => p.kind === 'requirement')).toBe(true);
    expect(reqList.productItems.length).toBeGreaterThanOrEqual(1);

    const bugList = (await (
      await fetch(`${baseUrl}/api/product-items?kind=bug`, { headers: ctxA })
    ).json()) as ProductItemListResponse;
    expect(bugList.productItems.every((p) => p.kind === 'bug')).toBe(true);
    expect(bugList.productItems.length).toBeGreaterThanOrEqual(1);

    const lifecycleList = (await (
      await fetch(`${baseUrl}/api/product-items?lifecycle=draft`, { headers: ctxA })
    ).json()) as ProductItemListResponse;
    expect(lifecycleList.productItems.every((p) => p.lifecycleState === 'draft')).toBe(true);
  });

  it('patches requirement structured detail with optimistic version', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const created = await createRequirement(ctxA, { goal: 'initial' });
    const item = (created.json as ProductItemResponse).productItem;

    const patched = await fetch(`${baseUrl}/api/product-items/${item.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', ...ctxA },
      body: JSON.stringify({ version: item.version, requirement: { goal: 'updated goal' } }),
    });
    expect(patched.status).toBe(200);
    const after = (await patched.json()) as ProductItemResponse;
    expect(after.productItem.requirement?.goal).toBe('updated goal');
    expect(after.productItem.version).toBe(item.version + 1);

    // Stale version → 409 CONFLICT.
    const stale = await fetch(`${baseUrl}/api/product-items/${item.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', ...ctxA },
      body: JSON.stringify({ version: item.version, requirement: { goal: 'stale' } }),
    });
    expect(stale.status).toBe(409);
  });

  it('puts owner on an item and rejects clearing owner while active', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const created = await createRequirement(ctxA, { goal: 'G-owner' });
    const item = (created.json as ProductItemResponse).productItem;

    const setOwner = await fetch(`${baseUrl}/api/product-items/${item.id}/owner`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', ...ctxA },
      body: JSON.stringify({ version: item.version, ownerMembershipId: memOwnerA }),
    });
    expect(setOwner.status).toBe(200);
    const afterSet = (await setOwner.json()) as ProductItemResponse;
    expect(afterSet.productItem.ownerMembershipId).toBe(memOwnerA);

    // Activate — now clearing owner must be rejected (active requires owner).
    const activated = await activate(ctxA, item.id, { ownerMembershipId: memOwnerA });
    const version = (activated.json as ProductItemResponse).productItem.version;

    const clearOwner = await fetch(`${baseUrl}/api/product-items/${item.id}/owner`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', ...ctxA },
      body: JSON.stringify({ version, ownerMembershipId: null }),
    });
    expect(clearOwner.status).toBe(409);
    const clearOwnerJson = (await clearOwner.json()) as ErrorResponse;
    expect(clearOwnerJson.error.code).toBe('PRODUCT_ITEM_OWNER_REQUIRED');
  });

  it('puts labels on an item', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    // Create a label first.
    const labelResp = await fetch(`${baseUrl}/api/labels`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...ctxA },
      body: JSON.stringify({ name: 'bug-fix', color: '#f00' }),
    });
    expect(labelResp.status).toBe(201);
    const label = (await labelResp.json()) as { label: { id: string } };

    const created = await createRequirement(ctxA, { goal: 'G-labels' });
    const item = (created.json as ProductItemResponse).productItem;

    const setLabels = await fetch(`${baseUrl}/api/product-items/${item.id}/labels`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', ...ctxA },
      body: JSON.stringify({ version: item.version, labelIds: [label.label.id] }),
    });
    expect(setLabels.status).toBe(200);
    const after = (await setLabels.json()) as ProductItemResponse;
    expect(after.productItem.labels.length).toBe(1);
    expect((after.productItem.labels[0] as { id: string }).id).toBe(label.label.id);
  });

  it('archives and restores a product item', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const created = await createRequirement(ctxA, {
      goal: 'G-arch',
      ownerMembershipId: memOwnerA,
    });
    const item = (created.json as ProductItemResponse).productItem;
    const activated = await activate(ctxA, item.id, { ownerMembershipId: memOwnerA });
    let version = (activated.json as ProductItemResponse).productItem.version;
    const closed = await closeItem(ctxA, item.id, { version, resolution: 'done' });
    version = (closed.json as ProductItemResponse).productItem.version;

    const archived = await fetch(`${baseUrl}/api/product-items/${item.id}/archive`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...ctxA },
      body: JSON.stringify({ version }),
    });
    expect(archived.status).toBe(200);
    const archivedItem = ((await archived.json()) as ProductItemResponse).productItem;
    expect(archivedItem.lifecycleState).toBe('archived');
    version = archivedItem.version;

    const restored = await fetch(`${baseUrl}/api/product-items/${item.id}/restore`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...ctxA },
      body: JSON.stringify({ version, reason: 'reopen', ownerMembershipId: memOwnerA }),
    });
    expect(restored.status).toBe(200);
    const restoredItem = ((await restored.json()) as ProductItemResponse).productItem;
    expect(restoredItem.lifecycleState).toBe('active');
  });

  it('creates a bug with linked requirements and reads them back', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const req = await createRequirement(ctxA, { goal: 'G-bug-link' });
    const reqId = (req.json as ProductItemResponse).productItem.id;

    const bugResp = await fetch(`${baseUrl}/api/product-items`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...ctxA },
      body: JSON.stringify({
        kind: 'bug',
        symptom: 'crash',
        linkedRequirementIds: [reqId],
      }),
    });
    expect(bugResp.status).toBe(201);
    const bugItem = ((await bugResp.json()) as ProductItemResponse).productItem;

    const linkedResp = await fetch(
      `${baseUrl}/api/product-items/${bugItem.id}/linked-requirements`,
      { headers: ctxA },
    );
    expect(linkedResp.status).toBe(200);
    const linked = (await linkedResp.json()) as {
      requirements: { id: string; readableNumber: string }[];
    };
    expect(linked.requirements.map((r) => r.id)).toContain(reqId);
  });

  it('rejects creating a product item without membership context', async () => {
    // Only workspace header — no membership. Should 400 MEMBERSHIP_NOT_FOUND.
    const r = await fetch(`${baseUrl}/api/product-items`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-od-workspace-id': wsAId },
      body: JSON.stringify({ kind: 'requirement', goal: 'X' }),
    });
    expect(r.status).toBe(400);
  });

  // ---------- Final-review fix wave: wire-shape regressions ----------
  //
  // These tests import the contract response types directly so a future
  // drift between daemon wire shape and `@open-design/contracts` fails to
  // compile here, and assert the runtime presence of the fields the prior
  // drifts removed (`labels` on LIST rows, `decisions` on requirement detail).

  it('LIST response matches ProductItemListResponse and every row has labels: Label[]', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };

    // Create a label, then a requirement with that label attached.
    const labelResp = await fetch(`${baseUrl}/api/labels`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...ctxA },
      body: JSON.stringify({ name: 'wire-shape', color: '#080' }),
    });
    expect(labelResp.status).toBe(201);
    const label = (await labelResp.json()) as { label: { id: string; name: string } };

    const created = await createRequirement(ctxA, {
      goal: 'G-wire-shape',
      labelIds: [label.label.id],
    });
    expect(created.status).toBe(201);
    const labeledId = (created.json as ProductItemResponse).productItem.id;

    // Also create a requirement with NO labels so we verify the field is
    // present even when empty.
    const bare = await createRequirement(ctxA, { goal: 'G-wire-shape-bare' });
    expect(bare.status).toBe(201);
    const bareId = (bare.json as ProductItemResponse).productItem.id;

    const r = await fetch(`${baseUrl}/api/product-items`, { headers: ctxA });
    expect(r.status).toBe(200);
    // Cast through the CONTRACT type — if a future drift renames or removes
    // `productItems` / `labels`, this stops compiling.
    const json = (await r.json()) as ProductItemListResponse;

    // Every row must carry an array-typed `labels`. The prior drift left the
    // field undefined and the web's `.map`/`.some` on it threw at runtime.
    expect(Array.isArray(json.productItems)).toBe(true);
    expect(json.productItems.length).toBeGreaterThan(0);
    for (const item of json.productItems) {
      expect(Array.isArray(item.labels)).toBe(true);
    }

    // The labeled row surfaces with its label; the bare row surfaces as [].
    const labeled = json.productItems.find((p) => p.id === labeledId);
    const bareRow = json.productItems.find((p) => p.id === bareId);
    expect(labeled?.labels.map((l) => l.id)).toContain(label.label.id);
    expect(bareRow?.labels).toEqual([]);
  });

  it('DETAIL response matches ProductItemDetailResponse with decisions: Decision[] (not decisionsJson)', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const created = await createRequirement(ctxA, { goal: 'G-decisions' });
    const id = (created.json as ProductItemResponse).productItem.id;

    const r = await fetch(`${baseUrl}/api/product-items/${id}`, { headers: ctxA });
    expect(r.status).toBe(200);
    // Cast through the CONTRACT type — `decisionsJson` does NOT exist on
    // `RequirementDetail`, so any future relapse stops compiling.
    const json = (await r.json()) as ProductItemDetailResponse;

    expect(json.productItem.kind).toBe('requirement');
    expect(json.productItem.requirement).not.toBeNull();
    // The column defaults to '[]' and decisions are append-only via a path
    // deferred past I-001, so this is always `[]` today — but it MUST be a
    // real array, not the raw `decisionsJson` string.
    expect(Array.isArray(json.productItem.requirement?.decisions)).toBe(true);
    expect(json.productItem.requirement?.decisions).toEqual([]);
    // The drift key must be absent from the wire shape.
    expect(
      (json.productItem.requirement as unknown as Record<string, unknown>)
        .decisionsJson,
    ).toBeUndefined();
  });
});
