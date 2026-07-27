import { describe, expect, it } from 'vitest';
import { exampleProductTask } from '../src';
import type { ProductTaskStatus } from '../src/api/product-tasks';

describe('product task contracts', () => {
  it('default status is pending', () => {
    const statuses: ProductTaskStatus[] = ['pending', 'in_progress', 'waiting', 'pending_acceptance', 'done', 'cancelled'];
    expect(statuses).toContain(exampleProductTask.status);
    expect(exampleProductTask.status).toBe('pending');
  });
  it('task has no project binding in I-001', () => {
    expect(exampleProductTask).not.toHaveProperty('projectId');
    expect(exampleProductTask).not.toHaveProperty('taskConversationId');
  });
});
