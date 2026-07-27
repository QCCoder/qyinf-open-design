import { describe, expect, it } from 'vitest';
import {
  API_ERROR_CODES, exampleRequirement, exampleBug, exampleLabel,
} from '../src';
import type { ProductItemLifecycleState } from '../src/api/product-items';

describe('product item contracts', () => {
  it('exposes the four lifecycle states on the example', () => {
    const states: ProductItemLifecycleState[] = ['draft', 'active', 'closed', 'archived'];
    expect(states).toContain(exampleRequirement.lifecycleState);
    expect(states).toContain(exampleBug.lifecycleState);
  });
  it('requirement and bug carry distinct structured fields', () => {
    // Brief's example types are `ProductItemDetail`; the distinct
    // `goal` / `symptom` fields live on the nested `requirement` / `bug`
    // detail objects. Accessing them through the nullable detail accessor
    // matches the real contract shape.
    expect(typeof exampleRequirement.requirement?.goal).toBe('string');
    expect(typeof exampleBug.bug?.symptom).toBe('string');
  });
  it('error codes include association conflict + cross workspace denial', () => {
    expect(API_ERROR_CODES).toContain('PRODUCT_ITEM_ASSOCIATION_CONFLICT');
    expect(API_ERROR_CODES).toContain('CROSS_WORKSPACE_DENIED');
  });
  it('label is workspace-scoped', () => {
    expect(exampleLabel.workspaceId).toBe(exampleRequirement.workspaceId);
  });
});
