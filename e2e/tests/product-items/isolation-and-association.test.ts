// @vitest-environment node

// End-to-end HTTP boundary coverage for the I-001 product item/task
// architecture. Proves the three core invariants against a real tools-dev
// daemon+web runtime seeded entirely through public HTTP endpoints:
//
//   R-002 (workspace isolation)   — a product item created in ws_a is NOT
//                                    visible to ws_b (404, no existence leak).
//   R-003 (association / aggregation)
//                                  — at most one requirement + one bug per
//                                    task (second same-kind link → 409), and
//                                    closing a product item does NOT mutate
//                                    the status of tasks aggregated under it
//                                    (aggregation is read-only).
//
// CLI parity (R-011) against the running daemon is intentionally NOT exercised
// here. `apps/daemon/tests/product-cli.test.ts` already drives the CLI against
// a stub server that mirrors the daemon's product routes, so CLI→endpoint
// parity is proven at the unit layer. Spawning `od` against the live runtime
// would force this spec to depend on a fresh daemon build, PATH-overlay
// plumbing, and a parallel CLI driver — none of which strengthen the three
// invariants this spec owns. See the task-20 report for the full rationale.

import { describe, expect, test } from 'vitest';

import { requestJson } from '@/vitest/http';
import { createSmokeSuite } from '@/vitest/suite';
import type {
  ProductItemDetailResponse,
  ProductItemResponse,
  ProductTaskResponse,
} from '@open-design/contracts';

// ----------
// Response shapes used below. The contracts package carries the canonical
// types for the route payloads; these local aliases only narrow what the
// HTTP-layer generic returns so the spec reads as the invariants it asserts.
type WorkspaceCreateResponse = {
  workspace: { id: string; name: string; slug: string };
};
type MembershipCreateResponse = {
  membership: { id: string; workspaceId: string; userId: string; role: string };
};
type ProductTaskListResponse = {
  productTasks: Array<{
    id: string;
    title: string;
    status: string;
    version: number;
  }>;
};
type SplitTaskResponse = {
  task: {
    id: string;
    workspaceId: string;
    readableNumber: string;
    title: string;
    status: string;
    priority: string;
  };
};

