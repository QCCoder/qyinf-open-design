import type {
  ProductItemKind, ProductItemLifecycleState, MembershipRole,
} from './types.js';

export interface LabelRef { id: string; workspaceId: string; name: string; color?: string | null; }
export interface Label extends LabelRef { disabled: boolean; }
export interface Decision {
  id: string; deciderMembershipId: string; decidedAt: number; summary: string; rationale?: string;
}
export interface Requirement {
  productItemId: string; goal: string; background?: string | null;
  acceptanceCriteria?: string | null; decisions: Decision[];
}
export interface Bug {
  productItemId: string; symptom: string; environment?: string | null;
  reproduction?: string | null; expectedBehavior?: string | null; verification?: string | null;
}
export interface ProductItem {
  id: string;
  workspaceId: string;
  kind: ProductItemKind;
  readableNumber: string;
  creatorMembershipId: string;
  ownerMembershipId: string | null;
  lifecycleState: ProductItemLifecycleState;
  resolution: string | null;
  labels: LabelRef[];
  closedAt: number | null;
  archivedAt: number | null;
  version: number;
  createdAt: number;
  updatedAt: number;
}

export interface MembershipRef { membershipId: string; workspaceId: string; role?: MembershipRole; }

export class ProductItemOwnerRequiredError extends Error {
  readonly code = 'PRODUCT_ITEM_OWNER_REQUIRED' as const;
  constructor() { super('activating a product item requires a same-workspace owner'); this.name = 'ProductItemOwnerRequiredError'; }
}
export class ProductItemResolutionRequiredError extends Error {
  readonly code = 'PRODUCT_ITEM_LIFECYCLE_INVALID' as const;
  constructor() { super('closing a product item requires a non-empty resolution'); this.name = 'ProductItemResolutionRequiredError'; }
}
export class CrossWorkspaceDeniedError extends Error {
  readonly code = 'CROSS_WORKSPACE_DENIED' as const;
  constructor(msg: string) { super(msg); this.name = 'CrossWorkspaceDeniedError'; }
}

function assertSameWorkspaceMembership(item: Pick<ProductItem, 'workspaceId'>, owner: MembershipRef): void {
  if (item.workspaceId !== owner.workspaceId) {
    throw new CrossWorkspaceDeniedError(
      `owner membership ${owner.membershipId} is not in workspace ${item.workspaceId}`,
    );
  }
}

export function assertActivate(item: ProductItem, owner: MembershipRef | null): void {
  if (!owner) throw new ProductItemOwnerRequiredError();
  assertSameWorkspaceMembership(item, owner);
}

export function assertClose(item: ProductItem, resolution: string | null): void {
  if (resolution == null || resolution.trim().length === 0) throw new ProductItemResolutionRequiredError();
}

export function assertRestore(item: ProductItem, owner: MembershipRef): void {
  assertSameWorkspaceMembership(item, owner);
}
