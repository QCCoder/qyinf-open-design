# AI 自动开发可点击原型实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 OD Web 中增加一个独立、可点击、全模拟数据的 AI 自动开发 SaaS 原型，验证 Workspace、统一任务管理、Task Studio、资源、Knowledge、Skills 和自动触发的核心交互。

**Architecture:** 原型通过独立静态路由 `/prototype/auto-development` 提供，不接入 OD 现有 Project API，也不修改生产导航。页面使用 React `useReducer` 管理确定性的内存状态，所有示例任务、聊天、Artifact、Git 资源、Knowledge 目录、Skills 与 Automation Rule 都来自本地 Fixture；共享 UI 使用 `@open-design/components`，产品布局使用原型目录内的 CSS Module。

**Tech Stack:** Next.js 16 App Router、React 18、TypeScript 5.9、CSS Modules、`@open-design/components`、Vitest 4、Testing Library。

> **执行门禁：** 本计划当前仅为草案。必须先完成并确认 `specs/current/autonomous-development-saas/knowledge/` 中的 Knowledge 基线，再根据最新 Knowledge 校准本计划。`progress/tasks.md` 的 Gate K 未通过前，不得执行下方任何代码任务。

## Global Constraints

- 只制作可点击原型；不得调用真实 AI、Git、Knowledge 索引、企业微信、邮件或 Daemon API。
- 路由固定为 `/prototype/auto-development`，不得加入 OD 主导航；页面 Metadata 必须设置 `robots: { index: false, follow: false }`。
- 原型文案固定使用简体中文并封装在原型目录内；这是非生产设计验证页，不扩展 18 份全局 i18n Dict。
- UI 必须复用 `Button`、`Input`、`Select`、`Textarea`、`Dialog` 等 `@open-design/components` 原语。
- 所有产品样式写入同目录 CSS Module；`apps/web/src/index.css` 不得增加选择器或声明。
- 使用 OD 现有 Token：`--bg-*`、`--text-*`、`--border*`、`--radius-*`、`--ease-out`、`--dur-enter` 和 `--dur-exit`。
- 原型必须覆盖：创建需求/Bug、统一任务筛选、进入 Task Studio、打开原型 Artifact、确认原型、查看代码/Knowledge、查看 Skill 绑定、开关自动触发规则。
- Prototype State 必须是纯前端内存状态；刷新页面恢复 Fixture 初始值。
- 不新增后端 Contract、数据库、CLI 命令或根级生命周期脚本；该原型不构成可发布能力，因此 CLI 双入口不适用。
- 每个实现任务遵循 TDD：先写红色测试，再写最小实现，再运行聚焦测试并提交。

## 文件结构

| 文件 | 职责 |
|---|---|
| `apps/web/app/prototype/auto-development/page.tsx` | 暴露静态原型路由与 noindex Metadata。 |
| `apps/web/src/prototypes/auto-development/model.ts` | 定义 Prototype State、Task、Message、Artifact、Resource、Skill 和 Action 类型。 |
| `apps/web/src/prototypes/auto-development/fixtures.ts` | 提供固定 Workspace、任务、Knowledge 树、Skills 和自动化规则。 |
| `apps/web/src/prototypes/auto-development/state.ts` | 纯 Reducer、初始状态工厂和筛选 Selector。 |
| `apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.tsx` | 组合 Prototype Shell、导航、Reducer 与当前 View。 |
| `apps/web/src/prototypes/auto-development/TaskManagementView.tsx` | 统一需求/Bug 列表、筛选与新建任务入口。 |
| `apps/web/src/prototypes/auto-development/NewTaskDialog.tsx` | 新建需求/Bug 的模拟表单。 |
| `apps/web/src/prototypes/auto-development/TaskStudioView.tsx` | 主聊天时间线、Stage、Resource Binding 和 Artifact Rail。 |
| `apps/web/src/prototypes/auto-development/ArtifactPreviewDialog.tsx` | 打开原型、Spec、报告等模拟 Artifact。 |
| `apps/web/src/prototypes/auto-development/WorkspaceResourcesView.tsx` | 代码仓库与 Knowledge 标准目录。 |
| `apps/web/src/prototypes/auto-development/WorkspaceSkillsView.tsx` | Skill Catalog、版本与 Workflow 绑定。 |
| `apps/web/src/prototypes/auto-development/WorkspaceAutomationsView.tsx` | 自动触发规则、Policy Gate 与开关。 |
| `apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.module.css` | 原型全部布局、状态、响应式与动效样式。 |
| `apps/web/tests/prototypes/auto-development/state.test.ts` | Reducer、Selector、创建任务和确认原型测试。 |
| `apps/web/tests/prototypes/auto-development/task-management.test.tsx` | 任务列表、筛选与新建任务交互测试。 |
| `apps/web/tests/prototypes/auto-development/task-studio.test.tsx` | Artifact 打开和 Interaction 确认测试。 |
| `apps/web/tests/prototypes/auto-development/workspace-views.test.tsx` | Resource、Knowledge、Skill 和 Automation 导航测试。 |
| `apps/web/tests/prototypes/auto-development/route.test.ts` | 路由 Metadata 与页面入口测试。 |

---

### Task 1: Prototype Domain Model 与纯状态机

**Files:**
- Create: `apps/web/src/prototypes/auto-development/model.ts`
- Create: `apps/web/src/prototypes/auto-development/fixtures.ts`
- Create: `apps/web/src/prototypes/auto-development/state.ts`
- Test: `apps/web/tests/prototypes/auto-development/state.test.ts`

**Interfaces:**
- Consumes: 无。
- Produces: `PrototypeState`、`PrototypeAction`、`createInitialPrototypeState()`、`prototypeReducer()`、`selectVisibleTasks()`、`selectActiveTask()`，供后续所有 View 使用。

- [ ] **Step 1: 编写 Reducer 与 Selector 的红色测试**

```ts
// apps/web/tests/prototypes/auto-development/state.test.ts
import { describe, expect, it } from 'vitest';

import {
  createInitialPrototypeState,
  prototypeReducer,
  selectActiveTask,
  selectVisibleTasks,
} from '../../../src/prototypes/auto-development/state';

describe('auto-development prototype state', () => {
  it('filters requirement and bug tasks through one task list', () => {
    const initial = createInitialPrototypeState();
    const requirementState = prototypeReducer(initial, {
      type: 'set-task-filter',
      filter: 'requirement',
    });
    const bugState = prototypeReducer(initial, {
      type: 'set-task-filter',
      filter: 'bug',
    });

    expect(selectVisibleTasks(requirementState).every((task) => task.type === 'requirement')).toBe(true);
    expect(selectVisibleTasks(bugState).every((task) => task.type === 'bug')).toBe(true);
  });

  it('creates a task, records the original prompt, and simulates automatic triage', () => {
    const next = prototypeReducer(createInitialPrototypeState(), {
      type: 'create-task',
      taskType: 'bug',
      title: '支付回调重复消费',
      prompt: '生产环境偶发收到两次相同回调，请先复现。',
    });
    const task = selectActiveTask(next);

    expect(task).toMatchObject({
      type: 'bug',
      title: '支付回调重复消费',
      status: 'running',
      stage: 'triage',
    });
    expect(task?.messages.map((message) => message.body)).toEqual([
      '生产环境偶发收到两次相同回调，请先复现。',
      '自动化规则已命中。Triage Skill 正在选择 Workflow、代码仓库和 Knowledge。',
    ]);
  });

  it('approves a prototype and advances the canonical chat to specification', () => {
    const opened = prototypeReducer(createInitialPrototypeState(), {
      type: 'open-task',
      taskId: 'REQ-1042',
    });
    const approved = prototypeReducer(opened, { type: 'approve-prototype' });
    const task = selectActiveTask(approved);

    expect(task?.stage).toBe('specification');
    expect(task?.status).toBe('running');
    expect(task?.messages.at(-2)?.body).toBe('确认进入开发。');
    expect(task?.messages.at(-1)?.body).toContain('Spec v1');
    expect(task?.artifacts.some((artifact) => artifact.kind === 'spec')).toBe(true);
  });

  it('toggles the workspace automation rule without mutating fixture state', () => {
    const initial = createInitialPrototypeState();
    const next = prototypeReducer(initial, { type: 'toggle-automation' });

    expect(initial.automation.enabled).toBe(true);
    expect(next.automation.enabled).toBe(false);
  });
});
```

- [ ] **Step 2: 运行测试并确认因模块不存在而失败**

Run:

```bash
pnpm --filter @open-design/web exec vitest run -c vitest.config.ts tests/prototypes/auto-development/state.test.ts
```

Expected: FAIL，错误包含 `Cannot find module '../../../src/prototypes/auto-development/state'`。

