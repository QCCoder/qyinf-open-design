// Workspace Backlog Loop Agent — unified workspace resource DTOs.
// Pure TypeScript: no Node/Express/SQLite/browser APIs.
//
// A Workspace Resource is the unified view the onboarding flow and Workspace
// Overview consume. `code` and `knowledge` resources are backed by a real
// Repository Binding (clone or local path); `design_brand` and `other`
// resources are light records that capture intent + source without invoking
// the legacy OD design-system importer.

export type WorkspaceResourcePurpose = 'code' | 'knowledge' | 'design_brand' | 'other';
export type WorkspaceResourceSourceType = 'git' | 'local';
export type WorkspaceResourceStatus = 'idle' | 'syncing' | 'ok' | 'error';

export interface WorkspaceResource {
  id: string;
  workspaceId: string;
  purpose: WorkspaceResourcePurpose;
  sourceType: WorkspaceResourceSourceType;
  sourceRef: string;
  displayName: string | null;
  /** Set for repo-backed resources (code/knowledge); null for light records. */
  repositoryId: string | null;
  /** Resolved on-disk root for repo-backed resources; null for light records. */
  localRoot: string | null;
  status: WorkspaceResourceStatus;
  error: string | null;
  /** Unix milliseconds. */
  createdAt: number;
}

// POST /api/workspaces/:workspaceId/resources
export interface CreateWorkspaceResourceRequest {
  purpose: WorkspaceResourcePurpose;
  sourceType: WorkspaceResourceSourceType;
  sourceRef: string;
  displayName?: string;
}
export interface CreateWorkspaceResourceResponse {
  resource: WorkspaceResource;
}

// GET /api/workspaces/:workspaceId/resources
export interface ListWorkspaceResourcesResponse {
  resources: WorkspaceResource[];
}
