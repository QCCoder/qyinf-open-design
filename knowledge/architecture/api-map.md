---
type: API 映射
title: Loop Agent API 映射
description: 按当前产品模块标注已实现、兼容、计划和移除的 API 边界。
tags: [architecture, api, loop-agent, workspace]
timestamp: 2026-07-12
---

# Loop Agent API 映射

本表是架构层的接口事实与目标边界。`current` 表示 daemon 已实现的路由；`planned` 表示为当前 Loop Agent 主线预留的接口契约；`compatibility` 只服务 OD 历史读取或迁移；`removed` 表示不应恢复为当前主线接口。当前 daemon 无会话认证，仅以 loopback 网络边界保护；已实现的有 `/api/agents`、`/api/runs`、`/api/chat`，而 `/api/workspaces/*`、`/api/chats/*` 尚未实现。

## Account & Entry

| 状态 | 方法与路径 | 责任 |
|---|---|---|
| planned | `POST /api/auth/login` | 创建当前会话。 |
| planned | `POST /api/auth/logout` | 销毁当前会话。 |
| planned | `GET /api/auth/me` | 返回当前会话主体或空主体。 |
| planned | `GET /api/account`、`PATCH /api/account` | 账户资料和个人运行偏好。 |

## Workspace

| 状态 | 方法与路径 | 责任 |
|---|---|---|
| planned | `POST /api/workspaces` | 创建 workspace。 |
| planned | `GET /api/workspaces` | 列出可见 workspace。 |
| planned | `GET /api/workspaces/:workspaceId` | 读取 workspace。 |
| planned | `GET/POST/PATCH /api/workspaces/:workspaceId/members` | 管理 Workspace Member 与协作角色。 |
| planned | `GET /api/workspaces/:workspaceId/overview` | 汇总 backlog、待审 Design Plan、Execution Task、Worktree 和 Loop Proposal。 |

## Repository Binding

| 状态 | 方法与路径 | 责任 |
|---|---|---|
| planned | `POST /api/workspaces/:workspaceId/repos` | 绑定 Git 或本地代码/知识库来源。 |
| planned | `GET /api/workspaces/:workspaceId/repos` | 列出 Repository Binding。 |
| planned | `POST /api/workspaces/:workspaceId/repos/:repositoryId/refresh` | 刷新 Git 绑定。 |
| planned | `DELETE /api/workspaces/:workspaceId/repos/:repositoryId` | 移除绑定。 |
| planned | `GET /api/workspaces/:workspaceId/repos/:repositoryId/files` | 浏览受绑定根目录约束的文件树。 |
| current | `PATCH /api/workspaces/:workspaceId/repos/:repositoryId` | 更新执行配置 baseBranch/pushRemote（P2.1）。 |

## Skill/Plugin

| 状态 | 方法与路径 | 责任 |
|---|---|---|
| current | `GET /api/skills` | 返回全局可发现的 `SKILL.md` 摘要（无 workspace 作用域，过渡能力）。 |
| planned | `GET /api/workspaces/:workspaceId/skills` | 返回 workspace 安装态 skill/plugin 摘要。 |
| planned | `GET/POST /api/skill-plugins` | 管理个人 Skill/Plugin Library Item。 |
| planned | `GET/POST /api/teams/:teamId/skill-plugins` | 管理团队库及版本。 |
| planned | `GET/PUT /api/workspaces/:workspaceId/skill-installations` | 读取或变更 Workspace Skill/Plugin Installation。 |
| planned | `POST /api/workspaces/:workspaceId/skill-installations/:installationId/review` | 审查关键安装或运行授权变更。 |

## Backlog

| 状态 | 方法与路径 | 责任 |
|---|---|---|
| planned | `GET/POST /api/workspaces/:workspaceId/backlog` | 列出或创建 Backlog Requirement。 |
| planned | `GET/PATCH /api/workspaces/:workspaceId/backlog/:requirementId` | 读取或维护需求内容、优先级和状态。 |
| planned | `POST /api/workspaces/:workspaceId/backlog/:requirementId/analyze` | 手动请求 Agent Orchestrator 分析。 |
| planned | `POST /api/workspaces/:workspaceId/backlog/:requirementId/pause` | 暂停自动推进。 |
| planned | `POST /api/workspaces/:workspaceId/backlog/:requirementId/retry` | 创建新的分析尝试或恢复可重试状态。 |

