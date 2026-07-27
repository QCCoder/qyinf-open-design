// Product task data layer — fail-soft HTTP wrappers over the daemon's
// `/api/product-tasks` family. Mirrors `state/product-items.ts`: every
// helper returns `null` / `[]` on transport errors so the UI stays
// rendered when the daemon is briefly unreachable.
//
// Headers carry the acting membership (`X-OD-Membership-Id`) or workspace
// (`X-OD-Workspace-Id`). They come from `useProductHeaders()` (a hook), so
// callers MUST resolve them at the React boundary and pass the resulting
// bag down — these helpers are plain async functions and cannot read the
// hook themselves. The `headers` argument is merged over `Content-Type`
// on writes.
//
// Link conflict (409 PRODUCT_ITEM_ASSOCIATION_CONFLICT — second same-kind
// ProductItem on one task) is the one error this layer surfaces as a
// typed result instead of failing silently: the view shows a clear error
// toast/banner so the user knows the second link was rejected. Other
// failures still resolve to a generic `null` / `ok: false` so a transient
// daemon hiccup does not block rendering.

import type {
  CreateProductTaskRequest,
  DeliveryTargetKind,
  ProductItemKind,
  ProductTask,
  ProductTaskDetail,
  ProductTaskDetailResponse,
  ProductTaskListResponse,
  ProductTaskPriority,
  ProductTaskResponse,
  ProductTaskStatus,
  UpdateProductTaskRequest,
} from '@open-design/contracts';
import type { ProductHeaders } from './product-items';

/** Subset of the daemon's `ApiErrorResponse` shape — only what we read. */
interface ApiErrorBody {
  error?: { code?: string; message?: string };
}

/**
 * Filter applied client-side. The daemon's `GET /api/product-tasks` does
 * not yet honor query params (unlike `/api/product-items?owner=…`); we
 * keep the type so the view can narrow consistently and the server-side
 * filter can land later without a callsite churn.
 */
export interface ProductTaskFilter {
  ownerMembershipId?: string;
  status?: ProductTaskStatus;
  priority?: ProductTaskPriority;
}

/** Narrow a task list by a client-side filter (the daemon ignores query
 *  params on this route today). Pure function — safe to memoize. */
export function applyTaskFilter(
  tasks: ProductTask[],
  filter: ProductTaskFilter,
): ProductTask[] {
  if (!filter.ownerMembershipId && !filter.status && !filter.priority) {
    return tasks;
  }
  return tasks.filter((task) => {
    if (
      filter.ownerMembershipId
      && task.ownerMembershipId !== filter.ownerMembershipId
    ) {
      return false;
    }
    if (filter.status && task.status !== filter.status) return false;
    if (filter.priority && task.priority !== filter.priority) return false;
    return true;
  });
}

/** GET /api/product-tasks — workspace-scoped via headers. */
export async function listProductTasks(
  headers: ProductHeaders,
): Promise<ProductTask[]> {
  try {
    const resp = await fetch('/api/product-tasks', { headers });
    if (!resp.ok) return [];
    const json = (await resp.json()) as ProductTaskListResponse;
    return json.productTasks ?? [];
  } catch {
    return [];
  }
}

