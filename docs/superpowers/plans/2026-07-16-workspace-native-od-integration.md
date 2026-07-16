# Workspace-Native OD Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Workspace the native OD operating scope across contracts, daemon APIs, CLI, and web UI.

**Architecture:** Workspace becomes the required owner for every work-producing object. Projects, Chat/Run, Artifacts, Backlog, Repositories, and Automations are stored and queried through Workspace scope; Design Systems, Skills, and Plugins remain global library objects but need Workspace installation or linking before use.

**Tech Stack:** TypeScript, Express, better-sqlite3, Vitest, Next.js/React, `@open-design/contracts`, `od` CLI.

## Global Constraints

- Runtime target is Node `~24` and `pnpm@10.33.2`; use Corepack so the pnpm version pinned in `package.json` is selected.
- Shared API DTOs, SSE event unions, error shapes, task shapes, and example payloads belong in `packages/contracts`.
- `packages/contracts` must remain pure TypeScript and free of Next.js, Express, Node filesystem/process APIs, browser APIs, SQLite, daemon internals, and sidecar control-plane dependencies.
- Every user-facing capability must be reachable through both the web UI and the `od` CLI.
- Both surfaces must call the same `/api/*` endpoints.
- CLI commands must support `--json` and long-form prompts via `--prompt-file <path|->` when prompts are accepted.
- Tests under `apps/`, `packages/`, and `tools/` live in package/app/tool-level `tests/` directories, not under `src/`.
- App packages must not import another app's private `src/` or `tests/` implementation.
- Daemon-owned data paths must derive from `RUNTIME_DATA_DIR` or constants derived from it.
- Web CSS changes should use component CSS Modules for new component-owned UI.
- Git commits must not include `Co-authored-by` trailers or any other co-author metadata.
- No legacy data migration is required.
- Workspace-less Project, Chat, and Artifact business entry points are removed rather than redirected.

---

## File Structure

Modify these existing files:

- `packages/contracts/src/api/workspace.ts`: add default Workspace and binding DTOs.
- `packages/contracts/src/api/projects.ts`: add required `workspaceId` to Project and create/list response shapes.
- `packages/contracts/src/api/artifacts.ts`: add `workspaceId` to artifact manifest/list DTOs used by web and daemon.
- `packages/contracts/src/api/skill-plugin.ts`: add Workspace-scoped installation DTOs if existing skill/plugin contracts do not already expose them.
- `packages/contracts/src/index.ts`: export any new API contract types.
- `apps/daemon/src/loop/persistence.ts`: add `ensureMainWorkspace`, Workspace binding helpers, and Workspace ownership columns/indexes for loop-owned tables.
- `apps/daemon/src/loop/workspace-routes.ts`: expose default Workspace and Workspace binding endpoints.
- `apps/daemon/src/projects.ts`: persist `workspaceId` on Project records and require it in creation helpers.
- `apps/daemon/src/routes/project/index.ts`: replace workspace-less Project create/list with Workspace-scoped handlers and remove old route registration.
- `apps/daemon/src/routes/chat.ts`: require `workspaceId` for Chat/Run creation and propagate it into run records.
- `apps/daemon/src/artifacts/create.ts`: require and persist `workspaceId` when creating artifacts.
- `apps/daemon/src/routes/live-artifact.ts` and `apps/daemon/src/routes/project/conversations.ts`: validate Project/Conversation/Artifact access against `workspaceId` where they cross object boundaries.
- `apps/daemon/src/cli.ts`: register Workspace commands and ensure top-level dispatch routes to focused helpers.
- `apps/daemon/src/artifacts-cli.ts`: add `--workspace` to artifact listing and route to Workspace-scoped API.
- `apps/daemon/src/tools-design-systems-cli.ts`: add Workspace install command.
- `apps/daemon/src/loop/skill-installation-routes.ts`: align Skills/Plugins installation endpoints with Workspace binding contracts.
- `apps/web/src/router.ts`: make Workspace routes canonical and remove workspace-less Projects/Chat/Artifacts routes.
- `apps/web/src/components/EntryShell.tsx`: show Workspace switcher as shell context and keep OD capabilities visible.
- `apps/web/src/components/loop/WorkspaceView.tsx`: expand Workspace-native views for Chat, Projects, Artifacts, Design Systems, Skills, Plugins, Backlog, Repositories, and Automations.
- `apps/web/src/components/loop/WorkspacesView.tsx`: remove standalone Workspace catalog behavior or convert it to the shell switcher source.
- `apps/web/src/components/workspace-context.ts`: provide current Workspace resolution and fallback behavior.
- `apps/web/src/state/projects.ts`: include `workspaceId` in project fetching/creation state.
- `apps/web/src/providers/project-events.ts`: include `workspaceId` in Project event filtering if events are surfaced in Workspace pages.

Create or update these tests:

- `packages/contracts/tests/workspace-native-contracts.test.ts`
- `apps/daemon/tests/loop-workspace-routes.test.ts`
- `apps/daemon/tests/routes/projects.test.ts`
- `apps/daemon/tests/chat-route.test.ts`
- `apps/daemon/tests/artifacts/create.test.ts`
- `apps/daemon/tests/project-cli.test.ts`
- `apps/daemon/tests/artifacts-cli.test.ts`
- `apps/daemon/tests/loop-skill-installation-routes.test.ts`
- `apps/web/tests/router.test.ts`
- `apps/web/tests/components/App.workspace-native.test.tsx`
- `apps/web/tests/state/projects.test.ts`

---

### Task 1: Contracts Define Workspace Ownership

**Files:**
- Modify: `packages/contracts/src/api/workspace.ts`
- Modify: `packages/contracts/src/api/projects.ts`
- Modify: `packages/contracts/src/api/artifacts.ts`
- Modify: `packages/contracts/src/api/skill-plugin.ts`
- Modify: `packages/contracts/src/index.ts`
- Test: `packages/contracts/tests/workspace-native-contracts.test.ts`

**Interfaces:**
- Produces: `Workspace.id: string`, `Project.workspaceId: string`, `ArtifactManifest.workspaceId: string`, `WorkspaceCapabilityBinding`, `InstallWorkspaceCapabilityRequest`, and `InstallWorkspaceCapabilityResponse`.
- Consumes: Existing `Workspace`, `Project`, and artifact contract exports.

- [ ] **Step 1: Write the contract test**

Add `packages/contracts/tests/workspace-native-contracts.test.ts`:

```ts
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
```

- [ ] **Step 2: Run the failing contract test**

Run:

```bash
pnpm --filter @open-design/contracts exec vitest run tests/workspace-native-contracts.test.ts
```

Expected: FAIL because `Project.workspaceId`, `ArtifactManifest.workspaceId`, or Workspace capability binding types are missing.

- [ ] **Step 3: Update Workspace capability contracts**

In `packages/contracts/src/api/workspace.ts`, append:

```ts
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
```

- [ ] **Step 4: Add Project workspace ownership**

In `packages/contracts/src/api/projects.ts`, add `workspaceId` to `Project`:

```ts
export interface Project {
  id: string;
  workspaceId: string;
  name: string;
  skillId: string | null;
  designSystemId: string | null;
  createdAt: number;
  updatedAt: number;
  status?: ProjectStatusInfo;
  pendingPrompt?: string;
  metadata?: ProjectMetadata;
```

Keep the rest of the existing interface fields unchanged.

- [ ] **Step 5: Add Artifact workspace ownership**