- [ ] **Step 3: 定义完整 Prototype 类型**

```ts
// apps/web/src/prototypes/auto-development/model.ts
export type PrototypeSection = 'tasks' | 'resources' | 'skills' | 'automations';
export type PrototypeTaskType = 'requirement' | 'bug';
export type PrototypeTaskFilter = 'all' | PrototypeTaskType | 'waiting';
export type PrototypeTaskStatus =
  | 'pending'
  | 'running'
  | 'waiting_for_human'
  | 'pull_request_open'
  | 'completed';
export type PrototypeTaskStage =
  | 'triage'
  | 'prototype_review'
  | 'reproduction'
  | 'specification'
  | 'implementation'
  | 'delivery'
  | 'completed';
export type PrototypeArtifactKind = 'prototype' | 'spec' | 'plan' | 'test-report' | 'pull-request';

export interface PrototypeMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  body: string;
  source?: 'web' | 'wecom' | 'automation';
  artifactIds?: string[];
}

export interface PrototypeArtifact {
  id: string;
  kind: PrototypeArtifactKind;
  title: string;
  summary: string;
  body: string;
}

export interface PrototypeResourceBinding {
  name: string;
  revision: string;
  access: 'read-only' | 'read-write' | 'propose-only';
}

export interface PrototypeTask {
  id: string;
  type: PrototypeTaskType;
  title: string;
  prompt: string;
  status: PrototypeTaskStatus;
  stage: PrototypeTaskStage;
  priority: 'P0' | 'P1' | 'P2';
  owner: string;
  workflowSkill: string;
  updatedAt: string;
  resourceBindings: PrototypeResourceBinding[];
  messages: PrototypeMessage[];
  artifacts: PrototypeArtifact[];
}

export interface PrototypeRepository {
  id: string;
  name: string;
  provider: 'GitHub' | 'GitLab';
  branch: string;
  access: 'read-only' | 'read-write';
  status: string;
}

export interface PrototypeKnowledgeRepository {
  id: string;
  name: string;
  revision: string;
  documents: number;
  pendingProposals: number;
  tree: string[];
}

export interface PrototypeSkill {
  id: string;
  name: string;
  version: string;
  purpose: string;
  capabilities: string[];
  workflowStages: string[];
}

export interface PrototypeAutomation {
  id: string;
  name: string;
  enabled: boolean;
  trigger: string;
  conditions: string[];
  policy: string[];
}

export interface PrototypeState {
  section: PrototypeSection;
  taskFilter: PrototypeTaskFilter;
  tasks: PrototypeTask[];
  activeTaskId: string | null;
  openArtifactId: string | null;
  newTaskOpen: boolean;
  repositories: PrototypeRepository[];
  knowledgeRepositories: PrototypeKnowledgeRepository[];
  skills: PrototypeSkill[];
  automation: PrototypeAutomation;
}

export type PrototypeAction =
  | { type: 'navigate'; section: PrototypeSection }
  | { type: 'set-task-filter'; filter: PrototypeTaskFilter }
  | { type: 'open-task'; taskId: string }
  | { type: 'close-task' }
  | { type: 'open-new-task' }
  | { type: 'close-new-task' }
  | { type: 'create-task'; taskType: PrototypeTaskType; title: string; prompt: string }
  | { type: 'open-artifact'; artifactId: string }
  | { type: 'close-artifact' }
  | { type: 'approve-prototype' }
  | { type: 'toggle-automation' };
```

- [ ] **Step 4: 增加固定 Fixture 数据**

```ts
// apps/web/src/prototypes/auto-development/fixtures.ts
import type {
  PrototypeAutomation,
  PrototypeKnowledgeRepository,
  PrototypeRepository,
  PrototypeSkill,
  PrototypeTask,
} from './model';

export const prototypeTasks: PrototypeTask[] = [
  {
    id: 'REQ-1042',
    type: 'requirement',
    title: '结算失败时增加补偿提示',
    prompt: '结算失败时增加补偿提示，请参考现有支付规范，先完成原型。',
    status: 'waiting_for_human',
    stage: 'prototype_review',
    priority: 'P1',
    owner: '王明',
    workflowSkill: 'auto-development@1.3.0',
    updatedAt: '10 分钟前',
    resourceBindings: [
      { name: 'web-frontend', revision: 'a81f20', access: 'read-write' },
      { name: 'payment-service', revision: '9f4c11', access: 'read-only' },
      { name: 'payment-knowledge', revision: 'd207aa', access: 'read-only' },
    ],
    messages: [
      { id: 'm1', role: 'user', source: 'web', body: '结算失败时增加补偿提示，请参考现有支付规范，先完成原型。' },
      { id: 'm2', role: 'assistant', body: '我读取了两个代码仓库和支付 Knowledge。退款处理中不显示补偿入口，仅处理明确失败。' },
      { id: 'm3', role: 'assistant', body: '原型 v3 已生成，请确认是否进入开发。', artifactIds: ['artifact-prototype-v3'] },
    ],
    artifacts: [
      {
        id: 'artifact-prototype-v3',
        kind: 'prototype',
        title: '交互原型 v3',
        summary: '结算失败状态、补偿入口与确认反馈',
        body: '失败结果页展示错误原因、补偿说明和“申请补偿”按钮；退款处理中隐藏补偿入口。',
      },
    ],
  },
  {
    id: 'BUG-392',
    type: 'bug',
    title: '退款回调偶发重复消费',
    prompt: '生产环境偶发收到两次相同回调，请先复现。',
    status: 'running',
    stage: 'reproduction',
    priority: 'P0',
    owner: 'AI Worker',
    workflowSkill: 'bugfix@2.1.0',
    updatedAt: '25 分钟前',
    resourceBindings: [
      { name: 'refund-service', revision: 'b61a72', access: 'read-write' },
      { name: 'payment-knowledge', revision: 'd207aa', access: 'read-only' },
    ],
    messages: [
      { id: 'm4', role: 'user', source: 'web', body: '生产环境偶发收到两次相同回调，请先复现。' },
      { id: 'm5', role: 'assistant', source: 'automation', body: 'Bugfix Workflow 已启动，正在构造并发回调红色测试。' },
    ],
    artifacts: [],
  },
  {
    id: 'REQ-1038',
    type: 'requirement',
    title: '退款进度移动端展示',
    prompt: '移动端需要展示退款进度和预计到账时间。',
    status: 'pull_request_open',
    stage: 'delivery',
    priority: 'P2',
    owner: '李宁',
    workflowSkill: 'auto-development@1.3.0',
    updatedAt: '昨天',
    resourceBindings: [{ name: 'mobile-app', revision: 'e48f91', access: 'read-write' }],
    messages: [{ id: 'm6', role: 'assistant', body: '验证通过，PR #482 已创建。', artifactIds: ['artifact-pr-482'] }],
    artifacts: [{ id: 'artifact-pr-482', kind: 'pull-request', title: 'PR #482', summary: '退款进度移动端展示', body: '3 files changed · 12 tests passed · ready for review' }],
  },
];

export const prototypeRepositories: PrototypeRepository[] = [
  { id: 'repo-web', name: 'web-frontend', provider: 'GitHub', branch: 'main', access: 'read-write', status: '已同步' },
  { id: 'repo-payment', name: 'payment-service', provider: 'GitLab', branch: 'main', access: 'read-write', status: '已同步' },
  { id: 'repo-refund', name: 'refund-service', provider: 'GitHub', branch: 'main', access: 'read-only', status: '凭据将在 7 天后过期' },
];

export const prototypeKnowledgeRepositories: PrototypeKnowledgeRepository[] = [
  {
    id: 'knowledge-payment',
    name: 'payment-knowledge',
    revision: 'd207aa',
    documents: 328,
    pendingProposals: 2,
    tree: ['README.md', 'design/', 'requirements/', 'bugs/', 'prototypes/', 'progress/'],
  },
];

export const prototypeSkills: PrototypeSkill[] = [
  { id: 'auto-development', name: 'auto-development', version: '1.3.0', purpose: '需求到 PR 的顶层 Workflow Skill', capabilities: ['repo:read', 'knowledge:read', 'artifact:write'], workflowStages: ['triage', 'prototype', 'specification', 'implementation', 'delivery'] },
  { id: 'repo', name: 'repo', version: '2.1.0', purpose: '检出、分支、Diff、Commit 与 PR', capabilities: ['git:read', 'git:branch', 'git:push'], workflowStages: ['triage', 'implementation', 'delivery'] },
  { id: 'knowledge', name: 'knowledge', version: '1.8.0', purpose: '检索、引用与 Knowledge PR', capabilities: ['knowledge:read', 'knowledge:propose'], workflowStages: ['triage', 'prototype', 'completed'] },
  { id: 'prototype', name: 'prototype', version: '2.4.1', purpose: '基于代码和知识生成可确认原型', capabilities: ['artifact:write'], workflowStages: ['prototype', 'prototype_review'] },
];

export const prototypeAutomation: PrototypeAutomation = {
  id: 'automation-auto-dev',
  name: '任务自动开发',
  enabled: true,
  trigger: '新 Task 创建后立即执行；周期扫描负责恢复',
  conditions: ['类型为需求或 Bug', '状态为待执行', '未标记 no-ai'],
  policy: ['最大并发 3', '单 Task 预算 ¥50 / 90 分钟', '禁止自动合并 PR', '原型必须人工确认'],
};
```

