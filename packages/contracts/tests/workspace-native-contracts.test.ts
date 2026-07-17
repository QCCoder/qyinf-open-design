import { describe, expect, it } from 'vitest';
import type {
  ArtifactManifest,
  InstallWorkspaceCapabilityRequest,
  InstallWorkspaceCapabilityResponse,
  Project,
  Workspace,
  WorkspaceCapabilityBinding,
} from '../src/index.js';

describe('workspace-native contracts', () => {
  it('models work-producing objects with workspace ownership', () => {
    const workspace: Workspace = {
      id: 'workspace-main',
      name: 'Main Workspace',
      storagePath: 'workspaces/main',
      createdAt: 1,
    };
    const project: Project = {
      id: 'project-1',
      workspaceId: workspace.id,
      name: 'Landing Page',
      skillId: null,
      designSystemId: null,
      createdAt: 1,
      updatedAt: 1,
    };
    const artifact: ArtifactManifest = {
      version: 1,
      workspaceId: workspace.id,
      kind: 'html',
      title: 'Landing Page',
      entry: 'index.html',
      renderer: 'html',
      exports: ['html'],
      sourceProjectId: project.id,
    };

    expect(project.workspaceId).toBe('workspace-main');
    expect(artifact.workspaceId).toBe('workspace-main');
  });

  it('models global capability installation into a workspace', () => {
    const request: InstallWorkspaceCapabilityRequest = {
      capabilityType: 'skill',
      capabilityId: 'skill:brainstorming',
      versionId: 'version-1',
    };
    const binding: WorkspaceCapabilityBinding = {
      id: 'binding-1',
      workspaceId: 'workspace-main',
      capabilityType: 'skill',
      capabilityId: 'skill:brainstorming',
      versionId: 'version-1',
      enabled: true,
      createdAt: 1,
      updatedAt: 1,
    };
    const response: InstallWorkspaceCapabilityResponse = { binding };

    expect(request.capabilityType).toBe('skill');
    expect(response.binding.workspaceId).toBe('workspace-main');
  });
});