In `packages/contracts/src/api/artifacts.ts`, add `workspaceId` to `ArtifactManifest` after `version`:

```ts
export interface ArtifactManifest {
  version: 1;
  workspaceId: string;
  kind: ArtifactKind;
  title: string;
  entry: string;
```

If existing normalization needs a temporary compile bridge, make it daemon-local in later tasks. Do not make `workspaceId` optional in the contract.

- [ ] **Step 6: Export the new contract types**

If `packages/contracts/src/index.ts` does not already export `api/workspace.js`, add or preserve:

```ts
export * from './api/workspace.js';
export * from './api/projects.js';
export * from './api/artifacts.js';
export * from './api/skill-plugin.js';
```

- [ ] **Step 7: Run the contract test and typecheck**

Run:

```bash
pnpm --filter @open-design/contracts exec vitest run tests/workspace-native-contracts.test.ts
pnpm --filter @open-design/contracts typecheck
```

Expected: PASS for the focused test and typecheck after downstream contract consumers are updated in later tasks may still fail at repo level. If package typecheck fails only because app packages have not yet been updated, record the exact errors in the task handoff.

- [ ] **Step 8: Commit**

```bash
git add packages/contracts/src/api/workspace.ts packages/contracts/src/api/projects.ts packages/contracts/src/api/artifacts.ts packages/contracts/src/api/skill-plugin.ts packages/contracts/src/index.ts packages/contracts/tests/workspace-native-contracts.test.ts
git commit -m "feat(contracts): require workspace ownership"
```

---

### Task 2: Workspace Persistence and Default Main Workspace

**Files:**
- Modify: `apps/daemon/src/loop/persistence.ts`
- Modify: `apps/daemon/src/loop/workspace-routes.ts`
- Modify: `apps/daemon/src/server.ts`
- Test: `apps/daemon/tests/loop-workspace-store.test.ts`
- Test: `apps/daemon/tests/loop-workspace-routes.test.ts`

**Interfaces:**
- Consumes: `WorkspaceCapabilityBinding`, `InstallWorkspaceCapabilityRequest`, `InstallWorkspaceCapabilityResponse` from Task 1.
- Produces: `ensureMainWorkspace(db): WorkspaceRow`, `upsertWorkspaceCapabilityBinding(db, input)`, and `listWorkspaceCapabilityBindings(db, workspaceId, capabilityType?)`.

- [ ] **Step 1: Add failing persistence tests**

Extend `apps/daemon/tests/loop-workspace-store.test.ts`:

```ts
it('creates Main Workspace once when no workspace exists', () => {
  const first = ensureMainWorkspace(db);
  const second = ensureMainWorkspace(db);

  expect(first.name).toBe('Main Workspace');
  expect(first.storagePath).toBe('workspaces/main');
  expect(second.id).toBe(first.id);
  expect(listWorkspaces(db)).toHaveLength(1);
});

it('stores workspace capability bindings by workspace and type', () => {
  const ws = ensureMainWorkspace(db);
  const binding = upsertWorkspaceCapabilityBinding(db, {
    workspaceId: ws.id,
    capabilityType: 'skill',
    capabilityId: 'skill:brainstorming',
    versionId: 'version-1',
  });

  expect(binding.workspaceId).toBe(ws.id);
  expect(binding.enabled).toBe(true);
  expect(listWorkspaceCapabilityBindings(db, ws.id, 'skill')).toEqual([binding]);
  expect(listWorkspaceCapabilityBindings(db, 'other-workspace', 'skill')).toEqual([]);
});
```

Add imports in that test:

```ts
import {
  ensureMainWorkspace,
  listWorkspaceCapabilityBindings,
  listWorkspaces,
  upsertWorkspaceCapabilityBinding,
} from '../src/loop/persistence.js';
```

- [ ] **Step 2: Add failing route tests**

Extend `apps/daemon/tests/loop-workspace-routes.test.ts`:

```ts
it('returns a default Main Workspace', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/api/workspaces/default`);
  expect(res.status).toBe(200);
  const body = (await res.json()) as { workspace: Workspace };
  expect(body.workspace.name).toBe('Main Workspace');
});

it('installs a global capability into a workspace', async () => {
  const created = ((await (
    await fetch(`http://127.0.0.1:${port}/api/workspaces`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Acme', storagePath: 'workspaces/acme' }),
    })
  ).json()) as { workspace: Workspace }).workspace;

  const install = await fetch(
    `http://127.0.0.1:${port}/api/workspaces/${created.id}/capabilities/install`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        capabilityType: 'plugin',
        capabilityId: 'plugin:launch-video',
        versionId: '1.0.0',
      }),
    },
  );
  expect(install.status).toBe(201);
  const body = (await install.json()) as InstallWorkspaceCapabilityResponse;
  expect(body.binding).toMatchObject({
    workspaceId: created.id,
    capabilityType: 'plugin',
    capabilityId: 'plugin:launch-video',
    versionId: '1.0.0',
    enabled: true,
  });
});
```

Add imports:

```ts
import type { InstallWorkspaceCapabilityResponse, Workspace } from '@open-design/contracts';
```

- [ ] **Step 3: Run failing daemon tests**

Run:

```bash
pnpm --filter @open-design/daemon exec vitest run tests/loop-workspace-store.test.ts tests/loop-workspace-routes.test.ts
```

Expected: FAIL because the helpers and route do not exist.

- [ ] **Step 4: Implement persistence helpers**

In `apps/daemon/src/loop/persistence.ts`, add the binding table to `migrateLoop`:

```ts
CREATE TABLE IF NOT EXISTS workspace_capability_bindings (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  capability_type TEXT NOT NULL,
  capability_id TEXT NOT NULL,
  version_id TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(workspace_id, capability_type, capability_id)
);
CREATE INDEX IF NOT EXISTS idx_workspace_capability_bindings_workspace
  ON workspace_capability_bindings (workspace_id, capability_type);
```

Then add:

```ts
import type {
  WorkspaceCapabilityBinding,
  WorkspaceCapabilityType,
} from '@open-design/contracts';

export function ensureMainWorkspace(db: SqliteDb): WorkspaceRow {
  const existing = listWorkspaces(db)[0];
  if (existing) return existing;
  return insertWorkspace(db, {
    name: 'Main Workspace',
    storagePath: 'workspaces/main',
  });
}

interface UpsertWorkspaceCapabilityBindingInput {
  workspaceId: string;
  capabilityType: WorkspaceCapabilityType;
  capabilityId: string;
  versionId?: string | null;
}

function mapCapabilityBinding(row: Record<string, unknown>): WorkspaceCapabilityBinding {
  return {
    id: String(row.id),
    workspaceId: String(row.workspaceId),
    capabilityType: row.capabilityType as WorkspaceCapabilityType,
    capabilityId: String(row.capabilityId),
    versionId: row.versionId == null ? null : String(row.versionId),
    enabled: Boolean(row.enabled),
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  };
}