/** GET /api/product-tasks/:id — detail view with linked product items. */
export async function getProductTask(
  headers: ProductHeaders,
  id: string,
): Promise<ProductTaskDetail | null> {
  try {
    const resp = await fetch(
      `/api/product-tasks/${encodeURIComponent(id)}`,
      { headers },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as ProductTaskDetailResponse;
    return json.productTask;
  } catch {
    return null;
  }
}

/**
 * POST /api/product-tasks. The daemon resolves `creatorMembershipId` from
 * the acting-membership header, so the client shape omits it from the
 * request body (mirrors the `od` CLI). Returns the created task so the
 * caller can drop it straight into the list.
 */
export async function createProductTask(
  headers: ProductHeaders,
  input: Omit<CreateProductTaskRequest, 'creatorMembershipId'>,
): Promise<ProductTask | null> {
  try {
    const resp = await fetch('/api/product-tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(input),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as ProductTaskResponse;
    return json.productTask;
  } catch {
    return null;
  }
}

/**
 * PATCH /api/product-tasks/:id. Optimistic-version pattern: callers pass
 * the version they last saw; the daemon rejects with 409 CONFLICT when
 * the row's `version` has advanced. This helper resolves `null` on any
 * failure (including 409) so callers can refetch the detail — mirroring
 * `ProductItemsView`'s Task 18 refetch-on-failure pattern.
 */
export async function updateProductTask(
  headers: ProductHeaders,
  id: string,
  version: number,
  patch: Omit<UpdateProductTaskRequest, 'version'>,
): Promise<ProductTask | null> {
  try {
    const resp = await fetch(
      `/api/product-tasks/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ version, ...patch }),
      },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as ProductTaskResponse;
    return json.productTask;
  } catch {
    return null;
  }
}

/** Outcome of a link attempt. Conflict is reported distinctly so the UI
 *  can surface "task already has a linked {kind}" instead of a generic
 *  failure. */
export type LinkProductItemOutcome =
  | { ok: true }
  | { ok: false; reason: 'conflict' | 'not_found' | 'other'; message?: string };

/**
 * POST /api/product-tasks/:id/product-items. The daemon enforces
 * at-most-one requirement + one bug per task; the second same-kind link
 * surfaces as 409 PRODUCT_ITEM_ASSOCIATION_CONFLICT. The result is typed
 * so the view can distinguish conflict (show clear error) from a
 * transient transport failure (fail-soft).
 */
export async function linkProductItem(
  headers: ProductHeaders,
  taskId: string,
  productItemId: string,
  kind: ProductItemKind,
): Promise<LinkProductItemOutcome> {
  try {
    const resp = await fetch(
      `/api/product-tasks/${encodeURIComponent(taskId)}/product-items`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ productItemId, kind }),
      },
    );
    if (resp.ok) return { ok: true };
    if (resp.status === 409) {
      const body = (await resp.json().catch(() => null)) as ApiErrorBody | null;
      const code = body?.error?.code;
      const message = body?.error?.message;
      if (code === 'PRODUCT_ITEM_ASSOCIATION_CONFLICT') {
        return { ok: false, reason: 'conflict', message };
      }
      return { ok: false, reason: 'other', message };
    }
    if (resp.status === 404) {
      const body = (await resp.json().catch(() => null)) as ApiErrorBody | null;
      return { ok: false, reason: 'not_found', message: body?.error?.message };
    }
    return { ok: false, reason: 'other' };
  } catch {
    return { ok: false, reason: 'other' };
  }
}

/**
 * DELETE /api/product-tasks/:id/product-items/:productItemId. Idempotent
 * on the daemon side — resolves `true` whether the link existed or not.
 * Transport failures resolve `false` so the caller can choose to retry.
 */
export async function unlinkProductItem(
  headers: ProductHeaders,
  taskId: string,
  productItemId: string,
): Promise<boolean> {
  try {
    const resp = await fetch(
      `/api/product-tasks/${encodeURIComponent(taskId)}/product-items/${encodeURIComponent(productItemId)}`,
      {
        method: 'DELETE',
        headers,
      },
    );
    return resp.ok;
  } catch {
    return false;
  }
}

/** Convenience helpers for view layers (dropdown options, formatting). */

export const TASK_PRIORITIES: readonly ProductTaskPriority[] = [
  'low',
  'medium',
  'high',
  'urgent',
];

export const TASK_STATUSES: readonly ProductTaskStatus[] = [
  'pending',
  'in_progress',
  'waiting',
  'pending_acceptance',
  'done',
  'cancelled',
];

export const DELIVERY_TARGET_KINDS: readonly DeliveryTargetKind[] = [
  'artifact_approved',
  'pr_created',
  'merged',
  'deployed',
  'production_verified',
  'other',
];
