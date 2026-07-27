// Product item data layer — fail-soft HTTP wrappers over the daemon's
// `/api/product-items` family. Mirrors `state/projects.ts`: every helper
// returns `null` / `[]` on transport errors so the UI can stay rendered
// when the daemon is briefly unreachable.
//
// Headers carry the acting membership (`X-OD-Membership-Id`) or workspace
// (`X-OD-Workspace-Id`). They come from `useProductHeaders()` (a hook), so
// callers MUST resolve them at the React boundary and pass the resulting
// bag down — these helpers are plain async functions and cannot read the
// hook themselves. The `headers` argument is merged over `Content-Type`
// on writes.

import type {
  BugDetail,
  CreateBugRequest,
  CreateRequirementRequest,
  Label,
  ProductItemDetail,
  ProductItemDetailResponse,
  ProductItemKind,
  ProductItemLifecycleState,
  ProductItemListResponse,
  ProductItemResponse,
  ProductItemSummary,
  ProductTaskPriority,
  RequirementDetail,
} from '@open-design/contracts';

/** Header bag resolved by `useProductHeaders()`. Empty when no context. */
export type ProductHeaders = Record<string, string>;

export interface ProductItemFilter {
  kind?: ProductItemKind;
  lifecycle?: ProductItemLifecycleState;
  ownerMembershipId?: string;
}

/** GET /api/product-items — workspace-scoped via headers. */
export async function listProductItems(
  headers: ProductHeaders,
  filter: ProductItemFilter = {},
): Promise<ProductItemSummary[]> {
  try {
    const params = new URLSearchParams();
    if (filter.kind) params.set('kind', filter.kind);
    if (filter.lifecycle) params.set('lifecycle', filter.lifecycle);
    if (filter.ownerMembershipId) params.set('owner', filter.ownerMembershipId);
    const query = params.toString() ? `?${params.toString()}` : '';
    const resp = await fetch(`/api/product-items${query}`, { headers });
    if (!resp.ok) return [];
    const json = (await resp.json()) as ProductItemListResponse;
    return json.productItems ?? [];
  } catch {
    return [];
  }
}