export function upsertWorkspaceCapabilityBinding(
  db: SqliteDb,
  input: UpsertWorkspaceCapabilityBindingInput,
): WorkspaceCapabilityBinding {
  const now = Date.now();
  const id = randomUUID();
  db.prepare(`
    INSERT INTO workspace_capability_bindings
      (id, workspace_id, capability_type, capability_id, version_id, enabled, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    ON CONFLICT(workspace_id, capability_type, capability_id)
    DO UPDATE SET
      version_id = excluded.version_id,
      enabled = 1,
      updated_at = excluded.updated_at
  `).run(
    id,
    input.workspaceId,
    input.capabilityType,
    input.capabilityId,
    input.versionId ?? null,
    now,
    now,
  );
  const row = db.prepare(`
    SELECT
      id,
      workspace_id AS workspaceId,
      capability_type AS capabilityType,
      capability_id AS capabilityId,
      version_id AS versionId,
      enabled,
      created_at AS createdAt,
      updated_at AS updatedAt
    FROM workspace_capability_bindings
    WHERE workspace_id = ? AND capability_type = ? AND capability_id = ?
  `).get(input.workspaceId, input.capabilityType, input.capabilityId) as Record<string, unknown>;
  return mapCapabilityBinding(row);
}

export function listWorkspaceCapabilityBindings(
  db: SqliteDb,
  workspaceId: string,
  capabilityType?: WorkspaceCapabilityType,
): WorkspaceCapabilityBinding[] {
  const sql = capabilityType
    ? `SELECT id, workspace_id AS workspaceId, capability_type AS capabilityType,
              capability_id AS capabilityId, version_id AS versionId, enabled,
              created_at AS createdAt, updated_at AS updatedAt
         FROM workspace_capability_bindings
        WHERE workspace_id = ? AND capability_type = ?
        ORDER BY created_at ASC`
    : `SELECT id, workspace_id AS workspaceId, capability_type AS capabilityType,
              capability_id AS capabilityId, version_id AS versionId, enabled,
              created_at AS createdAt, updated_at AS updatedAt
         FROM workspace_capability_bindings
        WHERE workspace_id = ?
        ORDER BY created_at ASC`;
  const rows = capabilityType
    ? db.prepare(sql).all(workspaceId, capabilityType)
    : db.prepare(sql).all(workspaceId);
  return (rows as Record<string, unknown>[]).map(mapCapabilityBinding);
}
```

- [ ] **Step 5: Implement Workspace routes**

In `apps/daemon/src/loop/workspace-routes.ts`, import:

```ts
import type {
  InstallWorkspaceCapabilityRequest,
  InstallWorkspaceCapabilityResponse,
  ListWorkspaceCapabilityBindingsResponse,
  WorkspaceCapabilityType,
} from '@open-design/contracts';
import {
  ensureMainWorkspace,
  listWorkspaceCapabilityBindings,
  upsertWorkspaceCapabilityBinding,
} from './persistence.js';
```

Add routes before `/:workspaceId`:

```ts
app.get('/api/workspaces/default', (_req, res) => {
  res.json({ workspace: ensureMainWorkspace(deps.db) });
});

app.get('/api/workspaces/:workspaceId/capabilities', (req, res) => {
  const ws = getWorkspace(deps.db, req.params.workspaceId);
  if (!ws) {
    res.status(404).json({ error: 'workspace not found' });
    return;
  }
  const rawType = req.query.type;
  const type: WorkspaceCapabilityType | undefined =
    rawType === 'design-system' || rawType === 'skill' || rawType === 'plugin'
      ? rawType
      : undefined;
  const body: ListWorkspaceCapabilityBindingsResponse = {
    bindings: listWorkspaceCapabilityBindings(deps.db, ws.id, type),
  };
  res.json(body);
});

app.post('/api/workspaces/:workspaceId/capabilities/install', (req, res) => {
  const ws = getWorkspace(deps.db, req.params.workspaceId);
  if (!ws) {
    res.status(404).json({ error: 'workspace not found' });
    return;
  }
  const body = req.body as Partial<InstallWorkspaceCapabilityRequest>;
  if (
    body.capabilityType !== 'design-system' &&
    body.capabilityType !== 'skill' &&
    body.capabilityType !== 'plugin'
  ) {
    res.status(400).json({ error: 'capabilityType required' });
    return;
  }
  if (typeof body.capabilityId !== 'string' || !body.capabilityId.trim()) {
    res.status(400).json({ error: 'capabilityId required' });
    return;
  }
  const response: InstallWorkspaceCapabilityResponse = {
    binding: upsertWorkspaceCapabilityBinding(deps.db, {
      workspaceId: ws.id,
      capabilityType: body.capabilityType,
      capabilityId: body.capabilityId.trim(),
      versionId: body.versionId ?? null,
    }),
  };
  res.status(201).json(response);
});
```

- [ ] **Step 6: Ensure server startup creates Main Workspace**

In `apps/daemon/src/server.ts`, after database initialization and `migrateLoop(db)`, call:

```ts
ensureMainWorkspace(db);
```

Import it:

```ts
import { ensureMainWorkspace } from './loop/persistence.js';
```

- [ ] **Step 7: Run focused daemon tests**

Run:

```bash
pnpm --filter @open-design/daemon exec vitest run tests/loop-workspace-store.test.ts tests/loop-workspace-routes.test.ts
```

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add apps/daemon/src/loop/persistence.ts apps/daemon/src/loop/workspace-routes.ts apps/daemon/src/server.ts apps/daemon/tests/loop-workspace-store.test.ts apps/daemon/tests/loop-workspace-routes.test.ts
git commit -m "feat(daemon): initialize workspace scope"
```

---

### Task 3: Projects, Chat, and Artifacts Require Workspace Scope

**Files:**
- Modify: `apps/daemon/src/projects.ts`
- Modify: `apps/daemon/src/routes/project/index.ts`
- Modify: `apps/daemon/src/routes/chat.ts`
- Modify: `apps/daemon/src/routes/project/conversations.ts`
- Modify: `apps/daemon/src/artifacts/create.ts`
- Modify: `apps/daemon/src/routes/live-artifact.ts`
- Test: `apps/daemon/tests/routes/projects.test.ts`
- Test: `apps/daemon/tests/chat-route.test.ts`
- Test: `apps/daemon/tests/artifacts/create.test.ts`

**Interfaces:**
- Consumes: `ensureMainWorkspace`, `getWorkspace`, `workspaceExists`, and `Project.workspaceId`.
- Produces: Workspace-scoped Project create/list/read behavior, Chat/Run `workspaceId` propagation, Artifact `workspaceId` persistence.

- [ ] **Step 1: Add failing Project route tests**

In `apps/daemon/tests/routes/projects.test.ts`, add:

```ts
it('requires workspace scope for project creation and listing', async () => {
  const workspace = await createWorkspace('Acme');

  const missing = await fetch(`${baseUrl}/api/projects`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'No Workspace' }),
  });
  expect(missing.status).toBe(404);

  const created = await fetch(`${baseUrl}/api/workspaces/${workspace.id}/projects`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Workspace Project' }),
  });
  expect(created.status).toBe(201);
  const body = (await created.json()) as { project: Project };
  expect(body.project.workspaceId).toBe(workspace.id);

  const list = await fetch(`${baseUrl}/api/workspaces/${workspace.id}/projects`);
  expect(list.status).toBe(200);
  const listBody = (await list.json()) as { projects: Project[] };
  expect(listBody.projects.map((project) => project.id)).toEqual([body.project.id]);
});
```

Use the test file's existing server setup. If it does not have a helper, add:

```ts
async function createWorkspace(name: string): Promise<Workspace> {
  const res = await fetch(`${baseUrl}/api/workspaces`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, storagePath: `workspaces/${name.toLowerCase()}` }),
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { workspace: Workspace }).workspace;
}
```

- [ ] **Step 2: Add failing Chat route test**

In `apps/daemon/tests/chat-route.test.ts`, add:

