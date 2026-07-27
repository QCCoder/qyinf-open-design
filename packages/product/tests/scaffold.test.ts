import { describe, expect, it } from 'vitest';
import {
  PRODUCT_ITEM_KINDS,
  PRODUCT_ITEM_LIFECYCLE_STATES,
  PRODUCT_TASK_STATUSES,
} from '../src';

describe('product package scaffold', () => {
  it('exposes requirement/bug kinds', () => {
    expect(PRODUCT_ITEM_KINDS).toEqual(['requirement', 'bug']);
  });
  it('exposes the four non-execution lifecycle states', () => {
    expect(PRODUCT_ITEM_LIFECYCLE_STATES).toEqual(['draft', 'active', 'closed', 'archived']);
  });
  it('exposes the six product task statuses', () => {
    expect(PRODUCT_TASK_STATUSES).toEqual([
      'pending', 'in_progress', 'waiting', 'pending_acceptance', 'done', 'cancelled',
    ]);
  });
});