- [ ] **Step 5: 实现纯 Reducer、初始状态和 Selector**

```ts
// apps/web/src/prototypes/auto-development/state.ts
import {
  prototypeAutomation,
  prototypeKnowledgeRepositories,
  prototypeRepositories,
  prototypeSkills,
  prototypeTasks,
} from './fixtures';
import type { PrototypeAction, PrototypeState, PrototypeTask } from './model';

const copy = <T,>(value: T): T => structuredClone(value);

export function createInitialPrototypeState(): PrototypeState {
  return {
    section: 'tasks',
    taskFilter: 'all',
    tasks: copy(prototypeTasks),
    activeTaskId: null,
    openArtifactId: null,
    newTaskOpen: false,
    repositories: copy(prototypeRepositories),
    knowledgeRepositories: copy(prototypeKnowledgeRepositories),
    skills: copy(prototypeSkills),
    automation: copy(prototypeAutomation),
  };
}

export function selectVisibleTasks(state: PrototypeState): PrototypeTask[] {
  if (state.taskFilter === 'all') return state.tasks;
  if (state.taskFilter === 'waiting') {
    return state.tasks.filter((task) => task.status === 'waiting_for_human');
  }
  return state.tasks.filter((task) => task.type === state.taskFilter);
}

export function selectActiveTask(state: PrototypeState): PrototypeTask | null {
  return state.tasks.find((task) => task.id === state.activeTaskId) ?? null;
}

export function prototypeReducer(state: PrototypeState, action: PrototypeAction): PrototypeState {
  switch (action.type) {
    case 'navigate':
      return { ...state, section: action.section, activeTaskId: null, openArtifactId: null };
    case 'set-task-filter':
      return { ...state, taskFilter: action.filter };
    case 'open-task':
      return { ...state, section: 'tasks', activeTaskId: action.taskId };
    case 'close-task':
      return { ...state, activeTaskId: null, openArtifactId: null };
    case 'open-new-task':
      return { ...state, newTaskOpen: true };
    case 'close-new-task':
      return { ...state, newTaskOpen: false };
    case 'create-task': {
      const prefix = action.taskType === 'requirement' ? 'REQ' : 'BUG';
      const ordinal = 1100 + state.tasks.filter((task) => task.type === action.taskType).length;
      const id = `${prefix}-${ordinal}`;
      const task: PrototypeTask = {
        id,
        type: action.taskType,
        title: action.title,
        prompt: action.prompt,
        status: 'running',
        stage: 'triage',
        priority: 'P1',
        owner: 'AI Worker',
        workflowSkill: action.taskType === 'requirement' ? 'auto-development@1.3.0' : 'bugfix@2.1.0',
        updatedAt: '刚刚',
        resourceBindings: [],
        messages: [
          { id: `${id}-user`, role: 'user', source: 'web', body: action.prompt },
          { id: `${id}-triage`, role: 'assistant', source: 'automation', body: '自动化规则已命中。Triage Skill 正在选择 Workflow、代码仓库和 Knowledge。' },
        ],
        artifacts: [],
      };
      return { ...state, tasks: [task, ...state.tasks], activeTaskId: id, newTaskOpen: false };
    }
    case 'open-artifact':
      return { ...state, openArtifactId: action.artifactId };
    case 'close-artifact':
      return { ...state, openArtifactId: null };
    case 'approve-prototype':
      if (!state.activeTaskId) return state;
      return {
        ...state,
        tasks: state.tasks.map((task) => task.id !== state.activeTaskId ? task : {
          ...task,
          status: 'running',
          stage: 'specification',
          updatedAt: '刚刚',
          messages: [
            ...task.messages,
            { id: `${task.id}-approval`, role: 'user', source: 'wecom', body: '确认进入开发。' },
            { id: `${task.id}-spec`, role: 'assistant', body: '原型已确认，Spec v1 与开发计划正在生成。', artifactIds: [`${task.id}-spec-v1`] },
          ],
          artifacts: [
            ...task.artifacts,
            { id: `${task.id}-spec-v1`, kind: 'spec', title: 'Spec v1', summary: '已确认原型对应的功能规格', body: '明确失败时显示补偿入口；退款处理中隐藏；记录埋点、错误码和验收用例。' },
          ],
        }),
      };
    case 'toggle-automation':
      return { ...state, automation: { ...state.automation, enabled: !state.automation.enabled } };
  }
}
```

- [ ] **Step 6: 运行聚焦测试并确认通过**

Run:

```bash
pnpm --filter @open-design/web exec vitest run -c vitest.config.ts tests/prototypes/auto-development/state.test.ts
```

Expected: PASS，显示 `4 passed`。

- [ ] **Step 7: 提交 Domain State**

```bash
git add apps/web/src/prototypes/auto-development/model.ts apps/web/src/prototypes/auto-development/fixtures.ts apps/web/src/prototypes/auto-development/state.ts apps/web/tests/prototypes/auto-development/state.test.ts
git commit -m "feat(web): add autonomous development prototype state"
```

### Task 2: Prototype Shell、统一任务管理与新建任务

**Files:**
- Create: `apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.tsx`
- Create: `apps/web/src/prototypes/auto-development/TaskManagementView.tsx`
- Create: `apps/web/src/prototypes/auto-development/NewTaskDialog.tsx`
- Create: `apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.module.css`
- Test: `apps/web/tests/prototypes/auto-development/task-management.test.tsx`

**Interfaces:**
- Consumes: Task 1 的 `PrototypeState`、`PrototypeAction`、`createInitialPrototypeState()`、`prototypeReducer()`、`selectVisibleTasks()`。
- Produces: `AutoDevelopmentPrototype` 根组件和 `TaskManagementView`，供路由与后续 Task Studio 使用。

- [ ] **Step 1: 编写任务列表与新建任务红色测试**

```tsx
// apps/web/tests/prototypes/auto-development/task-management.test.tsx
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { AutoDevelopmentPrototype } from '../../../src/prototypes/auto-development/AutoDevelopmentPrototype';

describe('AutoDevelopmentPrototype task management', () => {
  afterEach(cleanup);

  it('shows requirements and bugs in one task table and filters by type', () => {
    render(<AutoDevelopmentPrototype />);
    expect(screen.getByText('结算失败时增加补偿提示')).toBeTruthy();
    expect(screen.getByText('退款回调偶发重复消费')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '只看 Bug' }));
    expect(screen.queryByText('结算失败时增加补偿提示')).toBeNull();
    expect(screen.getByText('退款回调偶发重复消费')).toBeTruthy();
  });

  it('creates a requirement from the original prompt and opens its studio', () => {
    render(<AutoDevelopmentPrototype />);
    fireEvent.click(screen.getByRole('button', { name: '新建任务' }));

    const dialog = screen.getByRole('dialog', { name: '新建任务' });
    fireEvent.change(within(dialog).getByLabelText('标题'), { target: { value: '优化支付结果页' } });
    fireEvent.change(within(dialog).getByLabelText('原始提示词'), { target: { value: '统一成功和失败状态的视觉层级。' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '创建并自动执行' }));

    expect(screen.getByRole('heading', { name: '优化支付结果页' })).toBeTruthy();
    expect(screen.getByText('统一成功和失败状态的视觉层级。')).toBeTruthy();
    expect(screen.getByText(/Triage Skill 正在选择/)).toBeTruthy();
  });
});
```

- [ ] **Step 2: 运行测试并确认根组件不存在**

Run:

```bash
pnpm --filter @open-design/web exec vitest run -c vitest.config.ts tests/prototypes/auto-development/task-management.test.tsx
```

Expected: FAIL，错误包含 `Cannot find module '../../../src/prototypes/auto-development/AutoDevelopmentPrototype'`。

- [ ] **Step 3: 实现新建任务 Dialog**

