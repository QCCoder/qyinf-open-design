import type { ProductItemLifecycleState } from './types.js';

export class ProductItemLifecycleError extends Error {
  readonly code = 'PRODUCT_ITEM_LIFECYCLE_INVALID' as const;
  constructor(readonly from: ProductItemLifecycleState, readonly to: ProductItemLifecycleState) {
    super(`illegal product item lifecycle transition ${from} → ${to}`);
    this.name = 'ProductItemLifecycleError';
  }
}

const LEGAL: Record<ProductItemLifecycleState, ProductItemLifecycleState[]> = {
  draft: ['active'],
  active: ['closed'],
  closed: ['archived', 'active'],
  archived: ['active'],
};

export function canTransition(from: ProductItemLifecycleState, to: ProductItemLifecycleState): boolean {
  return LEGAL[from].includes(to);
}

export function assertTransition(
  from: ProductItemLifecycleState,
  to: ProductItemLifecycleState,
): ProductItemLifecycleState {
  if (!canTransition(from, to)) throw new ProductItemLifecycleError(from, to);
  return to;
}
