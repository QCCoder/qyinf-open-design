import type { ProductItemKind } from './types.js';

const PREFIX: Record<ProductItemKind, string> = { requirement: 'REQ', bug: 'BUG' };

export function assignReadableNumber(kind: ProductItemKind, seq: number): string {
  return `${PREFIX[kind]}-${seq}`;
}

export const PRODUCT_TASK_PREFIX = 'TASK';
export function assignProductTaskReadableNumber(seq: number): string {
  return `${PRODUCT_TASK_PREFIX}-${seq}`;
}