```tsx
// apps/web/src/prototypes/auto-development/NewTaskDialog.tsx
import { useState, type FormEvent } from 'react';
import { Button, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, Input, Select, Textarea } from '@open-design/components';

import type { PrototypeTaskType } from './model';
import styles from './AutoDevelopmentPrototype.module.css';

interface NewTaskDialogProps {
  onClose: () => void;
  onCreate: (input: { taskType: PrototypeTaskType; title: string; prompt: string }) => void;
}

export function NewTaskDialog({ onClose, onCreate }: NewTaskDialogProps) {
  const [taskType, setTaskType] = useState<PrototypeTaskType>('requirement');
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || !prompt.trim()) return;
    onCreate({ taskType, title: title.trim(), prompt: prompt.trim() });
  }

  return (
    <Dialog as="form" ariaLabel="新建任务" onClose={onClose} closeOnEscape onSubmit={submit} layout="sectioned">
      <DialogHeader><DialogTitle>新建任务</DialogTitle></DialogHeader>
      <DialogBody>
        <label className={styles.field}>类型
          <Select value={taskType} onChange={(event) => setTaskType(event.target.value as PrototypeTaskType)}>
            <option value="requirement">需求</option>
            <option value="bug">Bug</option>
          </Select>
        </label>
        <label className={styles.field}>标题
          <Input value={title} onChange={(event) => setTitle(event.target.value)} autoFocus />
        </label>
        <label className={styles.field}>原始提示词
          <Textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={5} />
        </label>
      </DialogBody>
      <DialogFooter>
        <Button onClick={onClose}>取消</Button>
        <Button variant="primary" type="submit" disabled={!title.trim() || !prompt.trim()}>创建并自动执行</Button>
      </DialogFooter>
    </Dialog>
  );
}
```

- [ ] **Step 4: 实现统一 Task Management View**

```tsx
// apps/web/src/prototypes/auto-development/TaskManagementView.tsx
import { Button } from '@open-design/components';

import type { PrototypeTask, PrototypeTaskFilter } from './model';
import styles from './AutoDevelopmentPrototype.module.css';

interface TaskManagementViewProps {
  tasks: PrototypeTask[];
  filter: PrototypeTaskFilter;
  onFilter: (filter: PrototypeTaskFilter) => void;
  onCreate: () => void;
  onOpenTask: (taskId: string) => void;
}

const filters: Array<{ id: PrototypeTaskFilter; label: string; aria: string }> = [
  { id: 'all', label: '全部', aria: '查看全部任务' },
  { id: 'requirement', label: '需求', aria: '只看需求' },
  { id: 'bug', label: 'Bug', aria: '只看 Bug' },
  { id: 'waiting', label: '等待我处理', aria: '只看等待我处理' },
];

export function TaskManagementView({ tasks, filter, onFilter, onCreate, onOpenTask }: TaskManagementViewProps) {
  return (
    <section className={styles.content} aria-labelledby="prototype-task-title">
      <header className={styles.contentHeader}>
        <div><p className={styles.eyebrow}>WORKSPACE · 支付产品线</p><h1 id="prototype-task-title">任务管理</h1><p>统一管理需求、Bug 与 AI 执行过程。</p></div>
        <Button variant="primary" onClick={onCreate}>新建任务</Button>
      </header>
      <div className={styles.metrics}>
        <div><span>待执行</span><strong>{tasks.filter((task) => task.status === 'pending').length}</strong></div>
        <div><span>AI 执行中</span><strong>{tasks.filter((task) => task.status === 'running').length}</strong></div>
        <div><span>等待人工</span><strong>{tasks.filter((task) => task.status === 'waiting_for_human').length}</strong></div>
        <div><span>PR 已创建</span><strong>{tasks.filter((task) => task.status === 'pull_request_open').length}</strong></div>
      </div>
      <div className={styles.filters} aria-label="任务筛选">
        {filters.map((item) => <Button key={item.id} variant={filter === item.id ? 'primary-ghost' : 'subtle'} aria-label={item.aria} aria-pressed={filter === item.id} onClick={() => onFilter(item.id)}>{item.label}</Button>)}
      </div>
      <div className={styles.taskTable} role="table" aria-label="统一任务列表">
        <div className={styles.taskHeader} role="row"><span>类型</span><span>ID / 标题</span><span>运行状态</span><span>当前阶段</span><span>负责人</span><span>更新时间</span></div>
        {tasks.map((task) => (
          <button className={styles.taskRow} key={task.id} role="row" onClick={() => onOpenTask(task.id)}>
            <span className={task.type === 'bug' ? styles.typeBug : styles.typeRequirement}>{task.type === 'bug' ? 'Bug' : '需求'}</span>
            <span><strong>{task.id}</strong><small>{task.title}</small></span>
            <span>{task.status === 'waiting_for_human' ? '等待人工' : task.status === 'pull_request_open' ? 'PR 已创建' : 'AI 执行中'}</span>
            <span>{task.stage}</span><span>{task.owner}</span><span>{task.updatedAt}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
```

- [ ] **Step 5: 实现 Prototype 根组件的任务管理分支**

```tsx
// apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.tsx
'use client';

import { useReducer } from 'react';
import { Button } from '@open-design/components';

import { NewTaskDialog } from './NewTaskDialog';
import { TaskManagementView } from './TaskManagementView';
import { createInitialPrototypeState, prototypeReducer, selectActiveTask, selectVisibleTasks } from './state';
import styles from './AutoDevelopmentPrototype.module.css';

export function AutoDevelopmentPrototype() {
  const [state, dispatch] = useReducer(prototypeReducer, createInitialPrototypeState());
  const activeTask = selectActiveTask(state);

  return (
    <main className={styles.page} lang="zh-CN">
      <aside className={styles.sidebar}>
        <div className={styles.brand}><span>AD</span><div><strong>Auto Dev</strong><small>支付产品线</small></div></div>
        <nav aria-label="Workspace 导航">
          <Button variant="subtle" aria-current="page">任务管理</Button>
        </nav>
        <div className={styles.sidebarNote}><strong>原型模式</strong><span>所有数据仅保存在当前页面内存中。</span></div>
      </aside>
      {activeTask ? (
        <section className={styles.content}>
          <Button onClick={() => dispatch({ type: 'close-task' })}>返回任务</Button>
          <h1>{activeTask.title}</h1>
          {activeTask.messages.map((message) => <p key={message.id}>{message.body}</p>)}
        </section>
      ) : (
        <TaskManagementView
          tasks={selectVisibleTasks(state)}
          filter={state.taskFilter}
          onFilter={(filter) => dispatch({ type: 'set-task-filter', filter })}
          onCreate={() => dispatch({ type: 'open-new-task' })}
          onOpenTask={(taskId) => dispatch({ type: 'open-task', taskId })}
        />
      )}
      {state.newTaskOpen ? <NewTaskDialog onClose={() => dispatch({ type: 'close-new-task' })} onCreate={(input) => dispatch({ type: 'create-task', ...input })} /> : null}
    </main>
  );
}
```

- [ ] **Step 6: 增加任务管理所需 CSS Module**

```css
/* apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.module.css */
.page { min-height: 100vh; display: grid; grid-template-columns: 220px minmax(0, 1fr); color: var(--text); background: var(--bg-app); }
.sidebar { padding: 20px 14px; border-right: 1px solid var(--border); background: var(--bg-panel); display: flex; flex-direction: column; gap: 24px; }
.sidebar nav { display: grid; gap: 6px; }
.sidebar nav button { justify-content: flex-start; width: 100%; }
.brand { display: flex; align-items: center; gap: 10px; padding: 0 8px; }
.brand > span { width: 34px; height: 34px; display: grid; place-items: center; border-radius: var(--radius); color: white; background: var(--accent); font-weight: 700; }
.brand div { display: grid; }
.brand small, .sidebarNote span { color: var(--text-muted); }
.sidebarNote { margin-top: auto; display: grid; gap: 4px; padding: 12px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-subtle); font-size: 12px; }
.content { min-width: 0; padding: 32px; overflow: auto; }
.contentHeader { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }
.contentHeader h1 { margin: 2px 0 4px; font-size: 28px; }
.contentHeader p { margin: 0; color: var(--text-muted); }
.eyebrow { font-size: 11px; font-weight: 700; letter-spacing: .08em; color: var(--accent) !important; }
.metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin: 24px 0 16px; }
.metrics div { display: grid; gap: 4px; padding: 14px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-panel); }
.metrics span { color: var(--text-muted); font-size: 12px; }
.metrics strong { font-size: 24px; }
.filters { display: flex; gap: 8px; margin-bottom: 14px; }
.taskTable { overflow: hidden; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-panel); }
.taskHeader, .taskRow { display: grid; grid-template-columns: 72px minmax(220px, 1.6fr) 110px 130px 100px 100px; gap: 10px; align-items: center; padding: 11px 14px; }
.taskHeader { color: var(--text-muted); background: var(--bg-subtle); font-size: 12px; font-weight: 600; }
.taskRow { width: 100%; border: 0; border-top: 1px solid var(--border-soft); border-radius: 0; text-align: left; background: var(--bg-panel); color: var(--text); transition: background var(--dur-quick) var(--ease-out); }
.taskRow:hover { background: var(--bg-subtle); }
.taskRow span:nth-child(2) { display: grid; gap: 2px; }
.taskRow small { color: var(--text-muted); }
.typeBug, .typeRequirement { width: fit-content; padding: 3px 7px; border-radius: var(--radius-pill); font-size: 11px; font-weight: 700; }
.typeBug { color: var(--red); background: var(--red-bg); }
.typeRequirement { color: var(--blue); background: var(--blue-bg); }
.field { display: grid; gap: 6px; color: var(--text-muted); font-size: 12px; font-weight: 600; }
```