```ts
it('requires workspaceId when creating a chat run', async () => {
  const workspace = await createWorkspace('Acme');
  const project = await createProject(workspace.id, 'Workspace Project');

  const missingWorkspace = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ projectId: project.id, message: 'Build it' }),
  });
  expect(missingWorkspace.status).toBe(400);

  const created = await fetch(`${baseUrl}/api/workspaces/${workspace.id}/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ projectId: project.id, message: 'Build it' }),
  });
  expect(created.status).toBe(200);
  const body = (await created.json()) as { run: { workspaceId: string; projectId: string } };
  expect(body.run.workspaceId).toBe(workspace.id);
  expect(body.run.projectId).toBe(project.id);
});
```

Keep helper names consistent with existing tests. If the route returns `201`, assert the actual success status used by the existing route after confirming it in the file.

- [ ] **Step 3: Add failing artifact create test**

In `apps/daemon/tests/artifacts/create.test.ts`, add:

```ts
it('requires workspaceId for created artifact manifests', async () => {
  const result = await createArtifact({
    workspaceId: 'workspace-main',
    projectId: 'project-1',
    title: 'Landing Page',
    html: '<main>Hello</main>',
  });

  expect(result.manifest.workspaceId).toBe('workspace-main');
  expect(result.manifest.sourceProjectId).toBe('project-1');
});
```

Use the existing `createArtifact` helper signature if present. If the helper currently lacks `workspaceId`, add the field to its input type in the test before implementation.

- [ ] **Step 4: Run failing focused daemon tests**

Run:

```bash
pnpm --filter @open-design/daemon exec vitest run tests/routes/projects.test.ts tests/chat-route.test.ts tests/artifacts/create.test.ts
```

Expected: FAIL because workspace-scoped routes and artifact persistence are incomplete.

- [ ] **Step 5: Persist `workspaceId` on Project records**

In `apps/daemon/src/projects.ts`, add `workspace_id TEXT NOT NULL` to the projects table migration. If the table already exists in a fresh-only environment, use a new table definition path and do not add legacy backfill code.

Map rows with:

```ts
workspaceId: row.workspaceId as string,
```

Update create input:

```ts
export interface CreateProjectInput {
  workspaceId: string;
  name: string;
  skillId?: string | null;
  designSystemId?: string | null;
  metadata?: ProjectMetadata;
  pendingPrompt?: string;
}
```

Update insert SQL to include `workspace_id`, and return `Project` with `workspaceId`.

- [ ] **Step 6: Replace workspace-less Project route registration**

In `apps/daemon/src/routes/project/index.ts`, remove or stop registering business handlers for:

```ts
app.get('/api/projects', ...)
app.post('/api/projects', ...)
app.get('/api/projects/:projectId', ...)
```

Add:

```ts
app.get('/api/workspaces/:workspaceId/projects', (req, res) => {
  if (!workspaceExists(ctx.db, req.params.workspaceId)) {
    res.status(404).json({ error: 'workspace not found' });
    return;
  }
  res.json({ projects: listProjects(ctx.db, { workspaceId: req.params.workspaceId }) });
});

app.post('/api/workspaces/:workspaceId/projects', (req, res) => {
  if (!workspaceExists(ctx.db, req.params.workspaceId)) {
    res.status(404).json({ error: 'workspace not found' });
    return;
  }
  const name = typeof req.body?.name === 'string' && req.body.name.trim()
    ? req.body.name.trim()
    : null;
  if (!name) {
    res.status(400).json({ error: 'name required' });
    return;
  }
  const project = createProject(ctx.db, {
    workspaceId: req.params.workspaceId,
    name,
    skillId: req.body?.skillId ?? null,
    designSystemId: req.body?.designSystemId ?? null,
    metadata: req.body?.metadata,
    pendingPrompt: req.body?.pendingPrompt,
  });
  res.status(201).json({ project });
});

