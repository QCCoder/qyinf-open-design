// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchSession,
  fetchWorkspaceDetail,
  fetchUserCenter,
  fetchWorkspaceHome,
  createWorkspace,
  createWorkspaceProject,
  login,
  logout,
  deleteWorkspace,
  renameWorkspace,
} from '../../src/providers/workbench';

afterEach(() => {
  vi.restoreAllMocks();
});

function mockFetch(response: Response) {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(response);
}

describe('workbench provider', () => {
  it('fetches the current session from /api/auth/me', async () => {
    mockFetch(Response.json({ user: { id: 'u1', email: 'owner@example.com', displayName: 'Owner' } }));
    await expect(fetchSession()).resolves.toEqual({
      id: 'u1',
      email: 'owner@example.com',
      displayName: 'Owner',
    });
    expect(fetch).toHaveBeenCalledWith('/api/auth/me', { credentials: 'include' });
  });

  it('logs in through /api/auth/login', async () => {
    mockFetch(Response.json({ user: { id: 'u1', email: 'owner@example.com', displayName: 'Owner' } }));
    await expect(login('owner@example.com', 'devpass123')).resolves.toMatchObject({ id: 'u1' });
    expect(fetch).toHaveBeenCalledWith('/api/auth/login', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@example.com', password: 'devpass123' }),
    }));
  });

  it('logs out through /api/auth/logout', async () => {
    mockFetch(Response.json({ ok: true }));
    await expect(logout()).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledWith('/api/auth/logout', { method: 'POST', credentials: 'include' });
  });

  it('fetches workspace home from /api/workspaces', async () => {
    const home = { mine: [], teams: [] };
    mockFetch(Response.json(home));
    await expect(fetchWorkspaceHome()).resolves.toEqual(home);
    expect(fetch).toHaveBeenCalledWith('/api/workspaces', { credentials: 'include' });
  });

  it('fetches workspace detail from /api/workspaces/:id', async () => {
    const detail = {
      workspace: {
        id: 'ws-1',
        title: 'Space',
        summary: '',
        ownerKind: 'mine',
        teamId: null,
        role: 'owner',
        projectCount: 0,
      },
      projects: [],
    };
    mockFetch(Response.json(detail));
    await expect(fetchWorkspaceDetail('ws-1')).resolves.toEqual(detail);
    expect(fetch).toHaveBeenCalledWith('/api/workspaces/ws-1', { credentials: 'include' });
  });

  it('creates a workspace without an OD project through /api/workspaces', async () => {
    mockFetch(Response.json({ workspaceId: 'ws-1' }));
    await expect(createWorkspace({ title: 'Space' })).resolves.toEqual({ workspaceId: 'ws-1' });
    expect(fetch).toHaveBeenCalledWith('/api/workspaces', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Space' }),
    }));
  });

  it('creates an OD project inside a workspace', async () => {
    mockFetch(Response.json({ workspaceId: 'ws-1', projectId: 'project-1' }));
    await expect(createWorkspaceProject('ws-1', { title: 'Prototype' })).resolves.toEqual({
      workspaceId: 'ws-1',
      projectId: 'project-1',
    });
    expect(fetch).toHaveBeenCalledWith('/api/workspaces/ws-1/projects', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Prototype' }),
    }));
  });

  it('fetches user center from /api/user-center', async () => {
    const body = { user: { id: 'u1', email: 'owner@example.com', displayName: 'Owner' }, workspaces: [] };
    mockFetch(Response.json(body));
    await expect(fetchUserCenter()).resolves.toEqual(body);
    expect(fetch).toHaveBeenCalledWith('/api/user-center', { credentials: 'include' });
  });

  it('deletes a workspace', async () => {
    mockFetch(new Response(null, { status: 204 }));
    await expect(deleteWorkspace('workspace-1')).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledWith(
      '/api/workspaces/workspace-1',
      expect.objectContaining({ method: 'DELETE', credentials: 'include' }),
    );
  });

  it('surfaces delete failures', async () => {
    mockFetch(
      new Response(JSON.stringify({ error: 'workspace_not_empty' }), {
        status: 409,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(deleteWorkspace('workspace-1')).rejects.toThrow('workspace_not_empty');
  });

  it('renames a workspace through PATCH /api/workspaces/:id and returns the detail', async () => {
    const detail = {
      workspace: {
        id: 'ws-1',
        title: 'Renamed space',
        summary: '',
        ownerKind: 'mine',
        teamId: null,
        role: 'owner',
        projectCount: 0,
      },
      projects: [],
    };
    mockFetch(Response.json(detail));
    await expect(renameWorkspace('ws-1', 'Renamed space')).resolves.toEqual(detail);
    expect(fetch).toHaveBeenCalledWith(
      '/api/workspaces/ws-1',
      expect.objectContaining({
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Renamed space' }),
      }),
    );
  });

  it('surfaces rename failures', async () => {
    mockFetch(
      new Response(JSON.stringify({ error: 'workspace_rename_forbidden' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(renameWorkspace('ws-1', 'Renamed space')).rejects.toThrow('workspace_rename_forbidden');
  });
});