- [ ] **Step 7: 运行任务管理测试并确认通过**

Run:

```bash
pnpm --filter @open-design/web exec vitest run -c vitest.config.ts tests/prototypes/auto-development/task-management.test.tsx
```

Expected: PASS，显示 `2 passed`。

- [ ] **Step 8: 提交 Prototype Shell 与任务管理**

```bash
git add apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.tsx apps/web/src/prototypes/auto-development/TaskManagementView.tsx apps/web/src/prototypes/auto-development/NewTaskDialog.tsx apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.module.css apps/web/tests/prototypes/auto-development/task-management.test.tsx
git commit -m "feat(web): add autonomous development task prototype"
```

### Task 3: Task Studio、Artifact Preview 与原型确认

**Files:**
- Create: `apps/web/src/prototypes/auto-development/TaskStudioView.tsx`
- Create: `apps/web/src/prototypes/auto-development/ArtifactPreviewDialog.tsx`
- Modify: `apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.tsx`
- Modify: `apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.module.css`
- Test: `apps/web/tests/prototypes/auto-development/task-studio.test.tsx`

**Interfaces:**
- Consumes: `PrototypeTask`、`open-artifact`、`close-artifact`、`approve-prototype`、`close-task` Action。
- Produces: `TaskStudioView` 与 `ArtifactPreviewDialog`，在同一 Task Chat 中演示 Artifact 和 Interaction 状态变化。

- [ ] **Step 1: 编写 Task Studio 红色测试**

```tsx
// apps/web/tests/prototypes/auto-development/task-studio.test.tsx
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { AutoDevelopmentPrototype } from '../../../src/prototypes/auto-development/AutoDevelopmentPrototype';

describe('AutoDevelopmentPrototype task studio', () => {
  afterEach(cleanup);

  it('opens a task, previews its prototype artifact, and closes the preview', () => {
    render(<AutoDevelopmentPrototype />);
    fireEvent.click(screen.getByText('结算失败时增加补偿提示'));
    fireEvent.click(screen.getByRole('button', { name: '打开交互原型 v3' }));

    expect(screen.getByRole('dialog', { name: '交互原型 v3' })).toBeTruthy();
    expect(screen.getByText(/失败结果页展示错误原因/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '关闭 Artifact' }));
    expect(screen.queryByRole('dialog', { name: '交互原型 v3' })).toBeNull();
  });

  it('approves the prototype in the canonical chat and advances to specification', () => {
    render(<AutoDevelopmentPrototype />);
    fireEvent.click(screen.getByText('结算失败时增加补偿提示'));
    fireEvent.click(screen.getByRole('button', { name: '确认进入开发' }));

    expect(screen.getByText('确认进入开发。')).toBeTruthy();
    expect(screen.getByText('原型已确认，Spec v1 与开发计划正在生成。')).toBeTruthy();
    expect(screen.getByText('当前阶段：specification')).toBeTruthy();
    expect(screen.getByRole('button', { name: '打开 Spec v1' })).toBeTruthy();
  });
});
```

- [ ] **Step 2: 运行测试并确认 Task Studio 能力缺失**

Run:

```bash
pnpm --filter @open-design/web exec vitest run -c vitest.config.ts tests/prototypes/auto-development/task-studio.test.tsx
```

Expected: FAIL，无法找到 `打开交互原型 v3` 按钮。

- [ ] **Step 3: 实现 Artifact Preview Dialog**

```tsx
// apps/web/src/prototypes/auto-development/ArtifactPreviewDialog.tsx
import { Button, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle } from '@open-design/components';

import type { PrototypeArtifact } from './model';
import styles from './AutoDevelopmentPrototype.module.css';

interface ArtifactPreviewDialogProps {
  artifact: PrototypeArtifact;
  onClose: () => void;
}

export function ArtifactPreviewDialog({ artifact, onClose }: ArtifactPreviewDialogProps) {
  return (
    <Dialog ariaLabel={artifact.title} onClose={onClose} closeOnEscape layout="sectioned" className={styles.artifactDialog}>
      <DialogHeader><DialogTitle>{artifact.title}</DialogTitle></DialogHeader>
      <DialogBody>
        <p className={styles.artifactSummary}>{artifact.summary}</p>
        {artifact.kind === 'prototype' ? (
          <div className={styles.prototypeCanvas}>
            <div className={styles.prototypeIcon}>!</div>
            <h3>支付失败</h3>
            <p>本次支付未完成，款项不会被扣除。</p>
            <Button variant="primary">申请补偿</Button>
          </div>
        ) : null}
        <p>{artifact.body}</p>
      </DialogBody>
      <DialogFooter><Button onClick={onClose}>关闭 Artifact</Button></DialogFooter>
    </Dialog>
  );
}
```

- [ ] **Step 4: 实现 Task Studio 三栏布局**

```tsx
// apps/web/src/prototypes/auto-development/TaskStudioView.tsx
import { Button } from '@open-design/components';

import type { PrototypeTask } from './model';
import styles from './AutoDevelopmentPrototype.module.css';

interface TaskStudioViewProps {
  task: PrototypeTask;
  onBack: () => void;
  onOpenArtifact: (artifactId: string) => void;
  onApprovePrototype: () => void;
}

const stageLabels: Record<PrototypeTask['stage'], string> = {
  triage: 'Triage',
  prototype_review: '原型确认',
  reproduction: '复现',
  specification: 'Spec',
  implementation: '开发',
  delivery: '交付',
  completed: '完成',
};

export function TaskStudioView({ task, onBack, onOpenArtifact, onApprovePrototype }: TaskStudioViewProps) {
  return (
    <section className={styles.studio} aria-labelledby="prototype-studio-title">
      <header className={styles.studioHeader}>
        <Button onClick={onBack}>返回任务</Button>
        <div><span>{task.id} · {task.type === 'bug' ? 'Bug' : '需求'}</span><h1 id="prototype-studio-title">{task.title}</h1></div>
        <span className={styles.statusPill}>{task.status === 'waiting_for_human' ? '等待人工' : 'AI 执行中'}</span>
      </header>
      <div className={styles.studioGrid}>
        <aside className={styles.progressRail}>
          <p className={styles.eyebrow}>PROGRESS</p>
          {Object.entries(stageLabels).map(([stage, label]) => <div key={stage} className={task.stage === stage ? styles.activeStage : undefined}>{task.stage === stage ? '●' : '○'} {label}</div>)}
          <p className={styles.eyebrow}>CONTEXT</p>
          {task.resourceBindings.map((binding) => <div className={styles.binding} key={binding.name}><strong>{binding.name}</strong><span>{binding.revision} · {binding.access}</span></div>)}
        </aside>
        <div className={styles.chatTimeline}>
          <p className={styles.stageLine}>当前阶段：{task.stage}</p>
          {task.messages.map((message) => (
            <article className={message.role === 'user' ? styles.userMessage : styles.assistantMessage} key={message.id}>
              <p>{message.body}</p>
              {message.source ? <small>来源：{message.source === 'wecom' ? '企业微信' : message.source === 'automation' ? '自动化' : '产品内'}</small> : null}
              {message.artifactIds?.map((artifactId) => {
                const artifact = task.artifacts.find((candidate) => candidate.id === artifactId);
                return artifact ? <Button key={artifactId} variant="primary-ghost" aria-label={`打开 ${artifact.title}`} onClick={() => onOpenArtifact(artifactId)}>{artifact.title}</Button> : null;
              })}
            </article>
          ))}
          {task.stage === 'prototype_review' ? (
            <div className={styles.interactionCard}>
              <strong>Interaction INT-8371 · 原型确认</strong>
              <p>确认后进入 Spec 与开发计划阶段，回答会同步写回当前聊天。</p>
              <div><Button variant="primary" onClick={onApprovePrototype}>确认进入开发</Button><Button>需要修改</Button></div>
            </div>
          ) : null}
          <div className={styles.composer}>继续补充要求、上传文件或 @相关人员…</div>
        </div>
        <aside className={styles.artifactRail}>
          <p className={styles.eyebrow}>ARTIFACTS</p>
          {task.artifacts.length === 0 ? <p className={styles.muted}>当前阶段尚未生成产物。</p> : task.artifacts.map((artifact) => <Button key={artifact.id} variant="subtle" aria-label={`打开 ${artifact.title}`} onClick={() => onOpenArtifact(artifact.id)}><strong>{artifact.title}</strong><small>{artifact.summary}</small></Button>)}
        </aside>
      </div>
    </section>
  );
}
```

