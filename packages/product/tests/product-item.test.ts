import { describe, expect, it } from 'vitest';
import {
  assertActivate,
  assertClose,
  assertRestore,
  ProductItemOwnerRequiredError,
  CrossWorkspaceDeniedError,
  ProductItemResolutionRequiredError,
} from '../src/product-item';
import type { ProductItem } from '../src';

function base(over: Partial<ProductItem> = {}): ProductItem {
  return {
    id: 'pi_1', workspaceId: 'ws_a', kind: 'requirement', readableNumber: 'REQ-1',
    creatorMembershipId: 'mem_creator', ownerMembershipId: null, lifecycleState: 'draft',
    resolution: null, labels: [], closedAt: null, archivedAt: null, version: 1,
    createdAt: 0, updatedAt: 0, ...over,
  };
}

describe('product item invariants', () => {
  it('activate requires a same-workspace owner', () => {
    const item = base({ lifecycleState: 'draft' });
    expect(() => assertActivate(item, null)).toThrow(ProductItemOwnerRequiredError);
    expect(() => assertActivate(item, { membershipId: 'mem_o', workspaceId: 'ws_b' }))
      .toThrow(CrossWorkspaceDeniedError);
    assertActivate(item, { membershipId: 'mem_o', workspaceId: 'ws_a' }); // ok
  });
  it('close requires a non-empty resolution', () => {
    const item = base({ lifecycleState: 'active', ownerMembershipId: 'mem_o' });
    expect(() => assertClose(item, '')).toThrow(ProductItemResolutionRequiredError);
    expect(() => assertClose(item, null)).toThrow(ProductItemResolutionRequiredError);
    assertClose(item, 'shipped in v2'); // ok
  });
  it('restore re-validates owner in same workspace', () => {
    const closed = base({ lifecycleState: 'closed', ownerMembershipId: 'mem_o', resolution: 'done' });
    expect(() => assertRestore(closed, { membershipId: 'mem_o', workspaceId: 'ws_b' }))
      .toThrow(CrossWorkspaceDeniedError);
    assertRestore(closed, { membershipId: 'mem_o', workspaceId: 'ws_a' }); // ok
  });
});
