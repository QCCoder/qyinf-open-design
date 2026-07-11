// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser, WorkspaceCard } from '@open-design/contracts';
import { UserCenterPanel } from '../../src/components/UserCenterPanel';

const user: SessionUser = { id: 'u1', email: 'owner@example.com', displayName: 'Owner' };
const workspaces: WorkspaceCard[] = [
  {
    id: 'ws-1',
    title: 'Launch',
    summary: '',
    ownerKind: 'mine',
    teamId: null,
    role: 'owner',
    projectCount: 1,
  },
];
afterEach(() => {
  cleanup();
});

describe('UserCenterPanel', () => {
  it('shows the current user, joined workspaces, and a sign out action', () => {
    render(
      <UserCenterPanel
        user={user}
        workspaces={workspaces}
        onSignOut={vi.fn()}
      />,
    );

    expect(screen.getByText('Owner')).toBeTruthy();
    expect(screen.getByText('owner@example.com')).toBeTruthy();
    expect(screen.getByText('Launch')).toBeTruthy();
    expect(screen.queryByText(/pending invites/i)).toBeNull();
    expect(screen.getByRole('button', { name: /sign out/i })).toBeTruthy();
  });

  it('calls onSignOut when the sign out button is clicked', () => {
    const onSignOut = vi.fn();
    render(
      <UserCenterPanel
        user={user}
        workspaces={workspaces}
        onSignOut={onSignOut}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /sign out/i }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });
});