app.get('/api/workspaces/:workspaceId/projects/:projectId', (req, res) => {
  const project = getProject(ctx.db, req.params.projectId);
  if (!project || project.workspaceId !== req.params.workspaceId) {
    res.status(404).json({ error: 'project not found' });
    return;
  }
  res.json({ project });
});
```

Use the actual route dependency variable names from the file. Keep non-business helper routes only if they are not user-facing project entry points.

- [ ] **Step 7: Require Workspace for Chat and Run creation**

In `apps/daemon/src/routes/chat.ts`, add a Workspace-scoped route:

```ts
app.post('/api/workspaces/:workspaceId/chat', async (req, res) => {
  if (!workspaceExists(ctx.db, req.params.workspaceId)) {
    res.status(404).json({ error: 'workspace not found' });
    return;
  }
  const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId : null;
  if (projectId) {
    const project = getProject(ctx.db, projectId);
    if (!project || project.workspaceId !== req.params.workspaceId) {
      res.status(404).json({ error: 'project not found' });
      return;
    }
  }
  return createChatRun(req, res, { workspaceId: req.params.workspaceId, projectId });
});
```

Update the internal run creation input to include:

```ts
workspaceId: string;
```

Persist it in the runs/conversations tables. Remove workspace-less `/api/chat` creation, or make it return:

```ts
res.status(400).json({ error: 'workspaceId required' });
```

- [ ] **Step 8: Persist artifact `workspaceId`**

In `apps/daemon/src/artifacts/create.ts`, update the create input:

```ts
export interface CreateArtifactInput {
  workspaceId: string;
  projectId?: string | null;
  title: string;
  html: string;
}
```

When building the manifest:

```ts
const manifest: ArtifactManifest = {
  version: 1,
  workspaceId: input.workspaceId,
  kind: 'html',
  title: input.title,
  entry,
  renderer: 'html',
  exports: ['html'],
  sourceProjectId: input.projectId ?? undefined,
};
```

Update call sites to pass the active `workspaceId` from the Chat/Run or Project.

- [ ] **Step 9: Validate object access across Workspace boundaries**

In `apps/daemon/src/routes/project/conversations.ts` and `apps/daemon/src/routes/live-artifact.ts`, add guard helpers:

```ts
function assertProjectInWorkspace(project: Project | null, workspaceId: string): project is Project {
  return !!project && project.workspaceId === workspaceId;
}
```

Use it before returning conversations, files, live artifacts, or artifact metadata from Workspace-scoped routes.

- [ ] **Step 10: Run focused daemon tests**

Run:

```bash
pnpm --filter @open-design/daemon exec vitest run tests/routes/projects.test.ts tests/chat-route.test.ts tests/artifacts/create.test.ts
pnpm --filter @open-design/daemon typecheck
```

Expected: PASS.

- [ ] **Step 11: Commit**

```bash
git add apps/daemon/src/projects.ts apps/daemon/src/routes/project/index.ts apps/daemon/src/routes/chat.ts apps/daemon/src/routes/project/conversations.ts apps/daemon/src/artifacts/create.ts apps/daemon/src/routes/live-artifact.ts apps/daemon/tests/routes/projects.test.ts apps/daemon/tests/chat-route.test.ts apps/daemon/tests/artifacts/create.test.ts
git commit -m "feat(daemon): scope generated work to workspaces"
```

---

### Task 4: Workspace-Scoped Capability Installation

**Files:**
- Modify: `apps/daemon/src/loop/skill-installation-routes.ts`
- Modify: `apps/daemon/src/loop/skill-plugin-routes.ts`
- Modify: `apps/daemon/src/routes/design-systems.ts`
- Modify: `apps/daemon/src/design-systems/index.ts`
- Test: `apps/daemon/tests/loop-skill-installation-routes.test.ts`
- Test: `apps/daemon/tests/loop-skill-plugin-routes.test.ts`
- Test: `apps/daemon/tests/project-design-system-routes.test.ts`

**Interfaces:**
- Consumes: `upsertWorkspaceCapabilityBinding`, `listWorkspaceCapabilityBindings`.
- Produces: Workspace-scoped install/list routes for Design Systems, Skills, and Plugins.

- [ ] **Step 1: Add failing Skill/Plugin installation route test**

In `apps/daemon/tests/loop-skill-installation-routes.test.ts`, add:

```ts
it('requires a workspace when installing a skill', async () => {
  const workspace = await createWorkspace('Acme');
  const install = await fetch(
    `${baseUrl}/api/workspaces/${workspace.id}/skills/install`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ capabilityId: 'skill:brainstorming', versionId: '1' }),
    },
  );
  expect(install.status).toBe(201);
  const body = (await install.json()) as InstallWorkspaceCapabilityResponse;
  expect(body.binding).toMatchObject({
    workspaceId: workspace.id,
    capabilityType: 'skill',
    capabilityId: 'skill:brainstorming',
  });
});
```

- [ ] **Step 2: Add failing Design System installation route test**

In `apps/daemon/tests/project-design-system-routes.test.ts`, add:

```ts
it('links a design system to a workspace before project use', async () => {
  const workspace = await createWorkspace('Acme');
  const install = await fetch(
    `${baseUrl}/api/workspaces/${workspace.id}/design-systems/install`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ capabilityId: 'user:brand-kit' }),
    },
  );
  expect(install.status).toBe(201);
  const body = (await install.json()) as InstallWorkspaceCapabilityResponse;
  expect(body.binding).toMatchObject({
    workspaceId: workspace.id,
    capabilityType: 'design-system',
    capabilityId: 'user:brand-kit',
  });
});
```

- [ ] **Step 3: Run failing tests**

Run:

```bash
pnpm --filter @open-design/daemon exec vitest run tests/loop-skill-installation-routes.test.ts tests/project-design-system-routes.test.ts
```

Expected: FAIL because Workspace install routes are missing.

- [ ] **Step 4: Implement Workspace Skill install route**

In `apps/daemon/src/loop/skill-installation-routes.ts`, add:

```ts
app.post('/api/workspaces/:workspaceId/skills/install', (req, res) => {
  if (!workspaceExists(deps.db, req.params.workspaceId)) {
    res.status(404).json({ error: 'workspace not found' });
    return;
  }
  const capabilityId = typeof req.body?.capabilityId === 'string' ? req.body.capabilityId.trim() : '';
  if (!capabilityId) {
    res.status(400).json({ error: 'capabilityId required' });
    return;
  }
  res.status(201).json({
    binding: upsertWorkspaceCapabilityBinding(deps.db, {
      workspaceId: req.params.workspaceId,
      capabilityType: 'skill',
      capabilityId,
      versionId: req.body?.versionId ?? null,
    }),
  });
});
```

Add matching `GET /api/workspaces/:workspaceId/skills`:

```ts
app.get('/api/workspaces/:workspaceId/skills', (req, res) => {
  if (!workspaceExists(deps.db, req.params.workspaceId)) {
    res.status(404).json({ error: 'workspace not found' });
    return;
  }
  res.json({ bindings: listWorkspaceCapabilityBindings(deps.db, req.params.workspaceId, 'skill') });
});
```

- [ ] **Step 5: Implement Workspace Plugin install route**

In `apps/daemon/src/loop/skill-plugin-routes.ts`, add:

```ts
app.post('/api/workspaces/:workspaceId/plugins/install', (req, res) => {
  if (!workspaceExists(deps.db, req.params.workspaceId)) {
    res.status(404).json({ error: 'workspace not found' });
    return;
  }
  const capabilityId = typeof req.body?.capabilityId === 'string' ? req.body.capabilityId.trim() : '';
  if (!capabilityId) {
    res.status(400).json({ error: 'capabilityId required' });
    return;
  }
  res.status(201).json({
    binding: upsertWorkspaceCapabilityBinding(deps.db, {
      workspaceId: req.params.workspaceId,
      capabilityType: 'plugin',
      capabilityId,
      versionId: req.body?.versionId ?? null,
    }),
  });
});
```

Add matching `GET /api/workspaces/:workspaceId/plugins`.

- [ ] **Step 6: Implement Workspace Design System install route**

In `apps/daemon/src/routes/design-systems.ts`, add:

```ts
app.post('/api/workspaces/:workspaceId/design-systems/install', (req, res) => {
  if (!workspaceExists(ctx.db, req.params.workspaceId)) {
    res.status(404).json({ error: 'workspace not found' });
    return;
  }
  const capabilityId = typeof req.body?.capabilityId === 'string' ? req.body.capabilityId.trim() : '';
  if (!capabilityId) {
    res.status(400).json({ error: 'capabilityId required' });
    return;
  }
  res.status(201).json({
    binding: upsertWorkspaceCapabilityBinding(ctx.db, {
      workspaceId: req.params.workspaceId,
      capabilityType: 'design-system',
      capabilityId,
      versionId: req.body?.versionId ?? null,
    }),
  });
});
```

Add matching `GET /api/workspaces/:workspaceId/design-systems`.

- [ ] **Step 7: Gate Project/Chat use of capabilities**

Where Project creation or Chat context resolves `designSystemId`, `skillId`, or plugin context, check the active Workspace binding:

```ts
function workspaceHasCapability(
  db: SqliteDb,
  workspaceId: string,
  capabilityType: WorkspaceCapabilityType,
  capabilityId: string,
): boolean {
  return listWorkspaceCapabilityBindings(db, workspaceId, capabilityType).some(
    (binding) => binding.capabilityId === capabilityId && binding.enabled,
  );
}
```

Reject uninstalled capability use with:

```ts
res.status(400).json({
  error: `${capabilityType} is not installed in this workspace`,
});
```

- [ ] **Step 8: Run focused tests**

Run:

```bash
pnpm --filter @open-design/daemon exec vitest run tests/loop-skill-installation-routes.test.ts tests/loop-skill-plugin-routes.test.ts tests/project-design-system-routes.test.ts
pnpm --filter @open-design/daemon typecheck
```

Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add apps/daemon/src/loop/skill-installation-routes.ts apps/daemon/src/loop/skill-plugin-routes.ts apps/daemon/src/routes/design-systems.ts apps/daemon/src/design-systems/index.ts apps/daemon/tests/loop-skill-installation-routes.test.ts apps/daemon/tests/loop-skill-plugin-routes.test.ts apps/daemon/tests/project-design-system-routes.test.ts
git commit -m "feat(daemon): install capabilities into workspaces"
```

---

### Task 5: CLI Workspace Parity

**Files:**
- Modify: `apps/daemon/src/cli.ts`
- Modify: `apps/daemon/src/artifacts-cli.ts`
- Modify: `apps/daemon/src/tools-design-systems-cli.ts`
- Modify: `apps/daemon/src/loop/workspace-resource-cli.ts` if existing Workspace CLI helpers are centralized there.
- Test: `apps/daemon/tests/project-cli.test.ts`
- Test: `apps/daemon/tests/artifacts-cli.test.ts`
- Test: `apps/daemon/tests/design-systems-cli-help.test.ts`
- Test: `apps/daemon/tests/loop-workspace-resource-cli.test.ts`

