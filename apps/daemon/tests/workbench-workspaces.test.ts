import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createWorkbenchWorkspaceStore } from '../src/workbench-workspace-store.js';

function tempDataDir() {
  return mkdtempSync(join(tmpdir(), 'wb-ws-'));
}

describe('workbench workspace store', () => {
  it('creates a workspace with an owner membership row', () => {
    const store = createWorkbenchWorkspaceStore({ dataDir: tempDataDir() });
    const workspace = store.createWorkspace({
      title: 'Launch plan',
      summary: 'Roadmap',
      ownerUserId: 'user-owner',
      teamId: null,
    });

    expect(workspace.id).toBeTruthy();
    expect(workspace.title).toBe('Launch plan');
    expect(store.isWorkspaceMember(workspace.id, 'user-owner')).toBe(true);
    expect(store.isWorkspaceMember(workspace.id, 'user-teammate')).toBe(false);
  });

  it('binds OD projects inside a workspace and checks project membership through the workspace', () => {
    const store = createWorkbenchWorkspaceStore({ dataDir: tempDataDir() });
    const workspace = store.createWorkspace({
      title: 'Launch plan',
      summary: 'Roadmap',
      ownerUserId: 'user-owner',
      teamId: null,
    });
    const project = store.addWorkspaceProject({
      workspaceId: workspace.id,
      projectId: 'project-1',
      title: 'Prototype',
      createdByUserId: 'user-owner',
    });

    expect(project).toMatchObject({
      workspaceId: workspace.id,
      projectId: 'project-1',
      title: 'Prototype',
      createdByUserId: 'user-owner',
    });
    expect(store.listWorkspaceProjects(workspace.id, 'user-owner')).toHaveLength(1);
    expect(store.listWorkspaceProjects(workspace.id, 'user-teammate')).toHaveLength(0);
    expect(store.isProjectMember('project-1', 'user-owner')).toBe(true);
    expect(store.isProjectMember('project-1', 'user-teammate')).toBe(false);
  });

  it('grants the owner role to the creator and only the owner', () => {
    const store = createWorkbenchWorkspaceStore({ dataDir: tempDataDir() });
    const workspace = store.createWorkspace({
      title: 'Launch plan',
      summary: 'Roadmap',
      ownerUserId: 'user-owner',
      teamId: null,
    });

    expect(store.requireWorkspaceRole(workspace.id, 'user-owner', 'owner')).toBe(true);
    expect(store.requireWorkspaceRole(workspace.id, 'user-teammate', 'owner')).toBe(false);
  });

  it('returns only joined personal workspaces in listWorkspaceHome', () => {
    const store = createWorkbenchWorkspaceStore({ dataDir: tempDataDir() });
    const owner = 'user-owner';
    const teammate = 'user-teammate';
    const workspace = store.createWorkspace({
      title: 'Launch plan',
      summary: 'Roadmap',
      ownerUserId: owner,
      teamId: null,
    });

    expect(store.listWorkspaceHome(owner).mine).toHaveLength(1);
    expect(store.listWorkspaceHome(owner).mine[0]).toMatchObject({
      id: workspace.id,
      ownerKind: 'mine',
      role: 'owner',
      teamId: null,
    });
    // Non-members do not see the workspace.
    expect(store.listWorkspaceHome(teammate).mine).toHaveLength(0);
  });

  it('allows multiple workspaces without binding them to an OD project', () => {
    const store = createWorkbenchWorkspaceStore({ dataDir: tempDataDir() });
    const first = store.createWorkspace({
      title: 'First',
      summary: '',
      ownerUserId: 'user-owner',
      teamId: null,
    });
    const second = store.createWorkspace({
      title: 'Second',
      summary: '',
      ownerUserId: 'user-owner',
      teamId: null,
    });

    expect(first.id).not.toBe(second.id);
  });

  describe('deleteWorkspace', () => {
    it('lets the workspace creator delete an empty workspace', async () => {
      const store = createWorkbenchWorkspaceStore({ dataDir: tempDataDir() });
      const owner = 'user-owner';
      const workspace = store.createWorkspace({
        title: 'Empty space',
        summary: '',
        ownerUserId: owner,
        teamId: null,
      });

      await expect(store.deleteWorkspace(workspace.id, owner)).resolves.toBe('deleted');

      const home = store.listWorkspaceHome(owner);
      expect(home.mine.some((item) => item.id === workspace.id)).toBe(false);
    });

    it('blocks a non-creator from deleting a workspace', async () => {
      const store = createWorkbenchWorkspaceStore({ dataDir: tempDataDir() });
      const owner = 'user-owner';
      const teammate = 'user-teammate';
      const workspace = store.createWorkspace({
        title: 'Owner space',
        summary: '',
        ownerUserId: owner,
        teamId: null,
      });

      await expect(store.deleteWorkspace(workspace.id, teammate)).resolves.toBe('forbidden');

      // Workspace should still exist for owner
      const home = store.listWorkspaceHome(owner);
      expect(home.mine.some((item) => item.id === workspace.id)).toBe(true);
    });

    it('blocks deleting a workspace that still contains projects', async () => {
      const store = createWorkbenchWorkspaceStore({ dataDir: tempDataDir() });
      const owner = 'user-owner';
      const workspace = store.createWorkspace({
        title: 'Project space',
        summary: '',
        ownerUserId: owner,
        teamId: null,
      });
      store.addWorkspaceProject({
        workspaceId: workspace.id,
        projectId: 'project-1',
        title: 'Project inside space',
        createdByUserId: owner,
      });

      await expect(store.deleteWorkspace(workspace.id, owner)).resolves.toBe('not_empty');

      // Workspace should still exist
      const home = store.listWorkspaceHome(owner);
      expect(home.mine.some((item) => item.id === workspace.id)).toBe(true);
    });

    it('returns not_found when deleting a non-existent workspace', async () => {
      const store = createWorkbenchWorkspaceStore({ dataDir: tempDataDir() });

      await expect(store.deleteWorkspace('non-existent-id', 'user-owner')).resolves.toBe('not_found');
    });
  });

  describe('renameWorkspace', () => {
    it('lets the creator rename a workspace', async () => {
      const store = createWorkbenchWorkspaceStore({ dataDir: tempDataDir() });
      const owner = 'user-owner';
      const workspace = store.createWorkspace({
        title: 'Old name',
        summary: '',
        ownerUserId: owner,
        teamId: null,
      });

      await expect(store.renameWorkspace(workspace.id, owner, 'New name')).resolves.toBe('renamed');

      const detail = store.getWorkspaceDetail(workspace.id, owner);
      expect(detail?.workspace.title).toBe('New name');
    });

    it('blocks a non-creator from renaming a workspace', async () => {
      const store = createWorkbenchWorkspaceStore({ dataDir: tempDataDir() });
      const owner = 'user-owner';
      const workspace = store.createWorkspace({
        title: 'Owner space',
        summary: '',
        ownerUserId: owner,
        teamId: null,
      });

      await expect(store.renameWorkspace(workspace.id, 'user-teammate', 'Hijacked')).resolves.toBe('forbidden');

      const detail = store.getWorkspaceDetail(workspace.id, owner);
      expect(detail?.workspace.title).toBe('Owner space');
    });

    it('returns not_found when renaming a non-existent workspace', async () => {
      const store = createWorkbenchWorkspaceStore({ dataDir: tempDataDir() });

      await expect(store.renameWorkspace('non-existent-id', 'user-owner', 'X')).resolves.toBe('not_found');
    });

    it('trims the new title before saving', async () => {
      const store = createWorkbenchWorkspaceStore({ dataDir: tempDataDir() });
      const owner = 'user-owner';
      const workspace = store.createWorkspace({
        title: 'Old name',
        summary: '',
        ownerUserId: owner,
        teamId: null,
      });

      await store.renameWorkspace(workspace.id, owner, '  Trimmed name  ');

      const detail = store.getWorkspaceDetail(workspace.id, owner);
      expect(detail?.workspace.title).toBe('Trimmed name');
    });
  });
});
