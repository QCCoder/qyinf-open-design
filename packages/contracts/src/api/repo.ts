// Workspace Backlog Loop Agent — repository binding DTOs. Pure TypeScript.

export type RepoKind = 'code' | 'knowledge';
export type RepoSourceType = 'git' | 'local';
export type RepoSyncStatus = 'idle' | 'syncing' | 'ok' | 'error';

export interface RepoBinding {
  id: string;
  workspaceId: string;
  kind: RepoKind;
  sourceType: RepoSourceType;
  sourceRef: string;
  authScope: unknown | null;
  localRoot: string;
  syncStatus: RepoSyncStatus;
  syncError: string | null;
  lastSyncedAt: number | null;
  createdAt: number;
}

// POST /api/workspaces/:workspaceId/repos
export interface BindRepoRequest {
  kind: RepoKind;
  sourceType: RepoSourceType;
  sourceRef: string;
  authScope?: unknown;
}
export interface BindRepoResponse { repo: RepoBinding; }

// GET /api/workspaces/:workspaceId/repos
export interface ListReposResponse { repos: RepoBinding[]; }

// GET /api/workspaces/:workspaceId/repos/:repoId/files?path=<rel>
export interface RepoFileEntry { name: string; type: 'file' | 'dir'; size: number; }
export interface ListRepoFilesResponse { entries: RepoFileEntry[]; }