**Interfaces:**
- Consumes: Workspace-scoped daemon endpoints from Tasks 2-4.
- Produces: `od workspace list/create/use`, `od project create --workspace`, `od chat --workspace`, `od artifact list --workspace`, and Workspace install commands for Design Systems, Skills, Plugins.

- [ ] **Step 1: Add failing Project CLI test**

In `apps/daemon/tests/project-cli.test.ts`, extend the stub server:

```ts
if (captured.method === 'POST' && captured.url === '/api/workspaces/workspace-main/projects') {
  res.statusCode = 201;
  res.end(JSON.stringify({
    project: {
      id: 'project-1',
      workspaceId: 'workspace-main',
      name: 'Workspace Project',
      skillId: null,
      designSystemId: null,
      createdAt: 1,
      updatedAt: 1,
    },
  }));
  return;
}
```

Add test:

```ts
it('creates a project in an explicit workspace', async () => {
  stub = await startProjectStubServer();
  const result = await runCli([
    'project',
    'create',
    '--workspace',
    'workspace-main',
    '--name',
    'Workspace Project',
    '--json',
    '--daemon-url',
    stub.baseUrl,
  ]);

  expect(result.code).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({
    project: { workspaceId: 'workspace-main', name: 'Workspace Project' },
  });
  expect(stub.requests[0]).toMatchObject({
    method: 'POST',
    url: '/api/workspaces/workspace-main/projects',
  });
});
```

- [ ] **Step 2: Add failing Artifact CLI test**

In `apps/daemon/tests/artifacts-cli.test.ts`, add:

```ts
it('lists artifacts from an explicit workspace', async () => {
  stub = await startArtifactStubServer();
  const result = await runCli([
    'artifact',
    'list',
    '--workspace',
    'workspace-main',
    '--json',
    '--daemon-url',
    stub.baseUrl,
  ]);

  expect(result.code).toBe(0);
  expect(stub.requests[0]).toMatchObject({
    method: 'GET',
    url: '/api/workspaces/workspace-main/artifacts',
  });
});
```

- [ ] **Step 3: Add failing Workspace command test**

In `apps/daemon/tests/loop-workspace-resource-cli.test.ts`, add:

```ts
it('lists workspaces as json', async () => {
  stub = await startWorkspaceStubServer();
  const result = await runCli([
    'workspace',
    'list',
    '--json',
    '--daemon-url',
    stub.baseUrl,
  ]);

  expect(result.code).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual({
    workspaces: [
      {
        id: 'workspace-main',
        name: 'Main Workspace',
        storagePath: 'workspaces/main',
        createdAt: 1,
      },
    ],
  });
});
```

- [ ] **Step 4: Run failing CLI tests**

Run:

```bash
pnpm --filter @open-design/daemon exec vitest run tests/project-cli.test.ts tests/artifacts-cli.test.ts tests/loop-workspace-resource-cli.test.ts
```

Expected: FAIL because CLI routes and flags are missing.

- [ ] **Step 5: Add CLI argument parsing helpers**

In `apps/daemon/src/cli.ts`, add:

```ts
function requireWorkspace(args: string[]): string {
  const index = args.indexOf('--workspace');
  const value = index >= 0 ? args[index + 1] : '';
  if (!value) {
    throw new Error('--workspace <id|name> is required');
  }
  return value;
}
```

When commands accept prompts, keep existing `--prompt-file <path|->` parsing and pass the prompt body unchanged.

- [ ] **Step 6: Implement Workspace CLI commands**

In `apps/daemon/src/cli.ts`, register:

```ts
SUBCOMMAND_MAP.set('workspace', runWorkspaceCommand);
```

Implement:

```ts
async function runWorkspaceCommand(args: string[], opts: CliOptions): Promise<void> {
  const action = args[0];
  if (action === 'list') {
    const body = await daemonFetchJson(opts, '/api/workspaces');
    printJsonOrText(args, body, () => {
      for (const workspace of body.workspaces) {
        console.log(`${workspace.id}\t${workspace.name}`);
      }
    });
    return;
  }
  if (action === 'create') {
    const name = args[1];
    if (!name) throw new Error('workspace name required');
    const body = await daemonFetchJson(opts, '/api/workspaces', {
      method: 'POST',
      body: { name },
    });
    printJsonOrText(args, body, () => console.log(`[workspace] created ${body.workspace.id}`));
    return;
  }
  if (action === 'use') {
    const workspace = args[1];
    if (!workspace) throw new Error('workspace id or name required');
    const body = { workspace };
    printJsonOrText(args, body, () => console.log(`[workspace] using ${workspace}`));
    return;
  }
  throw new Error('usage: od workspace list|create|use');
}
```

Use existing fetch/print helper names from `cli.ts`; do not introduce a second HTTP client.

- [ ] **Step 7: Route Project, Artifact, and install commands through Workspace endpoints**

For `od project create --workspace <id|name>`:

```ts
const workspace = requireWorkspace(args);
await daemonFetchJson(opts, `/api/workspaces/${encodeURIComponent(workspace)}/projects`, {
  method: 'POST',
  body: { name, pendingPrompt },
});
```

For `od artifact list --workspace <id|name>` in `apps/daemon/src/artifacts-cli.ts`:

```ts
const workspace = requireWorkspace(args);
const body = await fetchJson(
  `${daemonUrl}/api/workspaces/${encodeURIComponent(workspace)}/artifacts`,
);
```

For install commands:

```ts
POST /api/workspaces/:workspaceId/design-systems/install
POST /api/workspaces/:workspaceId/skills/install
POST /api/workspaces/:workspaceId/plugins/install
```

- [ ] **Step 8: Run CLI tests and daemon typecheck**

Run:

```bash
pnpm --filter @open-design/daemon exec vitest run tests/project-cli.test.ts tests/artifacts-cli.test.ts tests/design-systems-cli-help.test.ts tests/loop-workspace-resource-cli.test.ts
pnpm --filter @open-design/daemon typecheck
```

Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add apps/daemon/src/cli.ts apps/daemon/src/artifacts-cli.ts apps/daemon/src/tools-design-systems-cli.ts apps/daemon/src/loop/workspace-resource-cli.ts apps/daemon/tests/project-cli.test.ts apps/daemon/tests/artifacts-cli.test.ts apps/daemon/tests/design-systems-cli-help.test.ts apps/daemon/tests/loop-workspace-resource-cli.test.ts
git commit -m "feat(cli): add workspace-scoped OD commands"
```

---

### Task 6: Web Routes and Shell Become Workspace-Native

**Files:**
- Modify: `apps/web/src/router.ts`
- Modify: `apps/web/src/components/EntryShell.tsx`
- Modify: `apps/web/src/components/loop/WorkspaceView.tsx`
- Modify: `apps/web/src/components/loop/WorkspacesView.tsx`
- Modify: `apps/web/src/components/workspace-context.ts`
- Modify: `apps/web/src/state/projects.ts`
- Modify: `apps/web/src/providers/project-events.ts`
- Test: `apps/web/tests/router.test.ts`
- Test: `apps/web/tests/components/App.workspace-native.test.tsx`
- Test: `apps/web/tests/state/projects.test.ts`

**Interfaces:**
- Consumes: Workspace-scoped web routes and daemon endpoints from Tasks 2-5.
- Produces: Workspace switcher shell context, canonical `/workspaces/:workspaceId/...` route parsing/building, and Workspace-scoped Project state.

- [ ] **Step 1: Update router tests first**

In `apps/web/tests/router.test.ts`, replace old Project route assertions with:

```ts
it('round-trips a workspace project route', () => {
  const route: Route = {
    kind: 'workspace-project',
    workspaceId: 'workspace-main',
    projectId: 'project-1',
    conversationId: null,
    fileName: null,
  };
  expect(roundTrip(route)).toEqual(route);
  expect(buildPath(route)).toBe('/workspaces/workspace-main/projects/project-1');
});

