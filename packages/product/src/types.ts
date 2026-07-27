export const PRODUCT_ITEM_KINDS = ['requirement', 'bug'] as const;
export type ProductItemKind = (typeof PRODUCT_ITEM_KINDS)[number];

export const PRODUCT_ITEM_LIFECYCLE_STATES = ['draft', 'active', 'closed', 'archived'] as const;
export type ProductItemLifecycleState = (typeof PRODUCT_ITEM_LIFECYCLE_STATES)[number];

export const PRODUCT_TASK_STATUSES = [
  'pending', 'in_progress', 'waiting', 'pending_acceptance', 'done', 'cancelled',
] as const;
export type ProductTaskStatus = (typeof PRODUCT_TASK_STATUSES)[number];

export const PRODUCT_TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type ProductTaskPriority = (typeof PRODUCT_TASK_PRIORITIES)[number];

export const DELIVERY_TARGET_KINDS = [
  'artifact_approved', 'pr_created', 'merged', 'deployed', 'production_verified', 'other',
] as const;
export type DeliveryTargetKind = (typeof DELIVERY_TARGET_KINDS)[number];

export const MEMBERSHIP_ROLES = ['owner', 'admin', 'developer', 'reviewer', 'viewer'] as const;
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];
