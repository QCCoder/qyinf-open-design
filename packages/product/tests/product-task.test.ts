import { describe, expect, it } from 'vitest';
import {
  assertCanLink,
  ProductItemAssociationConflictError,
} from '../src/product-task';
import { CrossWorkspaceDeniedError } from '../src';
import { assignReadableNumber, assignProductTaskReadableNumber, PRODUCT_TASK_PREFIX } from '../src/readable-number';

describe('product task association invariants', () => {
  it('allows one requirement + one bug per task', () => {
    assertCanLink({ id: 'task_1', workspaceId: 'ws_a' }, [], 'requirement', { workspaceId: 'ws_a', productItemId: 'pi_r' });
    assertCanLink(
      { id: 'task_1', workspaceId: 'ws_a' },
      [{ kind: 'requirement', productItemId: 'pi_r', productItemWorkspaceId: 'ws_a' }],
      'bug',
      { workspaceId: 'ws_a', productItemId: 'pi_b' },
    );
  });
  it('rejects a second same-kind association', () => {
    const existing = [{ kind: 'requirement' as const, productItemId: 'pi_r1', productItemWorkspaceId: 'ws_a' }];
    expect(() =>
      assertCanLink({ id: 'task_1', workspaceId: 'ws_a' }, existing, 'requirement', { workspaceId: 'ws_a', productItemId: 'pi_r2' }),
    ).toThrow(ProductItemAssociationConflictError);
  });
  it('rejects cross-workspace product item', () => {
    expect(() =>
      assertCanLink({ id: 'task_1', workspaceId: 'ws_a' }, [], 'requirement', { workspaceId: 'ws_b', productItemId: 'pi_x' }),
    ).toThrow(CrossWorkspaceDeniedError);
  });
  it('ProductItemAssociationConflictError carries code + kind + taskId', () => {
    const err = new ProductItemAssociationConflictError('requirement', 'task_1');
    expect(err.code).toBe('PRODUCT_ITEM_ASSOCIATION_CONFLICT');
    expect(err.kind).toBe('requirement');
    expect(err.taskId).toBe('task_1');
  });
});

describe('readable numbers', () => {
  it('prefixes by kind with workspace sequence', () => {
    expect(assignReadableNumber('requirement', 1)).toBe('REQ-1');
    expect(assignReadableNumber('bug', 7)).toBe('BUG-7');
  });
  it('assigns product task readable number with TASK prefix', () => {
    expect(PRODUCT_TASK_PREFIX).toBe('TASK');
    expect(assignProductTaskReadableNumber(3)).toBe('TASK-3');
  });
});
