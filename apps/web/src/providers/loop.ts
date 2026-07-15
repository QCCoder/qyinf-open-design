// CXIN Loop domain — data-fetch helpers for the Workspace Backlog Loop.
//
// Mirrors `registry.ts`'s plain-`fetch` style (no SWR): each GET returns
// `[]` on failure, each POST/PUT returns the typed object or `null`, and
// every `await resp.json()` is cast to the specific contract type (never
// `any`). Same-origin `/api/*` resolves to the daemon in both dev (the
// Next rewrite) and packaged (daemon-served) runtimes. Contract types
// live in `@open-design/contracts` (`api/workspace`, `api/backlog`,
// `api/review`, `api/skill-plugin`, `api/repo`, `api/registry`).

import type {
  ApprovalRecord,
  BacklogRequirement,
  BacklogTriggerMode,
  CreateWorkspaceResourceRequest,
  DesignPlan,
  RepoBinding,
  RepoFileEntry,
  RepoKind,
  RepoSourceType,
  ReviewDecision,
  SkillPluginLibraryItem,
  SkillPluginVersion,
  SkillSummary,
  Workspace,
  WorkspaceOverviewResponse,
  WorkspaceResource,
  WorkspaceSkillInstallation,
} from '@open-design/contracts';

// ----- Workspaces ----------------------------------------------------------

export async function fetchWorkspaces(): Promise<Workspace[]> {
  try {
    const resp = await fetch('/api/workspaces', { cache: 'no-store' });
    if (!resp.ok) return [];
    const json = (await resp.json()) as { workspaces?: Workspace[] };
    return json.workspaces ?? [];
  } catch {
    return [];
  }
}

export async function createWorkspace(name: string): Promise<Workspace | null> {
  try {
    const resp = await fetch('/api/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as { workspace?: Workspace };
    return json.workspace ?? null;
  } catch {
    return null;
  }
}

export async function fetchOverview(
  workspaceId: string,
): Promise<WorkspaceOverviewResponse | null> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/overview`,
      { cache: 'no-store' },
    );
    if (!resp.ok) return null;
    return (await resp.json()) as WorkspaceOverviewResponse;
  } catch {
    return null;
  }
}

// ----- Backlog + design plans ---------------------------------------------

export async function fetchBacklog(
  workspaceId: string,
): Promise<BacklogRequirement[]> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/backlog`,
      { cache: 'no-store' },
    );
    if (!resp.ok) return [];
    const json = (await resp.json()) as { requirements?: BacklogRequirement[] };
    return json.requirements ?? [];
  } catch {
    return [];
  }
}

export async function createRequirement(
  workspaceId: string,
  content: string,
  triggerMode: BacklogTriggerMode = 'manual',
): Promise<BacklogRequirement | null> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/backlog`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, triggerMode }),
      },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as { requirement?: BacklogRequirement };
    return json.requirement ?? null;
  } catch {
    return null;
  }
}

export async function analyzeRequirement(
  workspaceId: string,
  requirementId: string,
): Promise<{ requirement: BacklogRequirement; designPlan: DesignPlan } | null> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/backlog/${encodeURIComponent(requirementId)}/analyze`,
      { method: 'POST' },
    );
    if (!resp.ok) return null;
    return (await resp.json()) as {
      requirement: BacklogRequirement;
      designPlan: DesignPlan;
    };
  } catch {
    return null;
  }
}

export async function fetchDesignPlans(
  workspaceId: string,
  requirementId: string,
): Promise<DesignPlan[]> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/backlog/${encodeURIComponent(requirementId)}/design-plans`,
      { cache: 'no-store' },
    );
    if (!resp.ok) return [];
    const json = (await resp.json()) as { designPlans?: DesignPlan[] };
    return json.designPlans ?? [];
  } catch {
    return [];
  }
}

// ----- Review gate ---------------------------------------------------------

export async function reviewDesignPlan(
  workspaceId: string,
  planId: string,
  decision: ReviewDecision,
  opinion?: string,
): Promise<{
  requirement: BacklogRequirement;
  designPlan: DesignPlan;
  approval: ApprovalRecord;
} | null> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/design-plans/${encodeURIComponent(planId)}/review`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, opinion }),
      },
    );
    if (!resp.ok) return null;
    return (await resp.json()) as {
      requirement: BacklogRequirement;
      designPlan: DesignPlan;
      approval: ApprovalRecord;
    };
  } catch {
    return null;
  }
}

