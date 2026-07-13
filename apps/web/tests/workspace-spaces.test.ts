import { describe, expect, it } from 'vitest';

import {
  createInitialWorkspaceSpaces,
  createWorkspaceSpace,
} from '../src/components/workspace-spaces';

describe('workspace spaces', () => {
  it('starts with only the main space', () => {
    expect(createInitialWorkspaceSpaces()).toEqual([
      { id: 'main', name: 'Main 空间', kind: 'main' },
    ]);
  });

  it('creates user spaces from supplied names', () => {
    expect(createWorkspaceSpace('产品原型空间')).toEqual({
      id: 'space-chan-pin-yuan-xing-kong-jian',
      name: '产品原型空间',
      kind: 'user',
    });
  });

  it('falls back to a stable user space name when the input is empty', () => {
    expect(createWorkspaceSpace('   ')).toEqual({
      id: 'space-untitled-space',
      name: 'Untitled space',
      kind: 'user',
    });
  });
});
