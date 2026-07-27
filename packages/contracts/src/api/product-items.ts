// Product item contracts: requirements and bugs are the two product item
// kinds. Both share a lifecycle, an owner membership, and a label set
// scoped to the owning workspace. A requirement carries structured
// `RequirementDetail` (goal, background, acceptance criteria, decisions);
// a bug carries structured `BugDetail` (symptom, environment, reproduction,
// expected behavior, verification).

export const PRODUCT_ITEM_KINDS = ['requirement', 'bug'] as const;
export type ProductItemKind = (typeof PRODUCT_ITEM_KINDS)[number];

export const PRODUCT_ITEM_LIFECYCLE_STATES = ['draft', 'active', 'closed', 'archived'] as const;
export type ProductItemLifecycleState = (typeof PRODUCT_ITEM_LIFECYCLE_STATES)[number];

export interface Label {
  id: string;
  workspaceId: string;
  name: string;
  color: string | null;
  disabled: boolean;
}

export interface Decision {
  id: string;
  deciderMembershipId: string;
  decidedAt: number;
  summary: string;
  rationale?: string | null;
}

export interface RequirementDetail {
  goal: string;
  background?: string | null;
  acceptanceCriteria?: string | null;
  decisions: Decision[];
}

export interface BugDetail {
  symptom: string;
  environment?: string | null;
  reproduction?: string | null;
  expectedBehavior?: string | null;
  verification?: string | null;
}

export interface ProductItemSummary {
  id: string;
  workspaceId: string;
  kind: ProductItemKind;
  readableNumber: string;
  creatorMembershipId: string;
  ownerMembershipId: string | null;
  lifecycleState: ProductItemLifecycleState;
  labels: Label[];
  version: number;
  createdAt: number;
  updatedAt: number;
}

export interface ProductItemTaskSummary {
  total: number;
  byStatus: Record<string, number>;
}

export interface ProductItemDetail extends ProductItemSummary {
  resolution: string | null;
  closedAt: number | null;
  archivedAt: number | null;
  requirement: RequirementDetail | null;
  bug: BugDetail | null;
  taskSummary: ProductItemTaskSummary;
}

// POST /api/product-items (kind = requirement)
export interface CreateRequirementRequest {
  creatorMembershipId: string;
  goal: string;
  background?: string | null;
  acceptanceCriteria?: string | null;
  ownerMembershipId?: string | null;
  labelIds?: string[];
}

// POST /api/product-items (kind = bug)
export interface CreateBugRequest {
  creatorMembershipId: string;
  symptom: string;
  environment?: string | null;
  reproduction?: string | null;
  expectedBehavior?: string | null;
  verification?: string | null;
  ownerMembershipId?: string | null;
  labelIds?: string[];
  linkedRequirementIds?: string[];
}

// PATCH /api/product-items/:id
export interface UpdateProductItemRequest {
  version: number;
  requirement?: Partial<RequirementDetail>;
  bug?: Partial<BugDetail>;
}

export interface SetOwnerRequest {
  version: number;
  ownerMembershipId: string | null;
}

export interface SetLabelsRequest {
  version: number;
  labelIds: string[];
}

export interface CloseProductItemRequest {
  version: number;
  resolution: string;
}

export interface RestoreProductItemRequest {
  version: number;
  reason: string;
  ownerMembershipId: string;
}

// Inline priority literal mirrors `ProductTaskPriority` from
// `./product-tasks.js` (Task 7). Defined inline rather than imported because
// the product-tasks module does not exist yet; Task 7 will centralize this
// type and the import can be swapped in at that point. Keep the literal set
// in sync with `PRODUCT_TASK_PRIORITIES` in packages/product/src/types.ts.
export type ProductItemLinkTaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface LinkTaskRequest {
  title: string;
  priority?: ProductItemLinkTaskPriority;
}

export interface ProductItemListResponse {
  productItems: ProductItemSummary[];
}

export interface ProductItemResponse {
  productItem: ProductItemSummary;
}

export interface ProductItemDetailResponse {
  productItem: ProductItemDetail;
}