export async function fetchApprovals(
  workspaceId: string,
  planId: string,
): Promise<ApprovalRecord[]> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/design-plans/${encodeURIComponent(planId)}/approvals`,
      { cache: 'no-store' },
    );
    if (!resp.ok) return [];
    const json = (await resp.json()) as { approvals?: ApprovalRecord[] };
    return json.approvals ?? [];
  } catch {
    return [];
  }
}

// ----- Skill/plugin library + installations --------------------------------

export async function fetchSkillPlugins(): Promise<SkillPluginLibraryItem[]> {
  try {
    const resp = await fetch('/api/skill-plugins', { cache: 'no-store' });
    if (!resp.ok) return [];
    const json = (await resp.json()) as { items?: SkillPluginLibraryItem[] };
    return json.items ?? [];
  } catch {
    return [];
  }
}

export async function importScanSkill(
  skillId: string,
): Promise<{ item: SkillPluginLibraryItem; version: SkillPluginVersion } | null> {
  try {
    const resp = await fetch('/api/skills/import-scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ skillId }),
    });
    if (!resp.ok) return null;
    return (await resp.json()) as {
      item: SkillPluginLibraryItem;
      version: SkillPluginVersion;
    };
  } catch {
    return null;
  }
}

export async function fetchSkillInstallations(
  workspaceId: string,
): Promise<WorkspaceSkillInstallation[]> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/skill-installations`,
      { cache: 'no-store' },
    );
    if (!resp.ok) return [];
    const json = (await resp.json()) as {
      installations?: WorkspaceSkillInstallation[];
    };
    return json.installations ?? [];
  } catch {
    return [];
  }
}

export async function installSkill(
  workspaceId: string,
  libraryItemId: string,
  installedVersionId: string,
): Promise<WorkspaceSkillInstallation | null> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/skill-installations`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ libraryItemId, installedVersionId }),
      },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      installation?: WorkspaceSkillInstallation;
    };
    return json.installation ?? null;
  } catch {
    return null;
  }
}

// PUT — flip the enabled flag (and optionally runConfig/authorizedResources)
// on an existing installation. The server normalizes `enabled` to 0|1; we
// pass a boolean for an ergonomic call site and serialize to 0|1 here.
export async function updateSkillInstallation(
  workspaceId: string,
  installationId: string,
  enabled: boolean,
): Promise<WorkspaceSkillInstallation | null> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/skill-installations/${encodeURIComponent(installationId)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: enabled ? 1 : 0 }),
      },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      installation?: WorkspaceSkillInstallation;
    };
    return json.installation ?? null;
  } catch {
    return null;
  }
}

// DELETE — uninstall a skill from a workspace. The server responds 204 with
// no body, so the result is a success boolean rather than a typed object.
export async function deleteSkillInstallation(
  workspaceId: string,
  installationId: string,
): Promise<boolean> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/skill-installations/${encodeURIComponent(installationId)}`,
      { method: 'DELETE' },
    );
    return resp.ok;
  } catch {
    return false;
  }
}

// OD's existing scan endpoint (GET /api/skills) — the source of skills that
// `importScanSkill` pulls into the loop library. Same `{ skills }` envelope
// as `registry.ts`'s `fetchSkills`; surfaced separately so the loop UI does
// not reach into the generic skills provider.
export async function fetchScanSkills(): Promise<SkillSummary[]> {
  try {
    const resp = await fetch('/api/skills', { cache: 'no-store' });
    if (!resp.ok) return [];
    const json = (await resp.json()) as { skills?: SkillSummary[] };
    return json.skills ?? [];
  } catch {
    return [];
  }
}

// ----- Repos ---------------------------------------------------------------

