# Loop Onboarding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把旧 OD-first welcome/onboarding 主入口替换为 Loop Agent 新用户引导：创建 Workspace、导入项目资源、可选配置 Local CLI/BYOK，并进入 Workspace Overview。

**Architecture:** 新增 Loop 专属 onboarding 组件，不继续扩写旧 `EntryShell.tsx` 内部的 `OnboardingView`。后端新增统一 Workspace Resource 视图：`code/knowledge` 复用 Repository Binding，`design_brand/other` 写轻量资源表；Workspace Overview 用统一资源视图驱动下一步卡片。

**Tech Stack:** React 18 + TypeScript + CSS Modules；Express + SQLite/better-sqlite3；`@open-design/contracts` 纯 TypeScript DTO；Vitest；现有 `providers/loop.ts` plain fetch 风格；现有 `od` CLI HTTP wrapper。

## Global Constraints

- 不使用旧 Open Design 登录页。
- onboarding 中不出现 Cloud / AMR / Open Design 登录。
- 第一版预留未来自己的账号体系，但 UI 不显示登录，也不要求用户登录。
- onboarding 完整创建 Workspace。
- onboarding 支持导入项目资源，但资源可跳过。
- 导入资源时必须选择用途类型：`code | knowledge | design_brand | other`。
- 第一版导入来源支持 Git URL 和本地路径文本输入。
- 本地路径第一版不使用系统文件夹选择器。
- 设计与品牌资料第一版只记录资源类型，不直接接旧 OD 设计系统创建、网站抓取或文件上传流程。
- 运行环境配置保留，但可跳过。
- 运行环境只显示 Local CLI 和 BYOK，不显示 Cloud / AMR。
- onboarding 完成后进入 Workspace Overview。
- Workspace Overview 要配套更新空状态和下一步卡片。
- 继续复用 `onboardingCompleted` 配置字段，但语义改为 “Loop onboarding completed”。
- 不在旧 `EntryShell.tsx` 的旧 onboarding 上继续叠复杂逻辑；新增 Loop onboarding 组件，旧组件暂时保留但不再作为主入口。
- Web 新 UI 使用 `@open-design/components` 已有原语；局部样式用 CSS Modules。
- 新 user-facing capability 需要 API / Web / CLI 双轨；CLI 输出支持 `--json`。
- 不提交或覆盖当前工作区已有的无关改动：`apps/daemon/src/server.ts` 当前已有未提交修改，实施前必须确认来源，提交时只提交本任务文件。

---

## 0. 文件结构与职责

### 新增文件

- `packages/contracts/src/api/workspace-resource.ts`
  - 定义统一 Workspace Resource DTO、创建请求、列表响应。
- `apps/daemon/src/loop/resource-routes.ts`
  - 注册 `/api/workspaces/:workspaceId/resources` 的 list/create/delete。
  - 对 `code/knowledge` 委托现有 repo binding 行为。
  - 对 `design_brand/other` 写轻量资源表。
- `apps/web/src/components/loop/LoopOnboardingView.tsx`
  - 新 Loop onboarding 主组件：Workspace 创建、资源导入、runtime 选择、完成页。
- `apps/web/src/components/loop/LoopOnboardingView.module.css`
  - 新 onboarding 局部样式。
- `apps/web/tests/components/LoopOnboardingView.test.tsx`
  - 组件级测试，覆盖不显示旧登录/AMR/Newsletter/Design System 强引导、可跳过、可导入资源、完成导航。
- `apps/daemon/tests/loop-resource-routes.test.ts`
  - 资源 API / persistence route 测试。

### 修改文件

- `packages/contracts/src/api/workspace.ts`
  - 扩展 `WorkspaceOverviewResponse`，增加 `resources` 与 counts。
- `packages/contracts/src/index.ts`
  - export 新 resource contract。
- `apps/daemon/src/loop/persistence.ts`
  - 增加 `workspace_resources` 表、row 类型、CRUD、统一资源投影、overview 聚合。
- `apps/daemon/src/loop/registry.ts`
  - 注册 resource routes。
- `apps/daemon/src/loop/workspace-routes.ts`
  - Overview 返回统一资源、真实 repo/backlog/install/review 计数。
- `apps/daemon/src/loop/repo-routes.ts`
  - 抽出 repo 创建/删除共享 helper，让 repo routes 与 resource routes 复用同一套 Git/local 绑定逻辑。
- `apps/daemon/src/cli.ts`
  - 新增 `od workspace-resource list/add/remove`，支持 `--json`。
- `apps/web/src/providers/loop.ts`
  - 新增 workspace resource list/create/delete helper。
  - `createWorkspace` 支持 description 参数时前端可传，后端第一版可忽略 description。
- `apps/web/src/components/EntryShell.tsx`
  - `view === 'onboarding'` 分支渲染 `LoopOnboardingView`，旧 `OnboardingView` 保留但不作为主入口。
- `apps/web/src/App.tsx`
  - 给 `WorkspaceView` 传入 runtime 状态；完成 onboarding 后保持复用 `onboardingCompleted`。
- `apps/web/src/components/loop/WorkspaceView.tsx`
  - Overview 改为下一步卡片 + 资源摘要。
- `apps/web/src/components/loop/WorkspaceView.module.css`
  - Overview 卡片样式。
- `apps/web/src/i18n/types.ts`
  - 增加 Loop onboarding 和 Overview 卡片 keys。
- `apps/web/src/i18n/locales/*.ts`
  - 19 locale 都补 key；`zh-CN` 和 `en` 写真实文案，其余用英文兜底。

---

### Task 1: Contracts + daemon Workspace Resource persistence/API

**Files:**
- Create: `packages/contracts/src/api/workspace-resource.ts`
- Modify: `packages/contracts/src/api/workspace.ts`
- Modify: `packages/contracts/src/index.ts`
- Modify: `apps/daemon/src/loop/persistence.ts`
- Create: `apps/daemon/src/loop/resource-routes.ts`
- Modify: `apps/daemon/src/loop/registry.ts`
- Modify: `apps/daemon/src/loop/workspace-routes.ts`
- Test: `apps/daemon/tests/loop-resource-routes.test.ts`