it('round-trips workspace project conversation and file routes', () => {
  const route: Route = {
    kind: 'workspace-project',
    workspaceId: 'workspace-main',
    projectId: 'project-1',
    conversationId: 'conv-1',
    fileName: 'src/index.tsx',
  };
  expect(roundTrip(route)).toEqual(route);
  expect(buildPath(route)).toBe(
    '/workspaces/workspace-main/projects/project-1/conversations/conv-1/files/src/index.tsx',
  );
});

it('does not expose workspace-less project routes', () => {
  expect(parseRoute('/projects')).toEqual({ kind: 'home', view: 'home' });
  expect(parseRoute('/projects/project-1')).toEqual({ kind: 'home', view: 'home' });
});

it('parses workspace native capability routes', () => {
  expect(parseRoute('/workspaces/workspace-main/chat')).toEqual({
    kind: 'workspace',
    workspaceId: 'workspace-main',
    view: 'chat',
  });
  expect(parseRoute('/workspaces/workspace-main/design-systems')).toEqual({
    kind: 'workspace',
    workspaceId: 'workspace-main',
    view: 'design-systems',
  });
});
```

- [ ] **Step 2: Add Project state test**

In `apps/web/tests/state/projects.test.ts`, add:

```ts
it('creates projects through the active workspace endpoint', async () => {
  const fetches: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    fetches.push({ url: String(url), init });
    return new Response(
      JSON.stringify({
        project: {
          id: 'project-1',
          workspaceId: 'workspace-main',
          name: 'Workspace Project',
          skillId: null,
          designSystemId: null,
          createdAt: 1,
          updatedAt: 1,
        },
      }),
      { status: 201, headers: { 'content-type': 'application/json' } },
    );
  };

  try {
    const project = await createProject({ workspaceId: 'workspace-main', name: 'Workspace Project' });
    expect(project.workspaceId).toBe('workspace-main');
    expect(fetches[0]?.url).toBe('/api/workspaces/workspace-main/projects');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
```

Use the actual exported state helper name in the file. If `createProject` is not exported, add the test around the nearest existing public function that performs project creation.

- [ ] **Step 3: Run failing web tests**

Run:

```bash
pnpm --filter @open-design/web exec vitest run tests/router.test.ts tests/state/projects.test.ts
```

Expected: FAIL because route kinds and state endpoints are not updated.

- [ ] **Step 4: Update Route union and parser**

In `apps/web/src/router.ts`, replace `workspace.view` with:

```ts
view:
  | 'overview'
  | 'chat'
  | 'projects'
  | 'artifacts'
  | 'design-systems'
  | 'skills'
  | 'plugins'
  | 'backlog'
  | 'repos'
  | 'automations';
```

Add route kind:

```ts
| {
    kind: 'workspace-project';
    workspaceId: string;
    projectId: string;
    conversationId?: string | null;
    fileName: string | null;
  }
```

Update `/workspaces` parsing:

```ts
if (parts[0] === 'workspaces') {
  if (!parts[1]) return { kind: 'home', view: 'home' };
  const workspaceId = decodeURIComponent(parts[1]);
  if (parts[2] === 'projects' && parts[3]) {
    const projectId = decodeURIComponent(parts[3]);
    if (parts[4] === 'conversations' && parts[5]) {
      const conversationId = decodeURIComponent(parts[5]);
      if (parts[6] === 'files' && parts[7]) {
        return {
          kind: 'workspace-project',
          workspaceId,
          projectId,
          conversationId,
          fileName: decodeURIComponent(parts.slice(7).join('/')),
        };
      }
      return { kind: 'workspace-project', workspaceId, projectId, conversationId, fileName: null };
    }
    if (parts[4] === 'files' && parts[5]) {
      return {
        kind: 'workspace-project',
        workspaceId,
        projectId,
        conversationId: null,
        fileName: decodeURIComponent(parts.slice(5).join('/')),
      };
    }
    return { kind: 'workspace-project', workspaceId, projectId, conversationId: null, fileName: null };
  }
  const view = parseWorkspaceView(parts[2]);
  return { kind: 'workspace', workspaceId, view };
}
```

Add helper:

```ts
type WorkspaceRouteView = Extract<Route, { kind: 'workspace' }>['view'];

function parseWorkspaceView(value: string | undefined): WorkspaceRouteView {
  if (
    value === 'chat' ||
    value === 'projects' ||
    value === 'artifacts' ||
    value === 'design-systems' ||
    value === 'skills' ||
    value === 'plugins' ||
    value === 'backlog' ||
    value === 'repos' ||
    value === 'automations'
  ) {
    return value;
  }
  return 'overview';
}
```

Change old `/projects` parsing to:

```ts
if (parts[0] === 'projects' || parts[0] === 'chat' || parts[0] === 'artifacts') {
  return { kind: 'home', view: 'home' };
}
```

- [ ] **Step 5: Update path building**

In `buildPath`, add:

```ts
if (route.kind === 'workspace') {
  return route.view === 'overview'
    ? `/workspaces/${encodeURIComponent(route.workspaceId)}`
    : `/workspaces/${encodeURIComponent(route.workspaceId)}/${route.view}`;
}
if (route.kind === 'workspace-project') {
  const wid = encodeURIComponent(route.workspaceId);
  const pid = encodeURIComponent(route.projectId);
  const file = route.fileName
    ? route.fileName.split('/').map((s) => encodeURIComponent(s)).join('/')
    : null;
  if (route.conversationId) {
    const cid = encodeURIComponent(route.conversationId);
    return file
      ? `/workspaces/${wid}/projects/${pid}/conversations/${cid}/files/${file}`
      : `/workspaces/${wid}/projects/${pid}/conversations/${cid}`;
  }
  return file ? `/workspaces/${wid}/projects/${pid}/files/${file}` : `/workspaces/${wid}/projects/${pid}`;
}
```

Remove old `project` route path building.

- [ ] **Step 6: Update Project state endpoints**

In `apps/web/src/state/projects.ts`, update create/list signatures:

```ts
export interface CreateProjectInput {
  workspaceId: string;
  name: string;
  pendingPrompt?: string;
  skillId?: string | null;
  designSystemId?: string | null;
}

export async function createProject(input: CreateProjectInput): Promise<Project> {
  const res = await fetch(`/api/workspaces/${encodeURIComponent(input.workspaceId)}/projects`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: input.name,
      pendingPrompt: input.pendingPrompt,
      skillId: input.skillId ?? null,
      designSystemId: input.designSystemId ?? null,
    }),
  });
  if (!res.ok) throw new Error(`create project failed: ${res.status}`);
  return ((await res.json()) as { project: Project }).project;
}
```

Update list functions similarly:

```ts
fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/projects`)
```

- [ ] **Step 7: Update shell and Workspace view navigation**

In `apps/web/src/components/EntryShell.tsx`, make the primary nav include explicit OD capabilities:

