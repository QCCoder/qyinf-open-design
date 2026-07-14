---
type: 架构设计
title: Loop Agent 前端架构
description: 定义 Workspace Backlog Loop Agent 的前端路由、页面组织和 OD 兼容策略。
tags: [architecture, frontend, loop-agent, workspace]
timestamp: 2026-07-12
---

# Loop Agent 前端架构

前端以 Workspace 为一级上下文，围绕 Backlog Requirement 的分析、Review Gate 和交付闭环组织页面。路由应将当前实现、目标主线和 OD 兼容入口分开标注，避免历史页面重新成为产品入口。

## 页面组织

### Workspace Home

`/workspaces` 负责选择或创建 Workspace，`/workspaces/:workspaceId` 负责该 workspace 的资源总览。当前 web 仍为 OD 的 projects/onboarding/chat 页面，尚无 `/workspaces` 路由；目标首页应汇总 backlog、待审 Design Plan、进行中的 Execution Task、Worktree 和待处理 Loop Proposal。

### Workspace Backlog

`/workspaces/:workspaceId/backlog` 提供 Backlog Requirement 列表、创建/导入、过滤、状态和自动/手动触发控制。详情路由应稳定承载需求上下文及其分析、Design Plan、Review Gate、Execution Task 和 Loop Proposal 的关联历史。

### Requirement Design Review

`/workspaces/:workspaceId/backlog/:requirementId/review` 展示一个或多个 Design Plan 版本、范围、依赖、风险、验收方式和 Approval Record。批准、要求调整与拒绝必须通过后端 Review Gate；未批准状态不显示可用的创建 Worktree 或修改代码操作。

### Execution Detail

`/workspaces/:workspaceId/executions/:executionTaskId` 展示 Execution Task 的执行状态、关联的已批准 Design Plan、Worktree、实时日志、验证结果、diff、阻塞原因和显式 PR/MR 动作。聊天可作为辅助协作界面，但不取代执行对象详情。

### Loop Proposal Review

`/workspaces/:workspaceId/proposals/:proposalId` 展示 Loop Proposal 的来源证据、知识库或 Skill/Plugin 目标、版本影响与审查记录。应用、要求调整和拒绝应保持为清晰的人工决定，而不是自动写入。

### Skill/Plugin Library And Workspace Installation

个人库与团队库页面管理 Skill/Plugin Library Item 及版本；`/workspaces/:workspaceId/skills` 管理 Workspace Skill/Plugin Installation、启用状态、运行配置和授权资源。当前 web 仅消费全局 `/api/skills` 扫描结果，无 workspace 作用域安装态；安装态持久化完成前，扫描结果应标为过渡能力，而非最终产品模型。

### Settings And Integrations

账户、运行时、模型/provider、MCP、integrations 和 workspace 共享配置进入 settings 路由。敏感配置的展示和编辑由当前用户与 workspace 权限决定；integration 不单独恢复为主导航一级入口。

### OD Hidden First-Layer Route Compatibility

历史 OD 的 onboarding、projects、tasks、automations、plugins、integrations 和 design-systems 路由如仍需保留，只能作为隐藏的重定向、只读详情、迁移落点或兼容入口。它们不得出现在主导航，也不得以 project 取代 Backlog Requirement 的主流程。

## 导航与路由责任

目标壳层可由 `EntryNavRail.tsx` 承载 workspace 范围内的主导航，由 `EntryView` 根据选中入口渲染面板或详情区域；若采用文件路由，则这些名称可作为壳层组件，而不是要求替换现有 Next.js App Router。路由守卫应先确认会话，再确认 Workspace Member 访问权限，最后加载对象；对象 URL 必须同时受 workspace 归属验证。

主导航优先级为 Workspace Home、Workspace Backlog、设计审查队列、Execution Task、Loop Proposal、Skill/Plugin、Settings。Review Gate 之前，前端不得提供可触发 Worktree 创建或代码修改的操作；Agent Orchestrator 的自动分析状态只能显示为进度与待审结果。

## 状态与数据获取

- Workspace 上下文作为路由数据的共同前提，并在切换时清除前一 workspace 的缓存与选择态。
- Backlog Requirement、Design Plan、Execution Task、Worktree 和 Loop Proposal 以服务端状态为准；前端不自行推导批准或执行状态。
- 长运行的 Agent Orchestrator、执行和验证可使用事件流或轮询更新，但所有状态迁移都应在刷新后以服务端审计结果确认。
- 当前 web 使用 Next.js App Router，并将 `/api/*` 重写到 daemon；新页面沿用该边界，避免浏览器直接访问本地仓库或 agent runtime。