**Interfaces:**
- Produces contract types:
  - `WorkspaceResourcePurpose = 'code' | 'knowledge' | 'design_brand' | 'other'`
  - `WorkspaceResourceSourceType = 'git' | 'local'`
  - `WorkspaceResourceStatus = 'idle' | 'syncing' | 'ok' | 'error'`
  - `WorkspaceResource`
  - `CreateWorkspaceResourceRequest`
  - `ListWorkspaceResourcesResponse`
- Produces API:
  - `GET /api/workspaces/:workspaceId/resources -> { resources }`
  - `POST /api/workspaces/:workspaceId/resources -> { resource }`
  - `DELETE /api/workspaces/:workspaceId/resources/:resourceId -> 204`
- Produces persistence helpers:
  - `insertWorkspaceResource(db, input): WorkspaceResourceRow`
  - `listWorkspaceResources(db, workspaceId): WorkspaceResourceRow[]`
  - `deleteWorkspaceResource(db, workspaceId, id): WorkspaceResourceRow | null`
  - `listUnifiedWorkspaceResources(db, workspaceId): WorkspaceResource[]`
- Consumes existing helpers:
  - `insertRepo`, `listRepos`, `deleteRepo`, `getRepoForWorkspace`, `countReposByKind`, `cloneRepo`, `managedReposDir`, `appendAuditEvent`.

- [ ] **Step 1: Write failing daemon route tests**

Add `apps/daemon/tests/loop-resource-routes.test.ts` with tests shaped like existing loop route tests. Include these cases:

```ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../src/server.js';

describe('loop workspace resources', () => {
  let dataDir: string;
  let server: Awaited<ReturnType<typeof startServer>>;
  let baseUrl: string;

  beforeEach(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'od-loop-resources-'));
    server = await startServer({ port: 0, dataDir });
    baseUrl = `http://127.0.0.1:${server.port}`;
  });

  afterEach(async () => {
    await server.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  async function createWorkspace() {
    const resp = await fetch(`${baseUrl}/api/workspaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Loop WS' }),
    });
    expect(resp.status).toBe(201);
    return ((await resp.json()) as { workspace: { id: string } }).workspace;
  }

  it('creates a design_brand resource without invoking repo binding', async () => {
    const ws = await createWorkspace();
    const resp = await fetch(`${baseUrl}/api/workspaces/${ws.id}/resources`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        purpose: 'design_brand',
        sourceType: 'local',
        sourceRef: '/tmp/brand-not-required-to-exist',
        displayName: 'Brand kit',
      }),
    });
    expect(resp.status).toBe(201);
    const body = await resp.json() as { resource: { purpose: string; sourceType: string; displayName: string } };
    expect(body.resource.purpose).toBe('design_brand');
    expect(body.resource.sourceType).toBe('local');
    expect(body.resource.displayName).toBe('Brand kit');
  });

  it('projects code resources from repository bindings', async () => {
    const ws = await createWorkspace();
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'od-code-repo-'));
    fs.writeFileSync(path.join(repoRoot, 'README.md'), '# repo');

    const create = await fetch(`${baseUrl}/api/workspaces/${ws.id}/resources`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ purpose: 'code', sourceType: 'local', sourceRef: repoRoot }),
    });
    expect(create.status).toBe(201);

    const list = await fetch(`${baseUrl}/api/workspaces/${ws.id}/resources`);
    expect(list.status).toBe(200);
    const body = await list.json() as { resources: Array<{ purpose: string; repositoryId: string | null; status: string }> };
    expect(body.resources).toEqual([
      expect.objectContaining({ purpose: 'code', repositoryId: expect.any(String), status: 'ok' }),
    ]);
  });

  it('rejects missing resource purpose', async () => {
    const ws = await createWorkspace();
    const resp = await fetch(`${baseUrl}/api/workspaces/${ws.id}/resources`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceType: 'local', sourceRef: '/tmp/example' }),
    });
    expect(resp.status).toBe(400);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run:

```bash
pnpm --filter @open-design/daemon test -- tests/loop-resource-routes.test.ts
```

Expected: FAIL because `/api/workspaces/:workspaceId/resources` is not registered and contract types do not exist.

- [ ] **Step 3: Add contract file and exports**

Create `packages/contracts/src/api/workspace-resource.ts`:

```ts
// Workspace Backlog Loop Agent — unified workspace resource DTOs. Pure TypeScript.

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
  repositoryId: string | null;
  localRoot: string | null;
  status: WorkspaceResourceStatus;
  error: string | null;
  createdAt: number;
}

export interface CreateWorkspaceResourceRequest {
  purpose: WorkspaceResourcePurpose;
  sourceType: WorkspaceResourceSourceType;
  sourceRef: string;
  displayName?: string;
}

export interface CreateWorkspaceResourceResponse {
  resource: WorkspaceResource;
}

export interface ListWorkspaceResourcesResponse {
  resources: WorkspaceResource[];
}
```

Modify `packages/contracts/src/index.ts`:

```ts
export * from './api/workspace-resource.js';
```

Modify `packages/contracts/src/api/workspace.ts` so `WorkspaceOverviewResponse` includes:

```ts
import type { WorkspaceResource } from './workspace-resource.js';

export interface WorkspaceOverviewResponse {
  workspace: Workspace;
  backlog: { total: number; byStatus: Record<string, number> };
  pendingReviews: number;
  installations: number;
  repos: number;
  resources: WorkspaceResource[];
  resourceCounts: Record<string, number>;
}
```

- [ ] **Step 4: Add persistence table and helpers**

In `apps/daemon/src/loop/persistence.ts`, extend `migrateLoop`:

```sql
CREATE TABLE IF NOT EXISTS workspace_resources (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  purpose TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_ref TEXT NOT NULL,
  display_name TEXT,
  status TEXT NOT NULL DEFAULT 'ok',
  error TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_workspace_resources_workspace
  ON workspace_resources (workspace_id);
```

Add TypeScript helpers:

```ts
export type WorkspaceResourcePurpose = 'code' | 'knowledge' | 'design_brand' | 'other';
export type WorkspaceResourceSourceType = 'git' | 'local';
export type WorkspaceResourceStatus = 'idle' | 'syncing' | 'ok' | 'error';

export interface WorkspaceResourceRow {
  id: string;
  workspaceId: string;
  purpose: WorkspaceResourcePurpose;
  sourceType: WorkspaceResourceSourceType;
  sourceRef: string;
  displayName: string | null;
  status: WorkspaceResourceStatus;
  error: string | null;
  createdAt: number;
}

const RESOURCE_COLS = `
  id, workspace_id AS workspaceId, purpose, source_type AS sourceType,
  source_ref AS sourceRef, display_name AS displayName, status, error,
  created_at AS createdAt
`;

export function insertWorkspaceResource(db: SqliteDb, input: {
  id: string;
  workspaceId: string;
  purpose: 'design_brand' | 'other';
  sourceType: WorkspaceResourceSourceType;
  sourceRef: string;
  displayName: string | null;
  status?: WorkspaceResourceStatus;
  error?: string | null;
}): WorkspaceResourceRow {
  const createdAt = Date.now();
  db.prepare(`INSERT INTO workspace_resources
    (id, workspace_id, purpose, source_type, source_ref, display_name, status, error, created_at)
    VALUES (@id, @workspace_id, @purpose, @source_type, @source_ref, @display_name, @status, @error, @created_at)`)
    .run({
      id: input.id,
      workspace_id: input.workspaceId,
      purpose: input.purpose,
      source_type: input.sourceType,
      source_ref: input.sourceRef,
      display_name: input.displayName,
      status: input.status ?? 'ok',
      error: input.error ?? null,
      created_at: createdAt,
    });
  return getWorkspaceResource(db, input.workspaceId, input.id)!;
}

export function getWorkspaceResource(db: SqliteDb, workspaceId: string, id: string): WorkspaceResourceRow | null {
  return (db.prepare(`SELECT ${RESOURCE_COLS} FROM workspace_resources WHERE workspace_id = ? AND id = ?`)
    .get(workspaceId, id) as WorkspaceResourceRow | undefined) ?? null;
}

export function listWorkspaceResources(db: SqliteDb, workspaceId: string): WorkspaceResourceRow[] {
  return db.prepare(`SELECT ${RESOURCE_COLS} FROM workspace_resources WHERE workspace_id = ? ORDER BY created_at ASC, id ASC`)
    .all(workspaceId) as WorkspaceResourceRow[];
}

export function deleteWorkspaceResource(db: SqliteDb, workspaceId: string, id: string): WorkspaceResourceRow | null {
  const existing = getWorkspaceResource(db, workspaceId, id);
  if (!existing) return null;
  db.prepare(`DELETE FROM workspace_resources WHERE workspace_id = ? AND id = ?`).run(workspaceId, id);
  return existing;
}
```

Add a projection helper returning contract-shaped resources from repos plus light resources:

```ts
export function listUnifiedWorkspaceResources(db: SqliteDb, workspaceId: string): import('@open-design/contracts').WorkspaceResource[] {
  const repoResources = listRepos(db, workspaceId).map((repo) => ({
    id: `repo:${repo.id}`,
    workspaceId: repo.workspaceId,
    purpose: repo.kind,
    sourceType: repo.sourceType,
    sourceRef: repo.sourceRef,
    displayName: null,
    repositoryId: repo.id,
    localRoot: repo.localRoot,
    status: repo.syncStatus,
    error: repo.syncError,
    createdAt: repo.createdAt,
  }));
  const lightResources = listWorkspaceResources(db, workspaceId).map((resource) => ({
    id: resource.id,
    workspaceId: resource.workspaceId,
    purpose: resource.purpose,
    sourceType: resource.sourceType,
    sourceRef: resource.sourceRef,
    displayName: resource.displayName,
    repositoryId: null,
    localRoot: null,
    status: resource.status,
    error: resource.error,
    createdAt: resource.createdAt,
  }));
  return [...repoResources, ...lightResources].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}
```

- [ ] **Step 5: Add resource routes and overview aggregation**

Create `apps/daemon/src/loop/resource-routes.ts`. Implement parsing helpers:

```ts
function parsePurpose(value: unknown): 'code' | 'knowledge' | 'design_brand' | 'other' | null {
  return value === 'code' || value === 'knowledge' || value === 'design_brand' || value === 'other'
    ? value
    : null;
}

function parseSourceType(value: unknown): 'git' | 'local' | null {
  return value === 'git' || value === 'local' ? value : null;
}
```

Route behavior:

- `GET`: `res.json({ resources: listUnifiedWorkspaceResources(db, workspaceId) })`.
- `POST purpose=code|knowledge`: share the same validation and clone/local semantics as `repo-routes.ts`; if extracting shared helper is too large, implement in this route with the same checks and audit event `workspace_resource_added` plus `repo_bound`.
- `POST purpose=design_brand|other`: insert light resource, do not stat local path, do not clone git URL, append audit `workspace_resource_added`.
- `DELETE repo:<repoId>`: delete repo via existing repo helper semantics only if managed git clone is safe; 调用共享 repo 删除 helper，确保 managed git clone 仍只删除 daemon 管理目录下的内容。
- `DELETE <resourceId>`: delete light resource, append audit `workspace_resource_removed`.

Register in `apps/daemon/src/loop/registry.ts`:

```ts
import { registerResourceRoutes } from './resource-routes.js';
// ...
registerResourceRoutes(app, { db: deps.db, dataDir: deps.dataDir });
```

Modify `workspace-routes.ts` overview to include real resources:

```ts
const resources = listUnifiedWorkspaceResources(deps.db, ws.id);
const resourceCounts = resources.reduce<Record<string, number>>((acc, resource) => {
  acc[resource.purpose] = (acc[resource.purpose] ?? 0) + 1;
  return acc;
}, {});
res.json({
  workspace: ws,
  backlog: summarizeBacklog(deps.db, ws.id),
  pendingReviews: countPendingReviews(deps.db, ws.id),
  installations: countInstallations(deps.db, ws.id),
  repos: countRepos(deps.db, ws.id),
  resources,
  resourceCounts,
});
```

If count helpers do not exist, add focused persistence helpers:

```ts
export function countRepos(db: SqliteDb, workspaceId: string): number { /* SELECT COUNT */ }
export function countInstallations(db: SqliteDb, workspaceId: string): number { /* SELECT COUNT */ }
export function summarizeBacklog(db: SqliteDb, workspaceId: string): { total: number; byStatus: Record<string, number> } { /* GROUP BY status */ }
export function countPendingReviews(db: SqliteDb, workspaceId: string): number { /* design_ready plans */ }
```

- [ ] **Step 6: Run daemon tests and typecheck**

Run:

```bash
pnpm --filter @open-design/daemon test -- tests/loop-resource-routes.test.ts
pnpm --filter @open-design/daemon typecheck
pnpm --filter @open-design/contracts typecheck
```

Expected: all pass. If `@open-design/contracts` has no package-level typecheck script, run root `pnpm typecheck` in final verification instead.

- [ ] **Step 7: Commit Task 1**

```bash
git add packages/contracts/src/api/workspace-resource.ts packages/contracts/src/api/workspace.ts packages/contracts/src/index.ts apps/daemon/src/loop/persistence.ts apps/daemon/src/loop/resource-routes.ts apps/daemon/src/loop/registry.ts apps/daemon/src/loop/workspace-routes.ts apps/daemon/tests/loop-resource-routes.test.ts
git commit -m "feat(loop): add workspace resources"
```

---

### Task 2: Web provider helpers + i18n keys

**Files:**
- Modify: `apps/web/src/providers/loop.ts`
- Modify: `apps/web/src/i18n/types.ts`
- Modify: `apps/web/src/i18n/locales/en.ts`
- Modify: `apps/web/src/i18n/locales/zh-CN.ts`
- Modify: all other locale files under `apps/web/src/i18n/locales/*.ts`
- Test: `apps/web/tests/components/LoopOnboardingView.test.tsx` begins using helpers in Task 3.

**Interfaces:**
- Consumes Task 1 contracts: `WorkspaceResource`, `WorkspaceResourcePurpose`, `WorkspaceResourceSourceType`.
- Produces provider helpers:
  - `fetchWorkspaceResources(workspaceId: string): Promise<WorkspaceResource[]>`
  - `createWorkspaceResource(workspaceId: string, input: CreateWorkspaceResourceRequest): Promise<WorkspaceResource | null>`
  - `deleteWorkspaceResource(workspaceId: string, resourceId: string): Promise<boolean>`

- [ ] **Step 1: Add provider helper types and functions**

Modify imports in `apps/web/src/providers/loop.ts`:

```ts
import type {
  CreateWorkspaceResourceRequest,
  WorkspaceResource,
  // existing imports...
} from '@open-design/contracts';
```

Add functions near workspace/repo helpers:

```ts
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
```

- [ ] **Step 2: Add i18n type keys**

In `apps/web/src/i18n/types.ts`, add keys under existing `loop.*` section:

```ts
'loop.onboarding.title': string;
'loop.onboarding.subtitle': string;
'loop.onboarding.workspace.title': string;
'loop.onboarding.workspace.body': string;
'loop.onboarding.workspace.name': string;
'loop.onboarding.workspace.description': string;
'loop.onboarding.resources.title': string;
'loop.onboarding.resources.body': string;
'loop.onboarding.resources.add': string;
'loop.onboarding.resources.skip': string;
'loop.onboarding.resources.purpose': string;
'loop.onboarding.resources.purpose.code': string;
'loop.onboarding.resources.purpose.knowledge': string;
'loop.onboarding.resources.purpose.design_brand': string;
'loop.onboarding.resources.purpose.other': string;
'loop.onboarding.resources.sourceType': string;
'loop.onboarding.resources.sourceType.git': string;
'loop.onboarding.resources.sourceType.local': string;
'loop.onboarding.resources.sourceRef': string;
'loop.onboarding.resources.displayName': string;
'loop.onboarding.runtime.title': string;
'loop.onboarding.runtime.body': string;
'loop.onboarding.runtime.local': string;
'loop.onboarding.runtime.byok': string;
'loop.onboarding.runtime.later': string;
'loop.onboarding.done.title': string;
'loop.onboarding.done.body': string;
'loop.onboarding.done.enter': string;
'loop.onboarding.next': string;
'loop.onboarding.previous': string;
'loop.onboarding.finish': string;
'loop.onboarding.error.workspace': string;
'loop.onboarding.error.resource': string;
'loop.overview.next.import.title': string;
'loop.overview.next.import.body': string;
'loop.overview.next.runtime.title': string;
'loop.overview.next.runtime.body': string;
'loop.overview.next.backlog.title': string;
'loop.overview.next.backlog.body': string;
'loop.overview.next.native.title': string;
'loop.overview.next.native.body': string;
'loop.overview.resources.title': string;
'loop.overview.resources.empty': string;
```

- [ ] **Step 3: Add locale values**

In `zh-CN.ts`, use Chinese copy:

```ts
"loop.onboarding.title": "创建你的 Workspace",
"loop.onboarding.subtitle": "把代码、知识库、设计资料和需求放进同一个工作区，让 Loop Agent 后续可以分析、审查和执行。",
"loop.onboarding.workspace.title": "第一步：创建 Workspace",
"loop.onboarding.workspace.body": "Workspace 是唯一顶层容器，可以承载代码、知识库、设计资料、需求、执行记录和产物。",
"loop.onboarding.workspace.name": "Workspace 名称",
"loop.onboarding.workspace.description": "描述（可选）",
"loop.onboarding.resources.title": "导入项目资源",
"loop.onboarding.resources.body": "可选导入代码、知识库、设计与品牌资料或其他项目资源，也可以稍后再导入。",
"loop.onboarding.resources.add": "添加资源",
"loop.onboarding.resources.skip": "稍后导入",
"loop.onboarding.resources.purpose": "用途类型",
"loop.onboarding.resources.purpose.code": "代码",
"loop.onboarding.resources.purpose.knowledge": "知识库 / 文档",
"loop.onboarding.resources.purpose.design_brand": "设计与品牌资料",
"loop.onboarding.resources.purpose.other": "其他",
"loop.onboarding.resources.sourceType": "来源类型",
"loop.onboarding.resources.sourceType.git": "Git URL",
"loop.onboarding.resources.sourceType.local": "本地路径",
"loop.onboarding.resources.sourceRef": "来源地址",
"loop.onboarding.resources.displayName": "显示名（可选）",
"loop.onboarding.runtime.title": "配置运行环境",
"loop.onboarding.runtime.body": "选择 Local CLI 或 BYOK。你也可以稍后在 Workspace 中配置。",
"loop.onboarding.runtime.local": "Local CLI",
"loop.onboarding.runtime.byok": "BYOK",
"loop.onboarding.runtime.later": "稍后配置",
"loop.onboarding.done.title": "Workspace 已准备好",
"loop.onboarding.done.body": "现在进入 Workspace Overview，继续导入资源、配置运行环境或创建第一条需求。",
"loop.onboarding.done.enter": "进入 Workspace",
"loop.onboarding.next": "继续",
"loop.onboarding.previous": "返回",
"loop.onboarding.finish": "完成",
"loop.onboarding.error.workspace": "Workspace 创建失败，请重试。",
"loop.onboarding.error.resource": "资源添加失败，请检查输入后重试，或先跳过。",
"loop.overview.next.import.title": "导入项目",
"loop.overview.next.import.body": "添加代码、知识库、设计资料或其他资源。",
"loop.overview.next.runtime.title": "配置运行环境",
"loop.overview.next.runtime.body": "配置 Local CLI 或 BYOK，启用自动分析和执行。",
"loop.overview.next.backlog.title": "创建需求",
"loop.overview.next.backlog.body": "基于代码资源创建 Backlog Requirement。",
"loop.overview.next.native.title": "使用 OD 原生能力",
"loop.overview.next.native.body": "基于设计、品牌或其他资料生成产物或设计系统。",
"loop.overview.resources.title": "已导入资源",
"loop.overview.resources.empty": "还没有导入资源。",
```

In `en.ts`, add equivalent English copy. For the other 17 locales, use the English strings as fallback to satisfy typed `Dict`.

- [ ] **Step 4: Run web typecheck**

Run:

```bash
pnpm --filter @open-design/web typecheck
```

Expected: PASS. If it fails for missing i18n keys, add the same keys to every locale listed in root `AGENTS.md`.

- [ ] **Step 5: Commit Task 2**

```bash
git add apps/web/src/providers/loop.ts apps/web/src/i18n/types.ts apps/web/src/i18n/locales/*.ts
git commit -m "feat(loop): add onboarding resource helpers"
```

---

### Task 3: New LoopOnboardingView component

**Files:**
- Create: `apps/web/src/components/loop/LoopOnboardingView.tsx`
- Create: `apps/web/src/components/loop/LoopOnboardingView.module.css`
- Test: `apps/web/tests/components/LoopOnboardingView.test.tsx`

**Interfaces:**
- Consumes provider helpers from Task 2.
- Consumes runtime props compatible with existing `EntryShell` onboarding branch:
  - `config`, `agents`, `agentsLoading`, `daemonLive`, runtime change callbacks, provider model cache callbacks, `onConfigPersist`, `onRefreshAgents`.
- Produces component props:

```ts
export interface LoopOnboardingViewProps {
  config: AppConfig;
  agents: AgentInfo[];
  agentsLoading?: boolean;
  daemonLive: boolean;
  providerModelsCache?: ProviderModelsCache;
  onProviderModelsCacheChange?: Dispatch<SetStateAction<ProviderModelsCache>>;
  onModeChange: (mode: ExecMode) => void;
  onAgentChange: (id: string) => void;
  onAgentModelChange: (id: string, choice: { model?: string; reasoning?: string }) => void;
  onApiProtocolChange: (protocol: ApiProtocol) => void;
  onApiModelChange: (model: string) => void;
  onConfigPersist: (cfg: AppConfig) => Promise<void> | void;
  onRefreshAgents: () => Promise<AgentInfo[]> | AgentInfo[];
  onComplete: (workspaceId: string) => void;
}
```

- [ ] **Step 1: Write component tests first**

Create `apps/web/tests/components/LoopOnboardingView.test.tsx`:

```tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LoopOnboardingView } from '../../src/components/loop/LoopOnboardingView';
import type { AppConfig } from '../../src/types';

const baseConfig: AppConfig = {
  mode: 'daemon',
  agentId: null,
  apiKey: '',
  baseUrl: '',
  model: '',
  onboardingCompleted: false,
};

describe('LoopOnboardingView', () => {
  it('does not render old OD login, AMR, newsletter, or design-system CTAs', () => {
    render(
      <LoopOnboardingView
        config={baseConfig}
        agents={[]}
        daemonLive
        onModeChange={vi.fn()}
        onAgentChange={vi.fn()}
        onAgentModelChange={vi.fn()}
        onApiProtocolChange={vi.fn()}
        onApiModelChange={vi.fn()}
        onConfigPersist={vi.fn()}
        onRefreshAgents={vi.fn(async () => [])}
        onComplete={vi.fn()}
      />,
    );
    expect(screen.queryByText(/Open Design 云端|Open Design Cloud|AMR/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/newsletter|获取最新动态/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/创建设计系统|Design system/i)).not.toBeInTheDocument();
  });

  it('creates workspace, skips optional setup, and completes', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/workspaces') && init?.method === 'POST') {
        return new Response(JSON.stringify({ workspace: { id: 'ws_1', name: 'Demo', storagePath: 'workspaces', createdAt: 1 } }), { status: 201 });
      }
      return new Response(JSON.stringify({ resources: [] }), { status: 200 });
    });

    render(/* same props as above with onComplete */);
    await user.type(screen.getByLabelText(/Workspace 名称|Workspace name/i), 'Demo');
    await user.click(screen.getByRole('button', { name: /继续|Continue/i }));
    await user.click(screen.getByRole('button', { name: /稍后导入|Skip import/i }));
    await user.click(screen.getByRole('button', { name: /稍后配置|Configure later/i }));
    await user.click(screen.getByRole('button', { name: /进入 Workspace|Enter Workspace/i }));

    await waitFor(() => expect(onComplete).toHaveBeenCalledWith('ws_1'));
  });
});
```

Use actual import paths and fill the repeated render helper in the test file to keep the test concise.

- [ ] **Step 2: Run tests to verify they fail**

Run:

```bash
pnpm --filter @open-design/web test -- tests/components/LoopOnboardingView.test.tsx
```

Expected: FAIL because `LoopOnboardingView` does not exist.

- [ ] **Step 3: Implement component with focused internal state**

Create `LoopOnboardingView.tsx` with these state types:

```ts
type Step = 'workspace' | 'resources' | 'runtime' | 'done';

