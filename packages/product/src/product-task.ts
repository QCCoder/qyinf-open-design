import type {
  ProductItemKind, ProductTaskStatus, ProductTaskPriority, DeliveryTargetKind,
} from './types.js';
import { CrossWorkspaceDeniedError } from './product-item.js';
import type { LabelRef } from './product-item.js';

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
  labels: LabelRef[];
  version: number;
  createdAt: number;
  updatedAt: number;
}

export interface TaskProductItemAssociation {
  taskId: string;
  taskWorkspaceId: string;
  productItemId: string;
  productItemWorkspaceId: string;
  kind: ProductItemKind;
  creatorMembershipId: string;
  createdAt: number;
}

export interface BugRequirementAssociation {
  bugId: string;
  requirementId: string;
  workspaceId: string;
  creatorMembershipId: string;
  createdAt: number;
}

export class ProductItemAssociationConflictError extends Error {
  readonly code = 'PRODUCT_ITEM_ASSOCIATION_CONFLICT' as const;
  constructor(readonly kind: ProductItemKind, readonly taskId: string) {
    super(`task ${taskId} already references a ${kind}`);
    this.name = 'ProductItemAssociationConflictError';
  }
}

interface ExistingLink { kind: ProductItemKind; productItemId: string; productItemWorkspaceId: string; }
interface LinkTarget { workspaceId: string; productItemId: string; }

export function assertCanLink(
  task: Pick<ProductTask, 'workspaceId' | 'id'>,
  existing: ExistingLink[],
  kind: ProductItemKind,
  target: LinkTarget,
): void {
  if (task.workspaceId !== target.workspaceId) {
    throw new CrossWorkspaceDeniedError(
      `product item ${target.productItemId} is not in workspace ${task.workspaceId}`,
    );
  }
  const clash = existing.find((l) => l.kind === kind && l.productItemId !== target.productItemId);
  if (clash) throw new ProductItemAssociationConflictError(kind, task.id);
}