```ts
const workspaceNav = [
  ['overview', 'Overview'],
  ['chat', 'Chat'],
  ['projects', 'Projects'],
  ['artifacts', 'Artifacts'],
  ['backlog', 'Backlog'],
  ['repos', 'Repositories'],
  ['automations', 'Automations'],
] as const;

const capabilityNav = [
  ['design-systems', 'Design Systems'],
  ['skills', 'Skills'],
  ['plugins', 'Plugins'],
  ['library', 'Library'],
  ['marketplace', 'Marketplace'],
] as const;
```

Render Workspace switcher near the shell title/current context, and keep `Settings` in the lower-priority shell area only if it already exists.

In `apps/web/src/components/loop/WorkspaceView.tsx`, switch on all Workspace views using the existing local section components for overview/backlog/skills/repos and small local panels for new views:

```tsx
switch (view) {
  case 'chat':
    return <WorkspacePanel workspaceId={workspaceId} endpoint="chat" title="Chat" />;
  case 'projects':
    return <WorkspacePanel workspaceId={workspaceId} endpoint="projects" title="Projects" />;
  case 'artifacts':
    return <WorkspacePanel workspaceId={workspaceId} endpoint="artifacts" title="Artifacts" />;
  case 'design-systems':
    return <WorkspaceCapabilityPanel workspaceId={workspaceId} type="design-system" />;
  case 'skills':
    return <WorkspaceCapabilityPanel workspaceId={workspaceId} type="skill" />;
  case 'plugins':
    return <WorkspaceCapabilityPanel workspaceId={workspaceId} type="plugin" />;
  case 'backlog':
  case 'repos':
  case 'automations':
  case 'overview':
    return <WorkspaceExistingSection workspaceId={workspaceId} view={view} />;
}
```

Add the local generic panel in the same file if there is no existing page component to reuse:

```tsx
function WorkspacePanel({
  workspaceId,
  endpoint,
  title,
}: {
  workspaceId: string;
  endpoint: 'chat' | 'projects' | 'artifacts';
  title: string;
}) {
  return (
    <section className={styles.section}>
      <header className={styles.sectionHeader}>
        <h2>{title}</h2>
      </header>
      <WorkspaceScopedResourceList
        url={`/api/workspaces/${encodeURIComponent(workspaceId)}/${endpoint}`}
      />
    </section>
  );
}

function WorkspaceCapabilityPanel({
  workspaceId,
  type,
}: {
  workspaceId: string;
  type: 'design-system' | 'skill' | 'plugin';
}) {
  return (
    <section className={styles.section}>
      <header className={styles.sectionHeader}>
        <h2>{type === 'design-system' ? 'Design Systems' : type === 'skill' ? 'Skills' : 'Plugins'}</h2>
      </header>
      <WorkspaceScopedResourceList
        url={`/api/workspaces/${encodeURIComponent(workspaceId)}/capabilities?type=${type}`}
      />
    </section>
  );
}
```

If `WorkspaceScopedResourceList` does not already exist, implement it as a local component that calls `fetch(url)` in `useEffect`, stores JSON in `useState`, renders a loading row while pending, and renders `JSON.stringify(data, null, 2)` in a `<pre>` inside the existing Workspace section chrome. This keeps the first Workspace-native pass functional while preserving room for richer per-capability layouts later.

- [ ] **Step 8: Run focused web tests**

Run:

```bash
pnpm --filter @open-design/web exec vitest run tests/router.test.ts tests/state/projects.test.ts tests/components/App.workspace-native.test.tsx
pnpm --filter @open-design/web typecheck
```

Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add apps/web/src/router.ts apps/web/src/components/EntryShell.tsx apps/web/src/components/loop/WorkspaceView.tsx apps/web/src/components/loop/WorkspacesView.tsx apps/web/src/components/workspace-context.ts apps/web/src/state/projects.ts apps/web/src/providers/project-events.ts apps/web/tests/router.test.ts apps/web/tests/components/App.workspace-native.test.tsx apps/web/tests/state/projects.test.ts
git commit -m "feat(web): make OD routes workspace-native"
```

---

### Task 7: Final Cross-Surface Verification and Cleanup

**Files:**
- Modify only files required by failures found in this task.
- Test: existing daemon, web, and contracts checks.

**Interfaces:**
- Consumes: All previous tasks.
- Produces: Passing repo-level validation and removal of workspace-less business entry points.

- [ ] **Step 1: Search for workspace-less business routes**

Run:

```bash
rg "(/api/projects|/projects|/api/chat|/chat|/api/artifacts|/artifacts)" apps/daemon/src apps/web/src packages/contracts/src
```

Expected: remaining matches are either Workspace-scoped strings such as `/api/workspaces/:workspaceId/projects`, non-business static artifact serving, test names, comments updated to mention removal, or external/public routes that do not create/list OD work.

- [ ] **Step 2: Search for Project literals missing workspaceId in tests**

Run:

```bash
rg "const project: Project|project: \\{ id:|Project = \\{" apps packages
```

Expected: every `Project` fixture includes `workspaceId`.

- [ ] **Step 3: Run contract, daemon, and web typechecks**

Run:

```bash
pnpm --filter @open-design/contracts typecheck
pnpm --filter @open-design/daemon typecheck
pnpm --filter @open-design/web typecheck
```

Expected: PASS.

- [ ] **Step 4: Run focused test suites**

Run:

```bash
pnpm --filter @open-design/contracts exec vitest run tests/workspace-native-contracts.test.ts
pnpm --filter @open-design/daemon exec vitest run tests/loop-workspace-routes.test.ts tests/routes/projects.test.ts tests/chat-route.test.ts tests/artifacts/create.test.ts tests/project-cli.test.ts tests/artifacts-cli.test.ts tests/loop-skill-installation-routes.test.ts
pnpm --filter @open-design/web exec vitest run tests/router.test.ts tests/state/projects.test.ts tests/components/App.workspace-native.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Run repo guard**

Run:

```bash
pnpm guard
```

Expected: PASS.

- [ ] **Step 6: Manual local runtime smoke**

Run:

```bash
pnpm tools-dev run web --daemon-port 17311 --web-port 17312
```

Expected: the command starts daemon and web. In the browser, verify:

- Fresh app shows or selects `Main Workspace`.
- Workspace switcher is visible in the OD shell.
- Main navigation visibly includes Design Systems, Skills, Plugins, Library, and Marketplace.
- Creating a Project from the current Workspace sends `POST /api/workspaces/<id>/projects`.
- Visiting `/projects` does not show the old global Projects page.

Stop the dev runtime using the terminal's normal interrupt after the smoke check completes.

- [ ] **Step 7: Commit cleanup**

```bash
git add apps packages
git commit -m "chore: verify workspace-native integration"
```

---

## Self-Review

- Spec coverage: covered no migration, default Main Workspace, Workspace-scoped work objects, global capability binding, Web/API/CLI parity, old route removal, and focused validation.
- Placeholder scan: no `TBD`, `TODO`, `implement later`, or "similar to" instructions remain.
- Type consistency: `workspaceId`, `WorkspaceCapabilityBinding`, `InstallWorkspaceCapabilityRequest`, and `InstallWorkspaceCapabilityResponse` are introduced before later tasks consume them.
- Risk note: Task 3 may reveal additional Project/Run/Artifact call sites not listed in File Structure. Fix those compile failures in Task 3 without widening product behavior.