type DraftResource = {
  purpose: WorkspaceResourcePurpose | '';
  sourceType: WorkspaceResourceSourceType;
  sourceRef: string;
  displayName: string;
};
```

Minimum behavior:

- Step `workspace` creates workspace through `createWorkspace(name)`.
- Step `resources` lets user add resources through `createWorkspaceResource(workspaceId, input)` or skip.
- Step `runtime` renders three choices: Local CLI, BYOK, later.
- Local CLI section shows available `agents.filter(a => a.available && a.id !== 'amr')`, never shows AMR.
- BYOK section provides API key/base URL/model inputs and saves through `onConfigPersist` only after user clicks a save/test button.
- Step `done` calls `onComplete(workspaceId)`.

Component skeleton:

```tsx
export function LoopOnboardingView(props: LoopOnboardingViewProps) {
  const t = useT();
  const [step, setStep] = useState<Step>('workspace');
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [workspaceName, setWorkspaceName] = useState('');
  const [resource, setResource] = useState<DraftResource>({ purpose: '', sourceType: 'local', sourceRef: '', displayName: '' });
  const [resources, setResources] = useState<WorkspaceResource[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function createWorkspaceStep() { /* createWorkspace + setWorkspaceId + setStep('resources') */ }
  async function addResource() { /* validate purpose/sourceRef + createWorkspaceResource */ }
  function skipResources() { setStep('runtime'); }
  function skipRuntime() { setStep('done'); }
  function finish() { if (workspaceId) props.onComplete(workspaceId); }

  return <section className={styles.root}>...</section>;
}
```

- [ ] **Step 4: Implement CSS Module**

Create `LoopOnboardingView.module.css` with scoped classes:

```css
.root { min-height: 100%; display: grid; place-items: center; padding: 48px; background: var(--od-bg, #f7f7f5); }
.card { width: min(920px, 100%); border: 1px solid var(--od-border, #dedbd2); border-radius: 28px; background: var(--od-surface, #fff); padding: 32px; box-shadow: 0 24px 80px rgba(20, 18, 14, 0.12); }
.header { display: grid; gap: 8px; margin-bottom: 28px; }
.title { margin: 0; font-size: clamp(32px, 5vw, 56px); line-height: 0.95; }
.body { display: grid; gap: 18px; }
.actions { display: flex; justify-content: flex-end; gap: 12px; margin-top: 28px; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; }
.choice { border: 1px solid var(--od-border, #dedbd2); border-radius: 18px; padding: 16px; background: transparent; text-align: left; }
.choiceActive { border-color: #111; box-shadow: 0 0 0 2px rgba(17, 17, 17, 0.08); }
.error { color: #b42318; }
.summary { display: grid; gap: 10px; }
```

Use existing design tokens if present in nearby loop CSS; keep selectors local.

- [ ] **Step 5: Run component tests and typecheck**

Run:

```bash
pnpm --filter @open-design/web test -- tests/components/LoopOnboardingView.test.tsx
pnpm --filter @open-design/web typecheck
```

Expected: PASS.

- [ ] **Step 6: Commit Task 3**

```bash
git add apps/web/src/components/loop/LoopOnboardingView.tsx apps/web/src/components/loop/LoopOnboardingView.module.css apps/web/tests/components/LoopOnboardingView.test.tsx
git commit -m "feat(loop): add loop onboarding view"
```

---

### Task 4: Switch onboarding route to LoopOnboardingView

**Files:**
- Modify: `apps/web/src/components/EntryShell.tsx`
- Modify: `apps/web/src/App.tsx` if completion needs route/config wiring there.
- Test: update or add focused test in `apps/web/tests/components/App.onboarding-agent-autoselect.test.tsx` or new `App.loop-onboarding-route.test.tsx`.

**Interfaces:**
- Consumes `LoopOnboardingViewProps` from Task 3.
- Produces route behavior: first-run `/onboarding` renders Loop onboarding, not old OD onboarding.

- [ ] **Step 1: Write failing route-level test**

Add `apps/web/tests/components/App.loop-onboarding-route.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from '../../src/App';

describe('App Loop onboarding route', () => {
  it('renders Loop onboarding instead of old Open Design login onboarding', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    window.history.pushState({}, '', '/onboarding');
    render(<App />);
    expect(await screen.findByText(/创建你的 Workspace|Create your Workspace/i)).toBeInTheDocument();
    expect(screen.queryByText(/登录 Open Design|Sign in to Open Design/i)).not.toBeInTheDocument();
  });
});
```

Adapt App test setup to match existing `App.*.test.tsx` helpers if App requires mock daemon/config fixtures.

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
pnpm --filter @open-design/web test -- tests/components/App.loop-onboarding-route.test.tsx
```

Expected: FAIL because `/onboarding` still renders old `OnboardingView`.

- [ ] **Step 3: Wire `LoopOnboardingView` in `EntryShell.tsx`**

At the top of `EntryShell.tsx` import:

```ts
import { LoopOnboardingView } from './loop/LoopOnboardingView';
```

Replace only the `if (view === 'onboarding')` branch content:

```tsx
if (view === 'onboarding') {
  return (
    <div className="entry-shell entry-shell--no-header entry-shell--onboarding">
      <main className="entry-onboarding-modal" aria-label={t('loop.onboarding.title')}>
        <LoopOnboardingView
          config={config}
          agents={agents}
          agentsLoading={agentsLoading}
          providerModelsCache={activeProviderModelsCache}
          onProviderModelsCacheChange={activeSetProviderModelsCache}
          daemonLive={daemonLive}
          onModeChange={onModeChange}
          onAgentChange={onAgentChange}
          onAgentModelChange={onAgentModelChange}
          onApiProtocolChange={onApiProtocolChange}
          onApiModelChange={onApiModelChange}
          onConfigPersist={onConfigPersist}
          onRefreshAgents={onRefreshAgents}
          onComplete={(workspaceId) => {
            onCompleteOnboarding();
            navigate({ kind: 'workspace', workspaceId, view: 'overview' });
          }}
        />
      </main>
    </div>
  );
}
```

Do not delete the old `OnboardingView` in this task.

- [ ] **Step 4: Run route tests and existing onboarding smoke tests**

Run:

```bash
pnpm --filter @open-design/web test -- tests/components/App.loop-onboarding-route.test.tsx tests/components/App.onboarding-agent-autoselect.test.tsx
pnpm --filter @open-design/web typecheck
```

Expected: PASS or update old AMR-specific onboarding tests to assert old AMR onboarding is no longer the main route when that is the intentional product change. Keep AMR settings tests intact.

- [ ] **Step 5: Commit Task 4**

```bash
git add apps/web/src/components/EntryShell.tsx apps/web/tests/components/App.loop-onboarding-route.test.tsx apps/web/tests/components/App.onboarding-agent-autoselect.test.tsx
git commit -m "feat(loop): route onboarding to workspace setup"
```

---

### Task 5: Workspace Overview next-step cards and resource summary

**Files:**
- Modify: `apps/web/src/components/loop/WorkspaceView.tsx`
- Modify: `apps/web/src/components/loop/WorkspaceView.module.css`
- Modify: `apps/web/src/App.tsx`
- Test: `apps/web/tests/components/WorkspaceView.loop-overview.test.tsx`

**Interfaces:**
- Consumes `WorkspaceOverviewResponse.resources` and `resourceCounts` from Task 1.
- Consumes prop `runtimeConfigured: boolean` from App.
- Produces Overview card rendering rules from spec.

- [ ] **Step 1: Write failing WorkspaceView overview tests**

Create `apps/web/tests/components/WorkspaceView.loop-overview.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WorkspaceView } from '../../src/components/loop/WorkspaceView';

vi.mock('../../src/providers/loop', () => ({
  fetchOverview: vi.fn(async () => ({
    workspace: { id: 'ws_1', name: 'Demo', storagePath: 'workspaces', createdAt: 1 },
    backlog: { total: 0, byStatus: {} },
    pendingReviews: 0,
    installations: 0,
    repos: 0,
    resources: [],
    resourceCounts: {},
  })),
}));

describe('WorkspaceView overview next steps', () => {
  it('highlights import and runtime setup for an empty workspace', async () => {
    render(<WorkspaceView workspaceId="ws_1" view="overview" runtimeConfigured={false} />);
    expect(await screen.findByText(/导入项目|Import project/i)).toBeInTheDocument();
    expect(screen.getByText(/配置运行环境|Configure runtime/i)).toBeInTheDocument();
    expect(screen.getByText(/还没有导入资源|No resources/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
pnpm --filter @open-design/web test -- tests/components/WorkspaceView.loop-overview.test.tsx
```

Expected: FAIL because WorkspaceView has no `runtimeConfigured` prop and no cards.

- [ ] **Step 3: Pass runtime state from App**

In `apps/web/src/App.tsx`, compute:

```ts
const runtimeConfigured = config.mode === 'api'
  ? Boolean(config.apiKey.trim() && config.baseUrl.trim() && config.model.trim())
  : Boolean(config.agentId);
```

Then render:

```tsx
<WorkspaceView workspaceId={route.workspaceId} view={route.view} runtimeConfigured={runtimeConfigured} />
```

- [ ] **Step 4: Render cards and resource summary**

Modify WorkspaceView props:

```ts
interface Props {
  workspaceId: string;
  view: WorkspaceViewKind;
  runtimeConfigured?: boolean;
}
```

In overview branch, replace stats-only rendering with:

```tsx
<div className={styles.overviewStack}>
  <div className={styles.overview}>...</div>
  <section className={styles.nextSteps} aria-label={t('loop.workspace.tab.overview')}>
    <NextStepCard title={t('loop.overview.next.import.title')} body={t('loop.overview.next.import.body')} active={(overview.resources?.length ?? 0) === 0} onClick={() => switchTab('repos')} />
    <NextStepCard title={t('loop.overview.next.runtime.title')} body={t('loop.overview.next.runtime.body')} active={!runtimeConfigured} onClick={() => undefined} />
    <NextStepCard title={t('loop.overview.next.backlog.title')} body={t('loop.overview.next.backlog.body')} active={(overview.resourceCounts?.code ?? 0) > 0} onClick={() => switchTab('backlog')} />
    <NextStepCard title={t('loop.overview.next.native.title')} body={t('loop.overview.next.native.body')} active={(overview.resourceCounts?.design_brand ?? 0) > 0 || (overview.resourceCounts?.other ?? 0) > 0} onClick={() => navigate({ kind: 'home', view: 'design-systems' })} />
  </section>
  <section className={styles.resourcesPanel}>
    <h2>{t('loop.overview.resources.title')}</h2>
    {overview.resources.length === 0 ? <p>{t('loop.overview.resources.empty')}</p> : <ul>...</ul>}
  </section>
</div>
```

Add helper component in same file:

```tsx
function NextStepCard({ title, body, active, onClick }: { title: string; body: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`${styles.nextStepCard} ${active ? styles.nextStepCardActive : ''}`} onClick={onClick}>
      <strong>{title}</strong>
      <span>{body}</span>
    </button>
  );
}
```

- [ ] **Step 5: Add CSS**

Add classes to `WorkspaceView.module.css`:

```css
.overviewStack { display: grid; gap: 20px; }
.nextSteps { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; }
.nextStepCard { border: 1px solid var(--od-border, #dedbd2); border-radius: 18px; padding: 16px; background: var(--od-surface, #fff); text-align: left; display: grid; gap: 8px; }
.nextStepCardActive { border-color: #111; box-shadow: 0 0 0 2px rgba(17, 17, 17, 0.08); }
.resourcesPanel { border: 1px solid var(--od-border, #dedbd2); border-radius: 20px; padding: 18px; background: var(--od-surface, #fff); }
.resourceList { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.resourceRow { display: flex; justify-content: space-between; gap: 12px; }
```

- [ ] **Step 6: Run tests and typecheck**

Run:

```bash
pnpm --filter @open-design/web test -- tests/components/WorkspaceView.loop-overview.test.tsx
pnpm --filter @open-design/web typecheck
```

Expected: PASS.

- [ ] **Step 7: Commit Task 5**

```bash
git add apps/web/src/App.tsx apps/web/src/components/loop/WorkspaceView.tsx apps/web/src/components/loop/WorkspaceView.module.css apps/web/tests/components/WorkspaceView.loop-overview.test.tsx
git commit -m "feat(loop): guide workspace overview next steps"
```

---

### Task 6: CLI parity for workspace resources

**Files:**
- Modify: `apps/daemon/src/cli.ts`
- Test: `apps/daemon/tests/cli-workspace-resource.test.ts` if CLI test harness exists; otherwise add route-backed tests in Task 1 and document manual CLI smoke here.

**Interfaces:**
- Consumes API from Task 1.
- Produces commands:
  - `od workspace-resource list --workspace <id> --json`
  - `od workspace-resource add --workspace <id> --purpose <code|knowledge|design_brand|other> --source-type <git|local> --source-ref <ref> [--display-name <name>] --json`
  - `od workspace-resource remove --workspace <id> --resource <id> --json`

- [ ] **Step 1: Add subcommand dispatch**

In `SUBCOMMAND_MAP`, add:

```ts
'workspace-resource': (rest: string[]) => runWorkspaceResourceCli(rest),
```

Add usage text in CLI help:

```text
od workspace-resource list --workspace <id> [--json]
od workspace-resource add --workspace <id> --purpose <code|knowledge|design_brand|other> --source-type <git|local> --source-ref <ref> [--display-name <name>] [--json]
od workspace-resource remove --workspace <id> --resource <id> [--json]
```

- [ ] **Step 2: Implement parser and HTTP calls**

Follow existing `runRepoCli` plain fetch style. Required behavior:

```ts
async function runWorkspaceResourceCli(rest: string[]): Promise<void> {
  const [cmd, ...args] = rest;
  const flags = parseSimpleFlags(args, {
    string: new Set(['workspace', 'purpose', 'source-type', 'source-ref', 'display-name', 'resource', 'daemon-url']),
    boolean: new Set(['json', 'help', 'h']),
  });
  const daemonUrl = resolveDaemonUrl(flags['daemon-url']);
  if (cmd === 'list') { /* GET /resources */ }
  if (cmd === 'add') { /* POST /resources */ }
  if (cmd === 'remove') { /* DELETE /resources/:id */ }
  console.error('Usage: od workspace-resource <list|add|remove> ...');
  process.exit(2);
}
```

Validate required flags before HTTP call. For `--json`, print raw JSON envelope. For text output, print concise rows:

```text
<id>  <purpose>  <sourceType>  <status>  <sourceRef>
```

- [ ] **Step 3: Manual CLI smoke with running daemon**

After implementation, run a local daemon through tools-dev in a separate terminal if needed, then:

```bash
od workspace-resource list --workspace <workspace-id> --json
od workspace-resource add --workspace <workspace-id> --purpose other --source-type local --source-ref /tmp/example --display-name Example --json
```

Expected: list returns `resources`, add returns `resource` with `purpose: "other"`.

- [ ] **Step 4: Run daemon typecheck**

Run:

```bash
pnpm --filter @open-design/daemon typecheck
```

Expected: PASS.

- [ ] **Step 5: Commit Task 6**

```bash
git add apps/daemon/src/cli.ts
git commit -m "feat(loop): add workspace resource cli"
```

---

### Task 7: Final verification and documentation update

**Files:**
- Modify: `knowledge/progress/current-status.md`
- Modify: `knowledge/progress/execution-plan.md`
- Modify: `knowledge/log.md`

**Interfaces:**
- Consumes all prior tasks.
- Produces updated knowledge status that Loop onboarding is designed/implemented.

- [ ] **Step 1: Run focused verification**

Run:

```bash
pnpm --filter @open-design/daemon test -- tests/loop-resource-routes.test.ts
pnpm --filter @open-design/web test -- tests/components/LoopOnboardingView.test.tsx tests/components/WorkspaceView.loop-overview.test.tsx tests/components/App.loop-onboarding-route.test.tsx
pnpm --filter @open-design/daemon typecheck
pnpm --filter @open-design/web typecheck
```

Expected: all pass.

- [ ] **Step 2: Run repo-level required checks**

Run:

```bash
pnpm guard
pnpm typecheck
```

Expected: both exit 0. If `pnpm typecheck` exposes unrelated pre-existing failures, record exact failing package/test and still ensure all focused checks above pass.

- [ ] **Step 3: Update knowledge progress**

Append to `knowledge/log.md`:

```md
## 2026-07-15 Loop onboarding 计划/实现

- 新 Loop onboarding 主入口落地：创建 Workspace → 导入项目资源 → 可选配置 Local CLI/BYOK → 进入 Workspace Overview。
- 旧 Open Design 登录、Cloud/AMR、Newsletter、Design System 强引导不再作为 onboarding 主路径。
- Workspace Resource 统一视图支持 code/knowledge/design_brand/other，Overview 根据资源和 runtime 状态显示下一步卡片。
```

Update `knowledge/progress/current-status.md` next-step paragraph to mention Loop onboarding if implementation is complete.

- [ ] **Step 4: Final git status review**

Run:

```bash
git status --short
```

Expected: only files from this implementation are modified. Do not include pre-existing unrelated `apps/daemon/src/server.ts` changes unless this task intentionally touched and reviewed them.

- [ ] **Step 5: Commit documentation update**

```bash
git add knowledge/log.md knowledge/progress/current-status.md knowledge/progress/execution-plan.md
git commit -m "docs: record loop onboarding progress"
```

## Self-review checklist

- Spec coverage:
  - No old OD login / Cloud / AMR in onboarding: Task 3 and Task 4 tests.
  - Workspace creation: Task 3.
  - Resource import with required purpose: Task 1, Task 2, Task 3.
  - Git/local sources: Task 1 and Task 3.
  - design_brand/other record-only behavior: Task 1.
  - Local CLI/BYOK optional runtime: Task 3.
  - Complete to Workspace Overview and set `onboardingCompleted`: Task 4.
  - Overview next-step cards: Task 5.
  - API/Web/CLI parity: Task 1, Task 3, Task 6.
- Marker scan: no unresolved markers remain in the plan.
- Type consistency:
  - `WorkspaceResourcePurpose`, `WorkspaceResourceSourceType`, and `WorkspaceResource` names are introduced in Task 1 and reused consistently.
  - Provider function names introduced in Task 2 are consumed by Task 3.
  - `runtimeConfigured` prop introduced in Task 5 is passed from `App.tsx` and read by `WorkspaceView`.
