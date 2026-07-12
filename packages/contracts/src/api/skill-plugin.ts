// Workspace Backlog Loop Agent — skill/plugin library + installation DTOs. Pure TS.

export type SkillPluginSourceKind = 'scan-file' | 'authored';
export type SkillPluginVersionSource = 'scan-import' | 'authored';

export interface SkillPluginLibraryItem {
  id: string;
  name: string;
  description: string | null;
  sourceKind: SkillPluginSourceKind;
  sourceRef: string;
  definitionJson: string | null;
  currentVersionId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface SkillPluginVersion {
  id: string;
  libraryItemId: string;
  version: string;
  contentRef: string;
  contentDigest: string | null;
  definitionSnapshot: string;
  source: SkillPluginVersionSource;
  createdAt: number;
}

// POST /api/skill-plugins (create authored; auto-creates version 0.1.0)
export interface CreateSkillPluginRequest {
  name: string;
  description?: string;
  /** Authored inline definition (object). Stored as definition_json + version definition_snapshot. */
  definition?: unknown;
}
export interface CreateSkillPluginResponse { item: SkillPluginLibraryItem; initialVersion: SkillPluginVersion; }

// GET /api/skill-plugins
export interface ListSkillPluginsResponse { items: SkillPluginLibraryItem[]; }

// GET /api/skill-plugins/:itemId
export interface GetSkillPluginResponse { item: SkillPluginLibraryItem; currentVersion: SkillPluginVersion | null; }

// PATCH /api/skill-plugins/:itemId
export interface UpdateSkillPluginRequest { name?: string; description?: string | null; currentVersionId?: string | null; }

// POST /api/skill-plugins/:itemId/versions (auto-bumps version if omitted)
export interface AddSkillPluginVersionRequest { definition?: unknown; version?: string; }
export interface AddSkillPluginVersionResponse { version: SkillPluginVersion; }
// GET /api/skill-plugins/:itemId/versions
export interface ListSkillPluginVersionsResponse { versions: SkillPluginVersion[]; }

// POST /api/skills/import-scan
export interface ImportScanSkillRequest { skillId: string; }
export interface ImportScanSkillResponse { item: SkillPluginLibraryItem; version: SkillPluginVersion; }

// ----- Workspace installation -----

export interface WorkspaceSkillInstallation {
  id: string;
  workspaceId: string;
  libraryItemId: string;
  installedVersionId: string;
  enabled: number; // 0 | 1
  runConfig: string | null;
  authorizedResources: string | null;
  createdAt: number;
  updatedAt: number;
}

// POST /api/workspaces/:workspaceId/skill-installations
export interface InstallSkillPluginRequest {
  libraryItemId: string;
  installedVersionId: string;
  enabled?: number;
  runConfig?: unknown;
  authorizedResources?: unknown;
}
export interface InstallSkillPluginResponse { installation: WorkspaceSkillInstallation; }
// GET /api/workspaces/:workspaceId/skill-installations
export interface ListSkillInstallationsResponse { installations: WorkspaceSkillInstallation[]; }
// PUT /api/workspaces/:workspaceId/skill-installations/:instId
export interface UpdateSkillInstallationRequest { enabled?: number; runConfig?: unknown; authorizedResources?: unknown; }
