// Product task contracts: a task is the delivery unit that associates to
// product items (requirements / bugs). Tasks carry owner, priority, status,
// delivery target, acceptance criteria, and labels — all scoped to the
// owning workspace. In I-001 tasks have no project binding: they are
// product-scoped, not project-scoped.

import type {
  Label,
  ProductItemKind,
  ProductItemLifecycleState,
} from './product-items.js';

export const PRODUCT_TASK_STATUSES = [
  'pending',
  'in_progress',
  'waiting',
  'pending_acceptance',
  'done',
  'cancelled',
] as const;
export type ProductTaskStatus = (typeof PRODUCT_TASK_STATUSES)[number];

export const PRODUCT_TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type ProductTaskPriority = (typeof PRODUCT_TASK_PRIORITIES)[number];

export const DELIVERY_TARGET_KINDS = [
  'artifact_approved',
  'pr_created',
  'merged',
  'deployed',
  'production_verified',
  'other',
] as const;
export type DeliveryTargetKind = (typeof DELIVERY_TARGET_KINDS)[number];

export interface ProductTask {
  id: string;
  workspaceId: string;
  readableNumber: string;
  title: string;
  ownerMembershipId: string | null;
  priority: ProductTaskPriority;
  status: ProductTaskStatus;
  deliveryTargetKind: DeliveryTargetKind | null;
  deliveryTarget: string;
  acceptanceCriteria: string;
  labels: Label[];
  version: number;
  createdAt: number;
  updatedAt: number;
}

export interface TaskProductItemLink {
  productItemId: string;
  kind: ProductItemKind;
  readableNumber: string;
  lifecycleState: ProductItemLifecycleState;
}

export interface ProductTaskDetail extends ProductTask {
  productItems: TaskProductItemLink[];
}

// POST /api/product-tasks
export interface CreateProductTaskRequest {
  creatorMembershipId: string;
  title: string;
  priority?: ProductTaskPriority;
  ownerMembershipId?: string | null;
  deliveryTargetKind?: DeliveryTargetKind | null;
  deliveryTarget?: string;
  acceptanceCriteria?: string;
  labelIds?: string[];
  requirementId?: string | null;
  bugId?: string | null;
}

// PATCH /api/product-tasks/:id
export interface UpdateProductTaskRequest {
  version: number;
  title?: string;
  priority?: ProductTaskPriority;
  ownerMembershipId?: string | null;
  status?: ProductTaskStatus;
  deliveryTargetKind?: DeliveryTargetKind | null;
  deliveryTarget?: string;
  acceptanceCriteria?: string;
  labelIds?: string[];
}

// POST /api/product-tasks/:id/product-items
export interface LinkProductItemRequest {
  productItemId: string;
  kind: ProductItemKind;
}

export interface ProductTaskListResponse {
  productTasks: ProductTask[];
}

export interface ProductTaskResponse {
  productTask: ProductTask;
}

export interface ProductTaskDetailResponse {
  productTask: ProductTaskDetail;
}