## Design Review

| 状态 | 方法与路径 | 责任 |
|---|---|---|
| planned | `GET /api/workspaces/:workspaceId/backlog/:requirementId/design-plans` | 列出 Design Plan 版本。 |
| planned | `GET /api/workspaces/:workspaceId/design-plans/:designPlanId` | 读取 Design Plan 与证据。 |
| planned | `POST /api/workspaces/:workspaceId/design-plans/:designPlanId/review` | 通过 Review Gate 记录批准、调整或拒绝。 |
| planned | `GET /api/workspaces/:workspaceId/design-plans/:designPlanId/approvals` | 读取 Approval Record。 |

## Execution

| 状态 | 方法与路径 | 责任 |
|---|---|---|
| current | `POST /api/workspaces/:workspaceId/design-plans/:designPlanId/executions` | 仅在 Review Gate 批准后创建并同步执行 Execution Task（P2.1）。 |
| current | `GET /api/workspaces/:workspaceId/executions` | 列出 workspace 的 Execution Task（P2.1）。 |
| current | `GET /api/workspaces/:workspaceId/executions/:executionTaskId` | 读取 Execution Task、repo runs、validation runs、events（P2.1）。 |
| planned | `GET /api/workspaces/:workspaceId/executions/:executionTaskId/events` | 订阅执行与验证事件。 |
| planned | `GET /api/workspaces/:workspaceId/executions/:executionTaskId/worktrees` | 列出关联 Worktree。 |
| planned | `POST /api/workspaces/:workspaceId/executions/:executionTaskId/pull-request` | 在用户显式请求后创建 PR/MR。 |
| current | `GET /api/agents`、`POST /api/runs`、`GET /api/runs/:runId`、`GET /api/runs/:runId/events`、`POST /api/chat` | 当前 run-based agent/chat transport；不等同于受 Review Gate 控制的执行接口。 |

## Loop Proposal

| 状态 | 方法与路径 | 责任 |
|---|---|---|
| planned | `GET/POST /api/workspaces/:workspaceId/proposals` | 列出或创建 Loop Proposal。 |
| planned | `GET /api/workspaces/:workspaceId/proposals/:proposalId` | 读取 proposal、来源 Backlog Requirement / Design Plan / Execution Task 和证据。 |
| planned | `POST /api/workspaces/:workspaceId/proposals/:proposalId/review` | 记录批准、调整或拒绝。 |
| planned | `POST /api/workspaces/:workspaceId/proposals/:proposalId/apply` | 将已批准 proposal 应用到知识库或 Skill/Plugin 新版本。 |

## Settings

| 状态 | 方法与路径 | 责任 |
|---|---|---|
| planned | `GET/PATCH /api/settings/runtime` | 个人运行时、模型/provider 和 MCP 设置。 |
| planned | `GET/PATCH /api/workspaces/:workspaceId/settings` | workspace 共享运行配置和 integrations。 |
| planned | `GET/POST/DELETE /api/workspaces/:workspaceId/integrations` | 管理在 workspace 授权范围内可用的 integrations。 |

## Compatibility

| 状态 | 方法与路径 | 责任 |
|---|---|---|
| compatibility | `GET /api/compat/od/projects/:projectId` | 读取或映射历史 OD project；不创建 Backlog Requirement 的替代路径。 |
| compatibility | `GET /api/compat/od/artifacts/:artifactId` | 读取历史 artifact 以便追溯。 |
| compatibility | `POST /api/compat/od/import` | 受控导入历史记录并写入审计。 |
| removed | `/api/projects` 作为当前主线的创建或触发接口 | project 不再是当前产品主触发对象。 |
| removed | 独立 `/api/automations`、`/api/plugins`、`/api/integrations` 主线入口 | 这些能力已归位到 Backlog、Skill/Plugin 或 Settings；历史读取仅走 compatibility。 |
