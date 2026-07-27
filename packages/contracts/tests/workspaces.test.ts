import { describe, expect, it } from 'vitest';
import { exampleWorkspace, exampleMembership } from '../src/examples';
import type { MembershipRole } from '../src/api/workspaces';

describe('workspace contracts', () => {
  it('example workspace has stable fields', () => {
    expect(exampleWorkspace.id).toBe('ws_example');
    expect(exampleWorkspace.slug).toBe('example');
  });

  it('membership role is one of the defined roles', () => {
    const roles: MembershipRole[] = ['owner', 'admin', 'developer', 'reviewer', 'viewer'];
    expect(roles).toContain(exampleMembership.role);
  });
});