export async function fetchRepos(workspaceId: string): Promise<RepoBinding[]> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/repos`,
      { cache: 'no-store' },
    );
    if (!resp.ok) return [];
    const json = (await resp.json()) as { repos?: RepoBinding[] };
    return json.repos ?? [];
  } catch {
    return [];
  }
}

export async function bindRepo(
  workspaceId: string,
  kind: RepoKind,
  sourceType: RepoSourceType,
  sourceRef: string,
): Promise<RepoBinding | null> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/repos`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, sourceType, sourceRef }),
      },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as { repo?: RepoBinding };
    return json.repo ?? null;
  } catch {
    return null;
  }
}

export async function refreshRepo(
  workspaceId: string,
  repoId: string,
): Promise<RepoBinding | null> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/repos/${encodeURIComponent(repoId)}/refresh`,
      { method: 'POST' },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as { repo?: RepoBinding };
    return json.repo ?? null;
  } catch {
    return null;
  }
}

export async function fetchRepoFiles(
  workspaceId: string,
  repoId: string,
  path?: string,
): Promise<RepoFileEntry[]> {
  try {
    const query = path ? `?path=${encodeURIComponent(path)}` : '';
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/repos/${encodeURIComponent(repoId)}/files${query}`,
      { cache: 'no-store' },
    );
    if (!resp.ok) return [];
    const json = (await resp.json()) as { entries?: RepoFileEntry[] };
    return json.entries ?? [];
  } catch {
    return [];
  }
}

// Bind a repo, surfacing the server's `{ error }` message on failure so the
// UI can show constraint violations (e.g. "a knowledge repository is already
// bound to this workspace"). Unlike `bindRepo`, this never swallows the
// reason: a non-OK response (or network throw) yields `{ ok: false, error }`.
export async function bindRepoOrError(
  workspaceId: string,
  kind: RepoKind,
  sourceType: RepoSourceType,
  sourceRef: string,
): Promise<{ ok: true; repo: RepoBinding } | { ok: false; error: string }> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/repos`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, sourceType, sourceRef }),
      },
    );
    if (!resp.ok) {
      let message = `${resp.status}`;
      try {
        const body = (await resp.json()) as { error?: string };
        if (body?.error) message = body.error;
      } catch {
        /* keep status text fallback */
      }
      return { ok: false, error: message };
    }
    const json = (await resp.json()) as { repo?: RepoBinding };
    if (!json.repo) return { ok: false, error: 'malformed response' };
    return { ok: true, repo: json.repo };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

// DELETE — unbind a repo. The server responds 204 with no body; managed git
// clones under the per-workspace managed dir are removed on disk by daemon.
export async function deleteRepo(
  workspaceId: string,
  repoId: string,
): Promise<boolean> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/repos/${encodeURIComponent(repoId)}`,
      { method: 'DELETE' },
    );
    return resp.ok;
  } catch {
    return false;
  }
}

// ----- Unified workspace resources ----------------------------------------

// The unified Workspace Resource view covers repo-backed code/knowledge plus
// light design_brand/other records. The onboarding import flow and the
// Workspace Overview both consume it through these helpers.

export async function fetchWorkspaceResources(
  workspaceId: string,
): Promise<WorkspaceResource[]> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/resources`,
      { cache: 'no-store' },
    );
    if (!resp.ok) return [];
    const json = (await resp.json()) as { resources?: WorkspaceResource[] };
    return json.resources ?? [];
  } catch {
    return [];
  }
}

export async function createWorkspaceResource(
  workspaceId: string,
  input: CreateWorkspaceResourceRequest,
): Promise<WorkspaceResource | null> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/resources`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as { resource?: WorkspaceResource };
    return json.resource ?? null;
  } catch {
    return null;
  }
}

// DELETE — remove a resource. Repo-backed resources use the `repo:<id>` id
// shape the unified view exposes. The server responds 204 with no body.
export async function deleteWorkspaceResource(
  workspaceId: string,
  resourceId: string,
): Promise<boolean> {
  try {
    const resp = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/resources/${encodeURIComponent(resourceId)}`,
      { method: 'DELETE' },
    );
    return resp.ok;
  } catch {
    return false;
  }
}
