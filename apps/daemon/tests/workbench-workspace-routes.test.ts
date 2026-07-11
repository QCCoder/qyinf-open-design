import type http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from '../src/server.js';

interface StartedServer {
  url: string;
  server: http.Server;
  shutdown?: () => Promise<void> | void;
}

describe('workbench workspace routes', () => {
  let started: StartedServer;
  let baseUrl: string;

  beforeAll(async () => {
    started = (await startServer({ port: 0, returnServer: true })) as StartedServer;
    baseUrl = started.url;
  });

  afterAll(async () => {
    if (started.shutdown) await started.shutdown();
    started.server.closeAllConnections?.();
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  });

  async function loginOwner(): Promise<string> {
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'owner@example.com', password: 'devpass123' }),
    });
    expect(login.status).toBe(200);
    return login.headers.get('set-cookie')!;
  }

  async function loginTeammate(): Promise<string> {
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'teammate@example.com', password: 'devpass123' }),
    });
    expect(login.status).toBe(200);
    return login.headers.get('set-cookie')!;
  }

  async function createWorkspace(cookie: string, title: string): Promise<{ workspaceId: string }> {
    const res = await fetch(`${baseUrl}/api/workspaces`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ title, summary: '' }),
    });
    expect(res.status).toBe(200);
    return (await res.json()) as { workspaceId: string };
  }

  async function createWorkspaceProject(
    cookie: string,
    workspaceId: string,
    title: string,
  ): Promise<{ workspaceId: string; projectId: string }> {
    const res = await fetch(`${baseUrl}/api/workspaces/${workspaceId}/projects`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ title, summary: '' }),
    });
    expect(res.status).toBe(200);
    return (await res.json()) as { workspaceId: string; projectId: string };
  }

  it('returns 401 without a session on GET /api/workspaces', async () => {
    const res = await fetch(`${baseUrl}/api/workspaces`);
    expect(res.status).toBe(401);
  });

  it('creates a Workbench workspace without automatically creating an OD project', async () => {
    const cookie = await loginOwner();
    const create = await fetch(`${baseUrl}/api/workspaces`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ title: 'Launch plan', summary: 'Roadmap' }),
    });
    expect(create.status).toBe(200);
    const created = await create.json() as { workspaceId: string; projectId?: string };
    expect(created.workspaceId).toBeTruthy();
    expect(created).not.toHaveProperty('projectId');

    // The workspace shows up in the home for the creator.
    const homeRes = await fetch(`${baseUrl}/api/workspaces`, { headers: { cookie } });
    expect(homeRes.status).toBe(200);
    const home = await homeRes.json() as { mine: { id: string }[]; teams: unknown[] };
    expect(home.mine.some((w) => w.id === created.workspaceId)).toBe(true);
  });

  it('hides workspace-backed OD projects from non-members', async () => {
    const ownerCookie = await loginOwner();
    const teammateCookie = await loginTeammate();
    const workspace = await createWorkspace(ownerCookie, 'Private strategy');
    const project = await createWorkspaceProject(ownerCookie, workspace.workspaceId, 'Private project');

    const direct = await fetch(`${baseUrl}/api/projects/${project.projectId}`, {
      headers: { cookie: teammateCookie },
    });
    expect(direct.status).toBe(403);

    const listRes = await fetch(`${baseUrl}/api/projects`, {
      headers: { cookie: teammateCookie },
    });
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json() as { projects: { id: string }[] };
    expect(listBody.projects.some((item) => item.id === project.projectId)).toBe(false);

    const ownerDirect = await fetch(`${baseUrl}/api/projects/${project.projectId}`, {
      headers: { cookie: ownerCookie },
    });
    expect(ownerDirect.status).toBe(200);
  });

  it('creates OD projects inside a workspace and lists them from the workspace detail', async () => {
    const ownerCookie = await loginOwner();
    const workspace = await createWorkspace(ownerCookie, 'Project container');
    const project = await createWorkspaceProject(ownerCookie, workspace.workspaceId, 'Prototype one');

    expect(project.workspaceId).toBe(workspace.workspaceId);
    expect(project.projectId).toBeTruthy();

    const detail = await fetch(`${baseUrl}/api/workspaces/${workspace.workspaceId}`, {
      headers: { cookie: ownerCookie },
    });
    expect(detail.status).toBe(200);
    const body = await detail.json() as {
      workspace: { id: string; title: string };
      projects: { projectId: string; title: string }[];
    };
    expect(body.workspace.id).toBe(workspace.workspaceId);
    expect(body.projects).toContainEqual(
      expect.objectContaining({ projectId: project.projectId, title: 'Prototype one' }),
    );
  });

  it('returns the user center with the current user and joined workspaces', async () => {
    const cookie = await loginOwner();
    const res = await fetch(`${baseUrl}/api/user-center`, { headers: { cookie } });
    expect(res.status).toBe(200);
    const body = await res.json() as {
      user: { email: string };
      workspaces: unknown[];
      invites?: unknown[];
    };
    expect(body.user.email).toBe('owner@example.com');
    expect(Array.isArray(body.workspaces)).toBe(true);
    expect(body).not.toHaveProperty('invites');
  });

  it('does not expose invite routes in the workspace-first product surface', async () => {
    const ownerCookie = await loginOwner();
    const teammateCookie = await loginTeammate();
    const workspace = await createWorkspace(ownerCookie, 'Workspace without invites');

    const inviteRes = await fetch(
      `${baseUrl}/api/workspaces/${workspace.workspaceId}/invites`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: ownerCookie },
        body: JSON.stringify({ email: 'teammate@example.com' }),
      },
    );
    expect(inviteRes.status).toBe(404);

    const acceptRes = await fetch(`${baseUrl}/api/invites/accept`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: teammateCookie },
      body: JSON.stringify({ token: 'legacy-token' }),
    });
    expect(acceptRes.status).toBe(404);
  });

  describe('DELETE /api/workspaces/:workspaceId', () => {
    it('deletes an empty workspace for the creator', async () => {
      const cookie = await loginOwner();
      const created = await createWorkspace(cookie, 'Delete me');

      const deleteRes = await fetch(`${baseUrl}/api/workspaces/${created.workspaceId}`, {
        method: 'DELETE',
        headers: { cookie },
      });
      expect(deleteRes.status).toBe(204);

      const homeRes = await fetch(`${baseUrl}/api/workspaces`, { headers: { cookie } });
      expect(homeRes.status).toBe(200);
      const home = await homeRes.json() as { mine: { id: string }[] };
      expect(home.mine.some((item) => item.id === created.workspaceId)).toBe(false);
    });

    it('returns 403 when a non-creator deletes a workspace', async () => {
      const ownerCookie = await loginOwner();
      const teammateCookie = await loginTeammate();
      const created = await createWorkspace(ownerCookie, 'Owner only');

      const deleteRes = await fetch(`${baseUrl}/api/workspaces/${created.workspaceId}`, {
        method: 'DELETE',
        headers: { cookie: teammateCookie },
      });
      expect(deleteRes.status).toBe(403);
      const body = await deleteRes.json() as { error: string };
      expect(body.error).toBe('workspace_delete_forbidden');
    });

    it('returns 409 when deleting a workspace that contains projects', async () => {
      const cookie = await loginOwner();
      const created = await createWorkspace(cookie, 'Not empty');
      await createWorkspaceProject(cookie, created.workspaceId, 'A project');

      const deleteRes = await fetch(`${baseUrl}/api/workspaces/${created.workspaceId}`, {
        method: 'DELETE',
        headers: { cookie },
      });
      expect(deleteRes.status).toBe(409);
      const body = await deleteRes.json() as { error: string };
      expect(body.error).toBe('workspace_not_empty');
    });

    it('returns 404 when deleting a non-existent workspace', async () => {
      const cookie = await loginOwner();

      const deleteRes = await fetch(`${baseUrl}/api/workspaces/non-existent-id`, {
        method: 'DELETE',
        headers: { cookie },
      });
      expect(deleteRes.status).toBe(404);
      const body = await deleteRes.json() as { error: string };
      expect(body.error).toBe('workspace_not_found');
    });
  });

  describe('PATCH /api/workspaces/:workspaceId', () => {
    it('renames a workspace for the creator', async () => {
      const cookie = await loginOwner();
      const created = await createWorkspace(cookie, 'Old title');

      const res = await fetch(`${baseUrl}/api/workspaces/${created.workspaceId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ title: 'New title' }),
      });
      expect(res.status).toBe(200);

      const detail = await fetch(`${baseUrl}/api/workspaces/${created.workspaceId}`, {
        headers: { cookie },
      });
      const body = await detail.json() as { workspace: { title: string } };
      expect(body.workspace.title).toBe('New title');
    });

    it('returns 403 when a non-creator renames a workspace', async () => {
      const ownerCookie = await loginOwner();
      const teammateCookie = await loginTeammate();
      const created = await createWorkspace(ownerCookie, 'Owner only');

      const res = await fetch(`${baseUrl}/api/workspaces/${created.workspaceId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie: teammateCookie },
        body: JSON.stringify({ title: 'Hijacked' }),
      });
      expect(res.status).toBe(403);
      const body = await res.json() as { error: string };
      expect(body.error).toBe('workspace_rename_forbidden');
    });

    it('returns 404 when renaming a non-existent workspace', async () => {
      const cookie = await loginOwner();

      const res = await fetch(`${baseUrl}/api/workspaces/non-existent-id`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ title: 'X' }),
      });
      expect(res.status).toBe(404);
      const body = await res.json() as { error: string };
      expect(body.error).toBe('workspace_not_found');
    });
  });
});
