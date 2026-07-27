import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import express from 'express';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ProductTaskDetailResponse } from '@open-design/contracts';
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
interface ProductTaskResponse {
  productTask: {
    id: string;
    workspaceId: string;
    readableNumber: string;
    title: string;
    ownerMembershipId: string | null;
    priority: string;
    status: string;
    deliveryTargetKind: string | null;
    deliveryTarget: string;
    acceptanceCriteria: string;
    version: number;
    createdAt: number;
    updatedAt: number;
  };
}
interface ProductTaskListResponse {
  productTasks: ProductTaskResponse['productTask'][];
}
interface TaskProductItemsResponse {
  productItems: Array<{ productItemId: string; kind: 'requirement' | 'bug' }>;
}
interface ErrorResponse {
  error: { code: string; message: string };
}

describe('product task routes', () => {
  let tmp: string;
  let app: express.Application;
  let server: http.Server;
  let baseUrl: string;

  let wsAId: string;
  let wsBId: string;
  let memOwnerA: string;
  let memOwnerB: string;
  let memCreatorA: string;

  beforeEach(async () => {
    tmp = mkdtempSync(path.join(os.tmpdir(), 'od-pt-'));
    const db = openDatabase(path.join(tmp, 'projects'), { dataDir: path.join(tmp, '.od') });
    migrateProductTables(db);
    app = express();
    app.use(express.json());
    registerProductRoutes(app, { db });
    ({ server, baseUrl } = await start(app));

    // Seed workspaces A + B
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

  async function createProductItem(
    headers: Record<string, string>,
    body: Record<string, unknown>,
  ): Promise<{ status: number; json: ProductItemResponse | ErrorResponse }> {
    const r = await fetch(`${baseUrl}/api/product-items`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    return { status: r.status, json: (await r.json()) as ProductItemResponse | ErrorResponse };
  }

  async function createTask(
    headers: Record<string, string>,
    body: Record<string, unknown>,
  ): Promise<{ status: number; json: ProductTaskResponse | ErrorResponse }> {
    const r = await fetch(`${baseUrl}/api/product-tasks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    return { status: r.status, json: (await r.json()) as ProductTaskResponse | ErrorResponse };
  }

  async function linkProductItem(
    headers: Record<string, string>,
    taskId: string,
    body: { productItemId: string; kind: 'requirement' | 'bug' },
  ): Promise<{ status: number; json: { ok?: true } | ErrorResponse }> {
    const r = await fetch(`${baseUrl}/api/product-tasks/${taskId}/product-items`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    return { status: r.status, json: (await r.json()) as { ok?: true } | ErrorResponse };
  }

  // Invariant 1: create task default pending.
  it('creates a task with default status pending', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const created = await createTask(ctxA, { title: 'T-default' });
    expect(created.status).toBe(201);
    const task = (created.json as ProductTaskResponse).productTask;
    expect(task.status).toBe('pending');
    expect(task.priority).toBe('medium'); // default priority
    expect(task.title).toBe('T-default');
    expect(task.readableNumber).toMatch(/TASK-/);
    expect(task.version).toBe(1);
  });

  // Invariant 2: link one requirement + one bug to a task → both succeed.
  it('links a requirement and a bug to the same task', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const task = (await createTask(ctxA, { title: 'T-links' })).json as ProductTaskResponse;
    const reqItem = (
      await createProductItem(ctxA, { kind: 'requirement', goal: 'GR' })
    ).json as ProductItemResponse;
    const bugItem = (
      await createProductItem(ctxA, { kind: 'bug', symptom: 'GS' })
    ).json as ProductItemResponse;

    const linkReq = await linkProductItem(ctxA, task.productTask.id, {
      productItemId: reqItem.productItem.id,
      kind: 'requirement',
    });
    expect(linkReq.status).toBe(201);

    const linkBug = await linkProductItem(ctxA, task.productTask.id, {
      productItemId: bugItem.productItem.id,
      kind: 'bug',
    });
    expect(linkBug.status).toBe(201);

    // GET associations returns both.
    const listResp = await fetch(`${baseUrl}/api/product-tasks/${task.productTask.id}/product-items`, {
      headers: ctxA,
    });
    const list = (await listResp.json()) as TaskProductItemsResponse;
    expect(list.productItems).toHaveLength(2);
    const kinds = list.productItems.map((p) => p.kind).sort();
    expect(kinds).toEqual(['bug', 'requirement']);
  });

  // Invariant 3: link a SECOND requirement (different product item) → 409 PRODUCT_ITEM_ASSOCIATION_CONFLICT.
  it('rejects a second same-kind link with 409 PRODUCT_ITEM_ASSOCIATION_CONFLICT', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const task = (await createTask(ctxA, { title: 'T-conflict' })).json as ProductTaskResponse;
    const req1 = (
      await createProductItem(ctxA, { kind: 'requirement', goal: 'GR1' })
    ).json as ProductItemResponse;
    const req2 = (
      await createProductItem(ctxA, { kind: 'requirement', goal: 'GR2' })
    ).json as ProductItemResponse;

    const first = await linkProductItem(ctxA, task.productTask.id, {
      productItemId: req1.productItem.id,
      kind: 'requirement',
    });
    expect(first.status).toBe(201);

    const second = await linkProductItem(ctxA, task.productTask.id, {
      productItemId: req2.productItem.id,
      kind: 'requirement',
    });
    expect(second.status).toBe(409);
    expect((second.json as ErrorResponse).error.code).toBe(
      'PRODUCT_ITEM_ASSOCIATION_CONFLICT',
    );
  });

  // Invariant 4: link a product item from another workspace → 404 PRODUCT_ITEM_NOT_FOUND.
  it('rejects linking a foreign-workspace product item with 404 PRODUCT_ITEM_NOT_FOUND', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const task = (await createTask(ctxA, { title: 'T-xws' })).json as ProductTaskResponse;

    // Create a requirement in workspace B.
    const ctxB = { 'x-od-membership-id': memOwnerB };
    const foreignItem = (
      await createProductItem(ctxB, { kind: 'requirement', goal: 'Gforeign' })
    ).json as ProductItemResponse;

    // Try to link it into workspace A's task — workspace-scoped lookup misses.
    const r = await linkProductItem(ctxA, task.productTask.id, {
      productItemId: foreignItem.productItem.id,
      kind: 'requirement',
    });
    expect(r.status).toBe(404);
    expect((r.json as ErrorResponse).error.code).toBe('PRODUCT_ITEM_NOT_FOUND');
  });

  // Invariant 5: unlink works.
  it('unlinks a product item from a task', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const task = (await createTask(ctxA, { title: 'T-unlink' })).json as ProductTaskResponse;
    const reqItem = (
      await createProductItem(ctxA, { kind: 'requirement', goal: 'GU' })
    ).json as ProductItemResponse;

    await linkProductItem(ctxA, task.productTask.id, {
      productItemId: reqItem.productItem.id,
      kind: 'requirement',
    });

    const delResp = await fetch(
      `${baseUrl}/api/product-tasks/${task.productTask.id}/product-items/${reqItem.productItem.id}`,
      { method: 'DELETE', headers: ctxA },
    );
    expect(delResp.status).toBe(200);

    const list = await (
      await fetch(`${baseUrl}/api/product-tasks/${task.productTask.id}/product-items`, {
        headers: ctxA,
      })
    ).json();
    expect((list as TaskProductItemsResponse).productItems).toHaveLength(0);
  });

  // Extra coverage: list tasks (workspace-scoped), get task by id, PATCH.
  it('lists tasks workspace-scoped and supports patch with optimistic version', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    await createTask(ctxA, { title: 'T-list-1' });
    await createTask(ctxA, { title: 'T-list-2', priority: 'high' });

    const list = await (
      await fetch(`${baseUrl}/api/product-tasks`, { headers: ctxA })
    ).json();
    expect((list as ProductTaskListResponse).productTasks).toHaveLength(2);

    // Workspace B sees no tasks from A.
    const ctxB = { 'x-od-membership-id': memOwnerB };
    const listB = await (
      await fetch(`${baseUrl}/api/product-tasks`, { headers: ctxB })
    ).json();
    expect((listB as ProductTaskListResponse).productTasks).toHaveLength(0);

    // GET single task — workspace-scoped; cross-workspace → 404.
    const first = ((list as ProductTaskListResponse).productTasks)[0]!;
    const getA = await fetch(`${baseUrl}/api/product-tasks/${first.id}`, { headers: ctxA });
    expect(getA.status).toBe(200);
    const getB = await fetch(`${baseUrl}/api/product-tasks/${first.id}`, { headers: ctxB });
    expect(getB.status).toBe(404);
    expect(((await getB.json()) as ErrorResponse).error.code).toBe('PRODUCT_TASK_NOT_FOUND');

    // PATCH updates title with optimistic version.
    const patchResp = await fetch(`${baseUrl}/api/product-tasks/${first.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', ...ctxA },
      body: JSON.stringify({ version: first.version, title: 'T-updated' }),
    });
    expect(patchResp.status).toBe(200);
    const patched = ((await patchResp.json()) as ProductTaskResponse).productTask;
    expect(patched.title).toBe('T-updated');
    expect(patched.version).toBe(first.version + 1);

    // Stale version → 409 CONFLICT.
    const stale = await fetch(`${baseUrl}/api/product-tasks/${first.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', ...ctxA },
      body: JSON.stringify({ version: first.version, title: 'stale' }),
    });
    expect(stale.status).toBe(409);
  });

  it('rejects creating a task without membership context', async () => {
    const r = await fetch(`${baseUrl}/api/product-tasks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-od-workspace-id': wsAId },
      body: JSON.stringify({ title: 'no-ctx' }),
    });
    expect(r.status).toBe(400);
    expect(((await r.json()) as ErrorResponse).error.code).toBe('MEMBERSHIP_NOT_FOUND');
  });

  it('rejects linking to a foreign-workspace task with 404 PRODUCT_TASK_NOT_FOUND', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const task = (await createTask(ctxA, { title: 'T-xws-task' })).json as ProductTaskResponse;
    const ctxB = { 'x-od-membership-id': memOwnerB };
    const foreignReq = (
      await createProductItem(ctxB, { kind: 'requirement', goal: 'Gforeign2' })
    ).json as ProductItemResponse;

    // Workspace B membership tries to link workspace A's task — task lookup misses.
    const r = await linkProductItem(ctxB, task.productTask.id, {
      productItemId: foreignReq.productItem.id,
      kind: 'requirement',
    });
    expect(r.status).toBe(404);
    expect((r.json as ErrorResponse).error.code).toBe('PRODUCT_TASK_NOT_FOUND');
  });

  // ---------- Final-review fix wave: wire-shape regressions ----------
  //
  // Casts through the contract `ProductTaskDetailResponse` so a future drift
  // on `productItems` / `TaskProductItemLink` fails to compile here, and
  // asserts the runtime presence the prior drift removed.

  it('GET /api/product-tasks/:id matches ProductTaskDetailResponse with productItems: TaskProductItemLink[]', async () => {
    const ctxA = { 'x-od-membership-id': memCreatorA };
    const task = (await createTask(ctxA, { title: 'T-detail-links' })).json as ProductTaskResponse;
    const reqItem = (
      await createProductItem(ctxA, { kind: 'requirement', goal: 'G-detail-link' })
    ).json as ProductItemResponse;

    // Before linking — field is present and empty.
    const before = await fetch(`${baseUrl}/api/product-tasks/${task.productTask.id}`, {
      headers: ctxA,
    });
    expect(before.status).toBe(200);
    const beforeJson = (await before.json()) as ProductTaskDetailResponse;
    expect(Array.isArray(beforeJson.productTask.productItems)).toBe(true);
    expect(beforeJson.productTask.productItems).toEqual([]);

    // Link a requirement to the task.
    const linkResp = await linkProductItem(ctxA, task.productTask.id, {
      productItemId: reqItem.productItem.id,
      kind: 'requirement',
    });
    expect(linkResp.status).toBe(201);

    // After linking — field is present and carries the full TaskProductItemLink
    // shape (readableNumber + lifecycleState from the JOIN, not just id+kind).
    const after = await fetch(`${baseUrl}/api/product-tasks/${task.productTask.id}`, {
      headers: ctxA,
    });
    expect(after.status).toBe(200);
    const afterJson = (await after.json()) as ProductTaskDetailResponse;
    expect(Array.isArray(afterJson.productTask.productItems)).toBe(true);
    expect(afterJson.productTask.productItems).toHaveLength(1);
    const link = afterJson.productTask.productItems[0]!;
    expect(link.productItemId).toBe(reqItem.productItem.id);
    expect(link.kind).toBe('requirement');
    expect(link.readableNumber).toBe(reqItem.productItem.readableNumber);
    expect(link.lifecycleState).toBe(reqItem.productItem.lifecycleState);
  });
});