- [ ] **Step 5: 在根组件接入 Task Studio 与 Artifact Dialog**

Replace Task 2 中 `activeTask ? (...) : (...)` 分支，并在 `main` 末尾增加 Dialog：

```tsx
// apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.tsx
// 新增 imports
import { ArtifactPreviewDialog } from './ArtifactPreviewDialog';
import { TaskStudioView } from './TaskStudioView';

// 在组件内 activeTask 之后新增
const openArtifact = activeTask?.artifacts.find((artifact) => artifact.id === state.openArtifactId) ?? null;

// 替换原 activeTask 分支
{activeTask ? (
  <TaskStudioView
    task={activeTask}
    onBack={() => dispatch({ type: 'close-task' })}
    onOpenArtifact={(artifactId) => dispatch({ type: 'open-artifact', artifactId })}
    onApprovePrototype={() => dispatch({ type: 'approve-prototype' })}
  />
) : (
  <TaskManagementView
    tasks={selectVisibleTasks(state)}
    filter={state.taskFilter}
    onFilter={(filter) => dispatch({ type: 'set-task-filter', filter })}
    onCreate={() => dispatch({ type: 'open-new-task' })}
    onOpenTask={(taskId) => dispatch({ type: 'open-task', taskId })}
  />
)}

// NewTaskDialog 之后新增
{openArtifact ? <ArtifactPreviewDialog artifact={openArtifact} onClose={() => dispatch({ type: 'close-artifact' })} /> : null}
```

- [ ] **Step 6: 增加 Studio 与 Artifact 样式**

```css
/* append to AutoDevelopmentPrototype.module.css */
.studio { min-width: 0; height: 100vh; display: grid; grid-template-rows: auto minmax(0, 1fr); overflow: hidden; }
.studioHeader { min-height: 74px; padding: 12px 18px; border-bottom: 1px solid var(--border); display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 14px; align-items: center; background: var(--bg-panel); }
.studioHeader h1 { margin: 2px 0 0; font-size: 18px; }
.studioHeader span { color: var(--text-muted); font-size: 12px; }
.statusPill { padding: 5px 9px; border-radius: var(--radius-pill); color: var(--amber) !important; background: var(--amber-bg); font-weight: 700; }
.studioGrid { min-height: 0; display: grid; grid-template-columns: 190px minmax(360px, 1fr) 240px; }
.progressRail, .artifactRail { padding: 18px 14px; overflow: auto; background: var(--bg-panel); }
.progressRail { border-right: 1px solid var(--border); }
.artifactRail { border-left: 1px solid var(--border); }
.progressRail > div { padding: 6px 0; color: var(--text-muted); }
.progressRail .activeStage { color: var(--accent); font-weight: 700; }
.binding { display: grid; gap: 1px; margin: 8px 0; }
.binding span, .muted { color: var(--text-muted); font-size: 11px; }
.chatTimeline { min-width: 0; padding: 22px; overflow: auto; display: flex; flex-direction: column; gap: 14px; }
.stageLine { align-self: center; margin: 0; padding: 4px 9px; border-radius: var(--radius-pill); color: var(--text-muted); background: var(--bg-subtle); font-size: 11px; }
.userMessage, .assistantMessage { max-width: 78%; display: grid; gap: 8px; padding: 12px 14px; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-panel); }
.userMessage { align-self: flex-end; background: var(--blue-bg); border-color: var(--blue-border); }
.userMessage p, .assistantMessage p { margin: 0; }
.userMessage small, .assistantMessage small { color: var(--text-muted); }
.interactionCard { padding: 14px; border: 1px solid color-mix(in srgb, var(--amber) 40%, var(--border)); border-radius: var(--radius); background: var(--amber-bg); }
.interactionCard p { color: var(--text-muted); }
.interactionCard div { display: flex; gap: 8px; }
.composer { margin-top: auto; min-height: 56px; padding: 16px; border: 1px solid var(--border-strong); border-radius: var(--radius-md); color: var(--text-muted); background: var(--bg-panel); }
.artifactRail button { width: 100%; height: auto; margin-bottom: 8px; display: grid; justify-items: start; text-align: left; white-space: normal; }
.artifactRail button small { color: var(--text-muted); }
.artifactDialog { width: min(720px, calc(100vw - 32px)); }
.artifactSummary { color: var(--text-muted); }
.prototypeCanvas { min-height: 260px; display: grid; place-items: center; align-content: center; gap: 8px; border: 1px solid var(--border); border-radius: var(--radius-md); background: linear-gradient(160deg, var(--bg-subtle), var(--bg-panel)); text-align: center; }
.prototypeCanvas h3, .prototypeCanvas p { margin: 0; }
.prototypeIcon { width: 48px; height: 48px; display: grid; place-items: center; border-radius: 50%; color: var(--red); background: var(--red-bg); font-size: 24px; font-weight: 800; }
```

- [ ] **Step 7: 运行 Task Studio 测试并确认通过**

Run:

```bash
pnpm --filter @open-design/web exec vitest run -c vitest.config.ts tests/prototypes/auto-development/task-studio.test.tsx
```

Expected: PASS，显示 `2 passed`。

- [ ] **Step 8: 提交 Task Studio**

```bash
git add apps/web/src/prototypes/auto-development/TaskStudioView.tsx apps/web/src/prototypes/auto-development/ArtifactPreviewDialog.tsx apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.tsx apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.module.css apps/web/tests/prototypes/auto-development/task-studio.test.tsx
git commit -m "feat(web): add autonomous development task studio"
```

### Task 4: Workspace Resources、Knowledge、Skills 与 Automations

**Files:**
- Create: `apps/web/src/prototypes/auto-development/WorkspaceResourcesView.tsx`
- Create: `apps/web/src/prototypes/auto-development/WorkspaceSkillsView.tsx`
- Create: `apps/web/src/prototypes/auto-development/WorkspaceAutomationsView.tsx`
- Modify: `apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.tsx`
- Modify: `apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.module.css`
- Test: `apps/web/tests/prototypes/auto-development/workspace-views.test.tsx`

**Interfaces:**
- Consumes: `PrototypeRepository[]`、`PrototypeKnowledgeRepository[]`、`PrototypeSkill[]`、`PrototypeAutomation` 与 `navigate` / `toggle-automation` Action。
- Produces: 三个 Workspace 管理 View，验证资源通过 Skill 承上启下的产品模型。

- [ ] **Step 1: 编写 Workspace View 红色测试**

```tsx
// apps/web/tests/prototypes/auto-development/workspace-views.test.tsx
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { AutoDevelopmentPrototype } from '../../../src/prototypes/auto-development/AutoDevelopmentPrototype';

describe('AutoDevelopmentPrototype workspace views', () => {
  afterEach(cleanup);

  it('navigates to code and knowledge resources', () => {
    render(<AutoDevelopmentPrototype />);
    fireEvent.click(screen.getByRole('button', { name: '资源与 Knowledge' }));

    expect(screen.getByText('web-frontend')).toBeTruthy();
    expect(screen.getByText('payment-knowledge')).toBeTruthy();
    expect(screen.getByText('design/')).toBeTruthy();
    expect(screen.getByText('requirements/')).toBeTruthy();
    expect(screen.getByText('prototypes/')).toBeTruthy();
    expect(screen.getByText('progress/')).toBeTruthy();
  });

  it('shows Skill versions and workflow bindings', () => {
    render(<AutoDevelopmentPrototype />);
    fireEvent.click(screen.getByRole('button', { name: 'Skills' }));

    expect(screen.getByText('auto-development@1.3.0')).toBeTruthy();
    expect(screen.getByText(/需求到 PR 的顶层 Workflow Skill/)).toBeTruthy();
    expect(screen.getByText(/git:push/)).toBeTruthy();
  });

  it('toggles the automatic task rule', () => {
    render(<AutoDevelopmentPrototype />);
    fireEvent.click(screen.getByRole('button', { name: '自动化' }));
    const toggle = screen.getByRole('button', { name: '停用自动触发' });
    fireEvent.click(toggle);

    expect(screen.getByText('规则已停用')).toBeTruthy();
    expect(screen.getByRole('button', { name: '启用自动触发' })).toBeTruthy();
  });
});
```