describe('product items e2e — workspace isolation + association + aggregation', () => {
  test(
    'I-001 invariants (R-002 workspace isolation, R-003 association/aggregation)',
    async () => {
      const suite = await createSmokeSuite('product-items');

      await suite.with.toolsDev(async ({ webUrl }) => {
        // -------- Seed: two workspaces + a developer membership in ws_a --------
        const wsA = (
          await requestJson<WorkspaceCreateResponse>(webUrl, '/api/workspaces', {
            body: { name: 'Workspace A', slug: `ws-a-${suite.namespace}` },
          })
        ).workspace;
        const wsB = (
          await requestJson<WorkspaceCreateResponse>(webUrl, '/api/workspaces', {
            body: { name: 'Workspace B', slug: `ws-b-${suite.namespace}` },
          })
        ).workspace;

        const memA = (
          await requestJson<MembershipCreateResponse>(
            webUrl,
            `/api/workspaces/${encodeURIComponent(wsA.id)}/memberships`,
            { body: { userId: `usr-${suite.namespace}`, role: 'developer' } },
          )
        ).membership;

        const headersA = { 'X-OD-Membership-Id': memA.id };
        const headersB = { 'X-OD-Workspace-Id': wsB.id };

        // -------- Seed: one requirement + one bug in ws_a ----------------------
        const requirement = (
          await requestJson<ProductItemDetailResponse>(webUrl, '/api/product-items', {
            headers: headersA,
            body: {
              kind: 'requirement',
              goal: 'Prove workspace isolation and association invariants',
              ownerMembershipId: memA.id,
            },
          })
        ).productItem;
        expect(requirement.kind).toBe('requirement');
        expect(requirement.workspaceId).toBe(wsA.id);
        expect(requirement.version).toBe(1);

        const bug = (
          await requestJson<ProductItemDetailResponse>(webUrl, '/api/product-items', {
            headers: headersA,
            body: {
              kind: 'bug',
              symptom: 'Aggregation must not mutate task status',
              ownerMembershipId: memA.id,
            },
          })
        ).productItem;
        expect(bug.kind).toBe('bug');
        expect(bug.workspaceId).toBe(wsA.id);

        // A second requirement in ws_a — used to prove the ≤1-per-kind invariant
        // rejects by *kind*, not by id.
        const requirementTwo = (
          await requestJson<ProductItemDetailResponse>(webUrl, '/api/product-items', {
            headers: headersA,
            body: {
              kind: 'requirement',
              goal: 'Secondary requirement for association conflict',
              ownerMembershipId: memA.id,
            },
          })
        ).productItem;

        // ====================================================================
        // Invariant 1 — workspace isolation (no existence leak).
        //
        // ws_b asks for ws_a's requirement by id. The lookup is
        // workspace-scoped server-side, so the id simply misses and the route
        // returns 404 PRODUCT_ITEM_NOT_FOUND. Critically, it must NOT return
        // 200 (leak) or 403 (existence leak via different status).
        // ====================================================================
        await expect(
          requestJson<ProductItemDetailResponse>(
            webUrl,
            `/api/product-items/${encodeURIComponent(requirement.id)}`,
            { headers: headersB },
          ),
        ).rejects.toThrow(/404/);

        // Sanity: ws_a can still see its own item through the same path.
        const own = await requestJson<ProductItemDetailResponse>(
          webUrl,
          `/api/product-items/${encodeURIComponent(requirement.id)}`,
          { headers: headersA },
        );
        expect(own.productItem.id).toBe(requirement.id);

        // Also assert the LIST endpoint is workspace-scoped: ws_b sees zero
        // items even though ws_a has three.
        const wsBItems = await requestJson<{ productItems: Array<{ id: string }> }>(
          webUrl,
          '/api/product-items',
          { headers: headersB },
        );
        expect(wsBItems.productItems).toEqual([]);

        // ====================================================================
        // Invariant 2 — at most one requirement + one bug per task.
        //
        // Create a product task (no product items yet), then link a
        // requirement → 201. Linking a SECOND, different requirement must be
        // rejected with 409 PRODUCT_ITEM_ASSOCIATION_CONFLICT. Linking the bug
        // afterward still succeeds because the per-kind slot is open.
        // ====================================================================
        const task = (
          await requestJson<ProductTaskResponse>(webUrl, '/api/product-tasks', {
            headers: headersA,
            body: {
              title: 'Drive I-001 e2e invariant proof',
              creatorMembershipId: memA.id,
            },
          })
        ).productTask;
        expect(task.status).toBe('pending');

        // First requirement link — must succeed.
        await requestJson<{ ok: boolean }>(
          webUrl,
          `/api/product-tasks/${encodeURIComponent(task.id)}/product-items`,
          {
            headers: headersA,
            body: { productItemId: requirement.id, kind: 'requirement' },
          },
        );

        // Second requirement link on the same task — must conflict.
        await expect(
          requestJson<{ ok: boolean }>(
            webUrl,
            `/api/product-tasks/${encodeURIComponent(task.id)}/product-items`,
            {
              headers: headersA,
              body: { productItemId: requirementTwo.id, kind: 'requirement' },
            },
          ),
        ).rejects.toThrow(/409/);

        // One bug link — must succeed because the per-kind slot is still open.
        await requestJson<{ ok: boolean }>(
          webUrl,
          `/api/product-tasks/${encodeURIComponent(task.id)}/product-items`,
          {
            headers: headersA,
            body: { productItemId: bug.id, kind: 'bug' },
          },
        );

        // A second bug link must also conflict (symmetry).
        const bugTwo = (
          await requestJson<ProductItemDetailResponse>(webUrl, '/api/product-items', {
            headers: headersA,
            body: {
              kind: 'bug',
              symptom: 'Second bug for association conflict symmetry',
              ownerMembershipId: memA.id,
            },
          })
        ).productItem;
        await expect(
          requestJson<{ ok: boolean }>(
            webUrl,
            `/api/product-tasks/${encodeURIComponent(task.id)}/product-items`,
            {
              headers: headersA,
              body: { productItemId: bugTwo.id, kind: 'bug' },
            },
          ),
        ).rejects.toThrow(/409/);

        // ====================================================================
        // Invariant 3 — aggregation is read-only.
        //
        // Split a fresh task off the requirement. The split endpoint creates
        // the task already linked to the requirement; the new task is
        // `pending`. Then walk the requirement through its lifecycle
        // (activate → close) and assert that doing so leaves the task's
        // status untouched. Closing a product item must NOT propagate to the
        // aggregated task.
        //
        // To make the assertion stronger, we also PATCH the split task to
        // `in_progress` before closing the requirement, then confirm the
        // close did not regress it to `pending` or `done`.
        // ====================================================================
        const splitTask = (
          await requestJson<SplitTaskResponse>(
            webUrl,
            `/api/product-items/${encodeURIComponent(requirement.id)}/tasks`,
            {
              headers: headersA,
              body: { title: 'Aggregation read-only sentinel' },
            },
          )
        ).task;
        expect(splitTask.status).toBe('pending');

        // Advance the split task to in_progress so the read-only assertion
        // covers both the "no rollback" and "no progression" directions.
        const inProgress = (
          await requestJson<ProductTaskResponse>(
            webUrl,
            `/api/product-tasks/${encodeURIComponent(splitTask.id)}`,
            {
              method: 'PATCH',
              headers: headersA,
              body: { version: 1, status: 'in_progress' },
            },
          )
        ).productTask;
        expect(inProgress.status).toBe('in_progress');
        expect(inProgress.version).toBe(2);

        // Activate the requirement (draft → active). The response carries the
        // post-transition version, which we forward to close.
        const activated = (
          await requestJson<ProductItemResponse>(
            webUrl,
            `/api/product-items/${encodeURIComponent(requirement.id)}/activate`,
            { headers: headersA, body: { ownerMembershipId: memA.id } },
          )
        ).productItem;
        expect(activated.lifecycleState).toBe('active');

        // Close the requirement. Use the version from the activate response —
        // activate is documented to bump the version on the lifecycle
        // transition AND on the owner write.
        await requestJson<ProductItemResponse>(
          webUrl,
          `/api/product-items/${encodeURIComponent(requirement.id)}/close`,
          {
            headers: headersA,
            body: { version: activated.version, resolution: 'done' },
          },
        );

        // Now read the task back through the workspace-scoped task list. The
        // task we advanced to in_progress must STILL be in_progress — closing
        // the aggregated product item must not mutate it.
        const tasksAfterClose = await requestJson<ProductTaskListResponse>(
          webUrl,
          '/api/product-tasks',
          { headers: headersA },
        );
        const splitTaskAfter = tasksAfterClose.productTasks.find(
          (entry) => entry.id === splitTask.id,
        );
        expect(splitTaskAfter).toBeDefined();
        expect(splitTaskAfter?.status).toBe('in_progress');

        // Also assert NO task got auto-done/auto-cancelled as a side effect:
        // the earlier task we created manually is still pending, and the
        // split task is still in_progress.
        const statuses = tasksAfterClose.productTasks.map((entry) => entry.status);
        expect(statuses).toContain('pending');
        expect(statuses).toContain('in_progress');
        expect(statuses).not.toContain('done');
        expect(statuses).not.toContain('cancelled');
      });
    },
    180_000,
  );
});