/** GET /api/product-items/:id — detail view (Task 18 consumer). */
export async function getProductItemDetail(
  headers: ProductHeaders,
  id: string,
): Promise<ProductItemDetail | null> {
  try {
    const resp = await fetch(
      `/api/product-items/${encodeURIComponent(id)}`,
      { headers },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as ProductItemDetailResponse;
    return json.productItem;
  } catch {
    return null;
  }
}

/**
 * POST /api/product-items (kind = requirement). The daemon resolves
 * `creatorMembershipId` from the acting-membership header, so the client
 * shape omits it from the request body (mirrors the `od` CLI). Returns
 * the created detail so the caller can drop it straight into the list.
 */
export async function createRequirement(
  headers: ProductHeaders,
  input: Omit<CreateRequirementRequest, 'creatorMembershipId'>,
): Promise<ProductItemDetail | null> {
  try {
    const resp = await fetch('/api/product-items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ kind: 'requirement', ...input }),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as ProductItemDetailResponse;
    return json.productItem;
  } catch {
    return null;
  }
}

/** POST /api/product-items (kind = bug). Same shape contract as `createRequirement`. */
export async function createBug(
  headers: ProductHeaders,
  input: Omit<CreateBugRequest, 'creatorMembershipId'>,
): Promise<ProductItemDetail | null> {
  try {
    const resp = await fetch('/api/product-items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ kind: 'bug', ...input }),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as ProductItemDetailResponse;
    return json.productItem;
  } catch {
    return null;
  }
}

/** POST /api/product-items/:id/activate — draft → active (or owner re-assign). */
export async function activateProductItem(
  headers: ProductHeaders,
  id: string,
  ownerMembershipId: string | null,
): Promise<ProductItemDetail | null> {
  try {
    const resp = await fetch(
      `/api/product-items/${encodeURIComponent(id)}/activate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ ownerMembershipId }),
      },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as ProductItemDetailResponse;
    return json.productItem;
  } catch {
    return null;
  }
}

/** POST /api/product-items/:id/close — active → closed (resolution required). */
export async function closeProductItem(
  headers: ProductHeaders,
  id: string,
  version: number,
  resolution: string,
): Promise<ProductItemDetail | null> {
  try {
    const resp = await fetch(
      `/api/product-items/${encodeURIComponent(id)}/close`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ version, resolution }),
      },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as ProductItemDetailResponse;
    return json.productItem;
  } catch {
    return null;
  }
}

/** POST /api/product-items/:id/archive — closed → archived. */
export async function archiveProductItem(
  headers: ProductHeaders,
  id: string,
  version: number,
): Promise<ProductItemDetail | null> {
  try {
    const resp = await fetch(
      `/api/product-items/${encodeURIComponent(id)}/archive`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ version }),
      },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as ProductItemDetailResponse;
    return json.productItem;
  } catch {
    return null;
  }
}

/** POST /api/product-items/:id/restore — closed/archived → active (new owner). */
export async function restoreProductItem(
  headers: ProductHeaders,
  id: string,
  version: number,
  reason: string,
  ownerMembershipId: string,
): Promise<ProductItemDetail | null> {
  try {
    const resp = await fetch(
      `/api/product-items/${encodeURIComponent(id)}/restore`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ version, reason, ownerMembershipId }),
      },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as ProductItemDetailResponse;
    return json.productItem;
  } catch {
    return null;
  }
}

/** PUT /api/product-items/:id/owner — reassign owner (active items must have one). */
export async function setProductItemOwner(
  headers: ProductHeaders,
  id: string,
  version: number,
  ownerMembershipId: string | null,
): Promise<ProductItemDetail | null> {
  try {
    const resp = await fetch(
      `/api/product-items/${encodeURIComponent(id)}/owner`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ version, ownerMembershipId }),
      },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as ProductItemDetailResponse;
    return json.productItem;
  } catch {
    return null;
  }
}

/** PUT /api/product-items/:id/labels — replace the label set. */
export async function setProductItemLabels(
  headers: ProductHeaders,
  id: string,
  version: number,
  labelIds: string[],
): Promise<{ productItem: ProductItemDetail; labels: Label[] } | null> {
  try {
    const resp = await fetch(
      `/api/product-items/${encodeURIComponent(id)}/labels`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ version, labelIds }),
      },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as ProductItemDetailResponse & {
      labels: Label[];
    };
    return { productItem: json.productItem, labels: json.labels ?? [] };
  } catch {
    return null;
  }
}

/**
 * POST /api/product-items/:id/tasks — SPLIT. Creates a fresh ProductTask
 * and links it to this product item in one transaction. The created task
 * is its own readable number; this endpoint always sets the link as the
 * task's FIRST link of this kind, so the daemon cannot reject for a
 * duplicate-kind violation here.
 */
export async function splitTask(
  headers: ProductHeaders,
  id: string,
  title: string,
  priority?: ProductTaskPriority,
): Promise<{
  id: string;
  workspaceId: string;
  readableNumber: string;
  title: string;
  status: string;
  priority: ProductTaskPriority;
} | null> {
  try {
    const body: { title: string; priority?: ProductTaskPriority } = { title };
    if (priority) body.priority = priority;
    const resp = await fetch(
      `/api/product-items/${encodeURIComponent(id)}/tasks`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
      },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      task: {
        id: string;
        workspaceId: string;
        readableNumber: string;
        title: string;
        status: string;
        priority: ProductTaskPriority;
      };
    };
    return json.task;
  } catch {
    return null;
  }
}

// ---------- supporting lookups (workspace / labels / detail subshapes) ----------
//
// The list view's filter rail needs the workspace's label set and the
// membership roster; the detail view (Task 18) needs the full
// RequirementDetail / BugDetail. These helpers resolve from the same
// daemon routes the CLI uses.

export async function listLabels(
  headers: ProductHeaders,
): Promise<Label[]> {
  try {
    const resp = await fetch('/api/labels', { headers });
    if (!resp.ok) return [];
    const json = (await resp.json()) as { labels?: Label[] };
    return json.labels ?? [];
  } catch {
    return [];
  }
}

export interface MembershipSummary {
  id: string;
  workspaceId: string;
  userId: string;
  role: string;
  status: string;
  createdAt: number;
}

export async function listWorkspaceMemberships(
  headers: ProductHeaders,
  workspaceId: string,
): Promise<MembershipSummary[]> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/memberships`,
      { headers },
    );
    if (!resp.ok) return [];
    const json = (await resp.json()) as { memberships?: MembershipSummary[] };
    return json.memberships ?? [];
  } catch {
    return [];
  }
}

/** Narrow a detail payload to its requirement body (null for bugs). */
export function requirementBody(
  item: ProductItemDetail,
): RequirementDetail | null {
  return item.requirement;
}

/** Narrow a detail payload to its bug body (null for requirements). */
export function bugBody(
  item: ProductItemDetail,
): BugDetail | null {
  return item.bug;
}

/** Narrow a summary into a response-shape envelope (used in tests / fixtures). */
export function asProductItemResponse(
  item: ProductItemSummary,
): ProductItemResponse {
  return { productItem: item };
}