- [ ] **Step 2: 运行测试并确认导航按钮不存在**

Run:

```bash
pnpm --filter @open-design/web exec vitest run -c vitest.config.ts tests/prototypes/auto-development/workspace-views.test.tsx
```

Expected: FAIL，无法找到 `资源与 Knowledge` 按钮。

- [ ] **Step 3: 实现 Resources 与 Knowledge View**

```tsx
// apps/web/src/prototypes/auto-development/WorkspaceResourcesView.tsx
import type { PrototypeKnowledgeRepository, PrototypeRepository } from './model';
import styles from './AutoDevelopmentPrototype.module.css';

interface WorkspaceResourcesViewProps {
  repositories: PrototypeRepository[];
  knowledgeRepositories: PrototypeKnowledgeRepository[];
}

export function WorkspaceResourcesView({ repositories, knowledgeRepositories }: WorkspaceResourcesViewProps) {
  return (
    <section className={styles.content} aria-labelledby="prototype-resource-title">
      <header className={styles.contentHeader}><div><p className={styles.eyebrow}>WORKSPACE RESOURCES</p><h1 id="prototype-resource-title">资源与 Knowledge</h1><p>Git 保存真实内容，Skill 负责读取、修改与提案。</p></div></header>
      <div className={styles.resourceGrid}>
        <article className={styles.panel}><h2>代码仓库</h2>{repositories.map((repository) => <div className={styles.resourceCard} key={repository.id}><strong>{repository.name}</strong><span>{repository.provider} · {repository.branch}</span><small>{repository.access} · {repository.status}</small></div>)}</article>
        <article className={styles.panel}><h2>Knowledge 仓库</h2>{knowledgeRepositories.map((knowledge) => <div className={styles.knowledgeCard} key={knowledge.id}><strong>{knowledge.name}</strong><span>{knowledge.revision} · {knowledge.documents} 文档 · {knowledge.pendingProposals} 个待审核提案</span><div className={styles.knowledgeTree}>{knowledge.tree.map((entry) => <code key={entry}>{entry}</code>)}</div></div>)}</article>
      </div>
      <div className={styles.flowStrip}><span>Task Chat / Run / Artifact</span><b>→</b><span>knowledge Skill</span><b>→</b><span>Knowledge PR</span><b>→</b><span>审核合并与索引刷新</span></div>
    </section>
  );
}
```

- [ ] **Step 4: 实现 Skills View**

```tsx
// apps/web/src/prototypes/auto-development/WorkspaceSkillsView.tsx
import type { PrototypeSkill } from './model';
import styles from './AutoDevelopmentPrototype.module.css';

export function WorkspaceSkillsView({ skills }: { skills: PrototypeSkill[] }) {
  return (
    <section className={styles.content} aria-labelledby="prototype-skill-title">
      <header className={styles.contentHeader}><div><p className={styles.eyebrow}>WORKSPACE CAPABILITY LAYER</p><h1 id="prototype-skill-title">Skills</h1><p>Workflow 决定何时做，Skill 决定如何使用代码和 Knowledge。</p></div></header>
      <div className={styles.skillGrid}>{skills.map((skill) => <article className={styles.panel} key={skill.id}><div className={styles.cardTitle}><h2>{skill.name}@{skill.version}</h2><span>已安装</span></div><p>{skill.purpose}</p><div className={styles.tags}>{skill.capabilities.map((capability) => <code key={capability}>{capability}</code>)}</div><small>Stages：{skill.workflowStages.join(' → ')}</small></article>)}</div>
    </section>
  );
}
```

- [ ] **Step 5: 实现 Automations View**

```tsx
// apps/web/src/prototypes/auto-development/WorkspaceAutomationsView.tsx
import { Button } from '@open-design/components';

import type { PrototypeAutomation } from './model';
import styles from './AutoDevelopmentPrototype.module.css';

interface WorkspaceAutomationsViewProps {
  automation: PrototypeAutomation;
  onToggle: () => void;
}

export function WorkspaceAutomationsView({ automation, onToggle }: WorkspaceAutomationsViewProps) {
  return (
    <section className={styles.content} aria-labelledby="prototype-automation-title">
      <header className={styles.contentHeader}><div><p className={styles.eyebrow}>WORKSPACE AUTOMATION</p><h1 id="prototype-automation-title">自动触发</h1><p>确定性规则先把关，Triage Skill 再选择 Workflow 与资源。</p></div><Button variant={automation.enabled ? 'default' : 'primary'} aria-label={automation.enabled ? '停用自动触发' : '启用自动触发'} onClick={onToggle}>{automation.enabled ? '停用规则' : '启用规则'}</Button></header>
      <article className={styles.automationCard}>
        <div className={styles.cardTitle}><h2>{automation.name}</h2><span className={automation.enabled ? styles.enabled : styles.disabled}>{automation.enabled ? '规则运行中' : '规则已停用'}</span></div>
        <p><strong>触发：</strong>{automation.trigger}</p>
        <div className={styles.resourceGrid}><div><h3>匹配条件</h3><ul>{automation.conditions.map((condition) => <li key={condition}>{condition}</li>)}</ul></div><div><h3>Policy Gate</h3><ul>{automation.policy.map((policy) => <li key={policy}>{policy}</li>)}</ul></div></div>
        <div className={styles.flowStrip}><span>Task Created</span><b>→</b><span>Rule Match</span><b>→</b><span>Triage Skill</span><b>→</b><span>Policy Gate</span><b>→</b><span>Job Queue</span></div>
      </article>
    </section>
  );
}
```

- [ ] **Step 6: 在 Prototype Shell 接入完整 Workspace 导航**

Update imports and replace the sidebar `<nav>` plus non-Task View branch：

```tsx
// apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.tsx
import type { PrototypeSection } from './model';
import { WorkspaceAutomationsView } from './WorkspaceAutomationsView';
import { WorkspaceResourcesView } from './WorkspaceResourcesView';
import { WorkspaceSkillsView } from './WorkspaceSkillsView';

const navigation: Array<{ id: PrototypeSection; label: string }> = [
  { id: 'tasks', label: '任务管理' },
  { id: 'resources', label: '资源与 Knowledge' },
  { id: 'skills', label: 'Skills' },
  { id: 'automations', label: '自动化' },
];

// replace sidebar nav
<nav aria-label="Workspace 导航">
  {navigation.map((item) => <Button key={item.id} variant={state.section === item.id ? 'primary-ghost' : 'subtle'} aria-current={state.section === item.id ? 'page' : undefined} onClick={() => dispatch({ type: 'navigate', section: item.id })}>{item.label}</Button>)}
</nav>

// create before return
const sectionView = state.section === 'resources'
  ? <WorkspaceResourcesView repositories={state.repositories} knowledgeRepositories={state.knowledgeRepositories} />
  : state.section === 'skills'
    ? <WorkspaceSkillsView skills={state.skills} />
    : state.section === 'automations'
      ? <WorkspaceAutomationsView automation={state.automation} onToggle={() => dispatch({ type: 'toggle-automation' })} />
      : null;

// replace the main activeTask/list expression
{sectionView ?? (activeTask ? (
  <TaskStudioView task={activeTask} onBack={() => dispatch({ type: 'close-task' })} onOpenArtifact={(artifactId) => dispatch({ type: 'open-artifact', artifactId })} onApprovePrototype={() => dispatch({ type: 'approve-prototype' })} />
) : (
  <TaskManagementView tasks={selectVisibleTasks(state)} filter={state.taskFilter} onFilter={(filter) => dispatch({ type: 'set-task-filter', filter })} onCreate={() => dispatch({ type: 'open-new-task' })} onOpenTask={(taskId) => dispatch({ type: 'open-task', taskId })} />
))}
```

- [ ] **Step 7: 增加 Workspace View 样式**

```css
/* append to AutoDevelopmentPrototype.module.css */
.resourceGrid, .skillGrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-top: 24px; }
.panel, .automationCard { padding: 18px; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-panel); box-shadow: var(--shadow-xs); }
.panel h2, .automationCard h2 { margin: 0; font-size: 16px; }
.panel > p { color: var(--text-muted); }
.resourceCard, .knowledgeCard { display: grid; gap: 3px; margin-top: 10px; padding: 12px; border: 1px solid var(--border-soft); border-radius: var(--radius); background: var(--bg-subtle); }
.resourceCard span, .knowledgeCard span, .resourceCard small, .panel small { color: var(--text-muted); }
.knowledgeTree { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; margin-top: 10px; }
.knowledgeTree code, .tags code { padding: 5px 7px; border: 1px solid var(--border); border-radius: var(--radius-xs); background: var(--bg-panel); color: var(--text); }
.flowStrip { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 10px; margin-top: 18px; padding: 14px; border: 1px dashed var(--border-strong); border-radius: var(--radius); background: var(--bg-subtle); }
.flowStrip b { color: var(--accent); }
.cardTitle { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.cardTitle span { padding: 3px 7px; border-radius: var(--radius-pill); color: var(--green); background: var(--green-bg); font-size: 11px; font-weight: 700; }
.tags { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0; }
.automationCard { margin-top: 24px; }
.automationCard .resourceGrid { margin-top: 16px; }
.automationCard h3 { margin: 0; font-size: 14px; }
.automationCard ul { margin: 8px 0 0; padding-left: 20px; color: var(--text-muted); }
.cardTitle .disabled { color: var(--red); background: var(--red-bg); }
.cardTitle .enabled { color: var(--green); background: var(--green-bg); }
```

