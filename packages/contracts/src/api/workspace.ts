// Workspace Backlog Loop Agent — workspace + audit DTOs.
// Pure TypeScript: no Node/Express/SQLite/browser APIs.

import type { WorkspaceResource } from './workspace-resource.js';

export interface Workspace {
  id: string;
  name: string;
  storagePath: string;
  /** Unix milliseconds. */
  createdAt: number;
}

// POST /api/workspaces
export interface CreateWorkspaceRequest {
  name: string;
  /** Optional; daemon defaults to a relative dir when omitted. */
  storagePath?: string;
}
export interface CreateWorkspaceResponse {
  workspace: Workspace;
}

// GET /api/workspaces
export interface ListWorkspacesResponse {
  workspaces: Workspace[];
}

// GET /api/workspaces/:workspaceId
export interface GetWorkspaceResponse {
  workspace: Workspace;
}

// GET /api/workspaces/:workspaceId/overview — light summary. Aggregate counts
// start at 0 in Slice 1.1 and are populated as later slices ship
// (backlog/design-plans/installations/repos). `resources` is the unified
// Workspace Resource view (repo-backed code/knowledge plus light
// design_brand/other records) that drives the Overview next-step cards.
export interface WorkspaceOverviewResponse {
  workspace: Workspace;
  backlog: { total: number; byStatus: Record<string, number> };
  pendingReviews: number;
  installations: number;
  repos: number;
  resources: WorkspaceResource[];
  resourceCounts: Record<string, number>;
}

// ----- Audit ---------------------------------------------------------------

export type AuditActor = 'local' | 'system';

export interface AuditEvent {
  id: string;
  workspaceId: string | null;
  actor: AuditActor;
  /** Reserved for Phase 4 user attribution; null in Phase 1. */
  actorUserId?: string | null;
  objectType: string;
  objectId: string;
  eventType: string;
  beforeState?: unknown;
  afterState?: unknown;
  context?: unknown;
  /** Unix milliseconds. */
  createdAt: number;
}

// GET /api/workspaces/:workspaceId/audit?object_type=&event_type=
export interface ListAuditEventsResponse {
  events: AuditEvent[];
}

export type WorkspaceCapabilityType = 'design-system' | 'skill' | 'plugin';

export interface WorkspaceCapabilityBinding {
  id: string;
  workspaceId: string;
  capabilityType: WorkspaceCapabilityType;
  capabilityId: string;
  versionId?: string | null;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface InstallWorkspaceCapabilityRequest {
  capabilityType: WorkspaceCapabilityType;
  capabilityId: string;
  versionId?: string | null;
}

export interface InstallWorkspaceCapabilityResponse {
  binding: WorkspaceCapabilityBinding;
}

export interface ListWorkspaceCapabilityBindingsResponse {
  bindings: WorkspaceCapabilityBinding[];
}
