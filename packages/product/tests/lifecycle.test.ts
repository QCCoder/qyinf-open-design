import { describe, expect, it } from 'vitest';
import { canTransition, ProductItemLifecycleError } from '../src/lifecycle';
import type { ProductItemLifecycleState } from '../src';

describe('product item lifecycle', () => {
  const cases: Array<[ProductItemLifecycleState, ProductItemLifecycleState, boolean]> = [
    ['draft', 'active', true],
    ['active', 'closed', true],
    ['closed', 'archived', true],
    ['closed', 'active', true], // restore
    ['archived', 'active', true], // restore
    ['draft', 'closed', false],
    ['draft', 'archived', false],
    ['active', 'archived', false],
    ['active', 'draft', false],
    ['archived', 'closed', false],
  ];
  for (const [from, to, ok] of cases) {
    it(`${from} → ${to} is ${ok ? 'legal' : 'illegal'}`, () => {
      expect(canTransition(from, to)).toBe(ok);
    });
  }
  it('ProductItemLifecycleError carries code + from + to', () => {
    const err = new ProductItemLifecycleError('active', 'archived');
    expect(err.code).toBe('PRODUCT_ITEM_LIFECYCLE_INVALID');
    expect(err.from).toBe('active');
    expect(err.to).toBe('archived');
  });
});