- [ ] **Step 8: 运行 Workspace View 测试并确认通过**

Run:

```bash
pnpm --filter @open-design/web exec vitest run -c vitest.config.ts tests/prototypes/auto-development/workspace-views.test.tsx
```

Expected: PASS，显示 `3 passed`。

- [ ] **Step 9: 提交 Workspace View**

```bash
git add apps/web/src/prototypes/auto-development/WorkspaceResourcesView.tsx apps/web/src/prototypes/auto-development/WorkspaceSkillsView.tsx apps/web/src/prototypes/auto-development/WorkspaceAutomationsView.tsx apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.tsx apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.module.css apps/web/tests/prototypes/auto-development/workspace-views.test.tsx
git commit -m "feat(web): add prototype workspace management views"
```

### Task 5: 静态路由、响应式、可访问性与完整验证

**Files:**
- Create: `apps/web/app/prototype/auto-development/page.tsx`
- Modify: `apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.module.css`
- Test: `apps/web/tests/prototypes/auto-development/route.test.ts`

**Interfaces:**
- Consumes: `AutoDevelopmentPrototype`。
- Produces: 可直接打开的 `/prototype/auto-development` 静态路由，以及桌面、窄屏与 reduced-motion 的可用布局。

- [ ] **Step 1: 编写原型路由红色测试**

```ts
// apps/web/tests/prototypes/auto-development/route.test.ts
import { describe, expect, it } from 'vitest';

import { AutoDevelopmentPrototype } from '../../../src/prototypes/auto-development/AutoDevelopmentPrototype';
import Page, { metadata } from '../../../app/prototype/auto-development/page';

describe('auto-development prototype route', () => {
  it('exports a noindex standalone page backed by the prototype component', () => {
    expect(metadata).toMatchObject({
      title: 'AI 自动开发 SaaS 原型',
      robots: { index: false, follow: false },
    });
    expect(Page().type).toBe(AutoDevelopmentPrototype);
  });
});
```

- [ ] **Step 2: 运行测试并确认路由不存在**

Run:

```bash
pnpm --filter @open-design/web exec vitest run -c vitest.config.ts tests/prototypes/auto-development/route.test.ts
```

Expected: FAIL，错误包含 `Cannot find module '../../../app/prototype/auto-development/page'`。

- [ ] **Step 3: 创建 noindex 静态原型路由**

```tsx
// apps/web/app/prototype/auto-development/page.tsx
import type { Metadata } from 'next';

import { AutoDevelopmentPrototype } from '../../../src/prototypes/auto-development/AutoDevelopmentPrototype';

export const metadata: Metadata = {
  title: 'AI 自动开发 SaaS 原型',
  description: 'Workspace、统一任务、Task Studio、Knowledge、Skills 与自动触发的可点击产品原型。',
  robots: { index: false, follow: false },
};

export default function Page() {
  return <AutoDevelopmentPrototype />;
}
```

- [ ] **Step 4: 增加响应式与 reduced-motion 样式**

```css
/* append to AutoDevelopmentPrototype.module.css */
@media (max-width: 1100px) {
  .taskHeader, .taskRow { grid-template-columns: 64px minmax(210px, 1fr) 100px 120px; }
  .taskHeader span:nth-child(n + 5), .taskRow span:nth-child(n + 5) { display: none; }
  .studioGrid { grid-template-columns: 170px minmax(360px, 1fr); }
  .artifactRail { display: none; }
}

@media (max-width: 760px) {
  .page { display: block; }
  .sidebar { position: sticky; top: 0; z-index: 5; padding: 10px 12px; border-right: 0; border-bottom: 1px solid var(--border); flex-direction: row; align-items: center; overflow-x: auto; }
  .sidebar nav { display: flex; }
  .sidebar nav button { width: auto; white-space: nowrap; }
  .sidebarNote { display: none; }
  .content { padding: 20px 14px; }
  .contentHeader { align-items: center; }
  .metrics, .resourceGrid, .skillGrid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .taskHeader { display: none; }
  .taskRow { grid-template-columns: 58px minmax(180px, 1fr) 96px; }
  .taskRow span:nth-child(n + 4) { display: none; }
  .studio { height: auto; min-height: calc(100vh - 58px); }
  .studioHeader { grid-template-columns: auto minmax(0, 1fr); }
  .statusPill { display: none; }
  .studioGrid { display: block; }
  .progressRail { border-right: 0; border-bottom: 1px solid var(--border); }
  .progressRail > div:not(.binding), .artifactRail { display: none; }
  .chatTimeline { padding: 16px 12px; }
  .userMessage, .assistantMessage { max-width: 92%; }
}

@media (prefers-reduced-motion: reduce) {
  .taskRow { transition: none; }
}
```

- [ ] **Step 5: 运行全部 Prototype 测试**

Run:

```bash
pnpm --filter @open-design/web exec vitest run -c vitest.config.ts tests/prototypes/auto-development
```

Expected: PASS，5 个测试文件、12 个测试全部通过。

- [ ] **Step 6: 运行 Web Typecheck**

Run:

```bash
pnpm --filter @open-design/web typecheck
```

Expected: exit code 0，无 TypeScript 错误。

- [ ] **Step 7: 运行 Web Build 并验证静态路由**

Run:

```bash
pnpm --filter @open-design/web build
```

Expected: exit code 0，Next.js 输出中包含 `/prototype/auto-development`，并生成 `apps/web/out/prototype/auto-development/index.html`。

- [ ] **Step 8: 启动本地 Web 并执行可点击验收**

Run:

```bash
pnpm tools-dev run web --daemon-port 47101 --web-port 47102
```

Open: `http://localhost:47102/prototype/auto-development`

Verify in order:

1. “全部”列表同时显示需求和 Bug，“只看 Bug”只显示 `BUG-392`。
2. 新建需求后立即进入 Task Studio，首条消息等于原始提示词，第二条消息显示 Triage Skill 自动触发。
3. 返回任务列表并打开 `REQ-1042`，Artifact Dialog 能打开和关闭“交互原型 v3”。
4. 点击“确认进入开发”，聊天增加企业微信来源回答和 Spec 消息，当前 Stage 更新为 `specification`。
5. “资源与 Knowledge”展示三个代码仓库以及 `design/`、`requirements/`、`bugs/`、`prototypes/`、`progress/`。
6. “Skills”展示 `auto-development@1.3.0`、`repo@2.1.0` 和 Capability 标签。
7. “自动化”能够从“规则运行中”切换到“规则已停用”，按钮文字同步变为“启用规则”。
8. 浏览器宽度缩至 720px 时，导航横向排列，任务列表和 Task Studio 仍可操作且页面无水平溢出。

Expected: 8 项全部通过；页面不产生 `/api/*` 请求。

- [ ] **Step 9: 运行 Repository Guard**

Run:

```bash
pnpm guard
```

Expected: exit code 0，无新增 JavaScript、全局 CSS 或仓库边界违规。

- [ ] **Step 10: 提交原型路由与验证**

```bash
git add apps/web/app/prototype/auto-development/page.tsx apps/web/src/prototypes/auto-development/AutoDevelopmentPrototype.module.css apps/web/tests/prototypes/auto-development/route.test.ts
git commit -m "test(web): verify autonomous development prototype"
```

## 完成标准

- `/prototype/auto-development` 可以在静态构建与 `tools-dev` Web 中直接打开。
- 原型完全使用内存 Fixture，不依赖 Daemon、网络或外部凭据。
- Workspace、统一任务管理、Task Studio、Artifact、Knowledge 目录、Skill 与 Automation Rule 均可通过点击访问。
- 创建任务和确认原型会改变同一 Canonical Chat 的模拟状态。
- 所有 Prototype 测试、Web Typecheck、Web Build 和 `pnpm guard` 通过。
- 完成后由产品负责人体验原型并确认信息架构，再为真实 SaaS 里程碑 1 编写下一份实施计划。
