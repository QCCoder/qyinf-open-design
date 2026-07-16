---
type: 数据模型
title: Loop Agent 数据模型
description: 定义 Workspace Backlog Loop Agent 的当前领域对象、关系和历史 OD 兼容边界。
tags: [architecture, data-model, loop-agent, workspace, backlog]
timestamp: 2026-07-12
---

# Loop Agent 数据模型

本文档描述架构层的数据对象。字段和存储实现可以演进，但对象关系、访问边界和状态责任应保持一致。

## User / Team

- `User` 表示登录主体，拥有个人偏好、个人 skill/plugin 库以及创建记录。
- `Team` 表示共享资源的归属主体；第一版以 owner/member 关系支持协作，不引入复杂 RBAC。
- 用户和团队通过 Workspace Member 获得 workspace 内的资源访问与审批资格。

## Workspace

`Workspace` 是长期的产品线级上下文容器，关联代码仓库、知识库、Backlog Requirement、已安装 skill/plugin、Execution Task、Worktree 和 Loop Proposal。它是运行时资源访问、审查记录和审计的主边界。

当前未实现 Workspace 持久化。目标模型至少持久化标识、名称、存储路径和创建时间，并补充归属 User/Team、状态和配置引用。

## Workspace Member

`WorkspaceMember` 连接 User、Team（可选）与 Workspace，记录成员身份、加入时间及 owner/member 等协作角色。涉及资源授权、设计批准和 proposal 应用的操作必须能回溯到该成员关系。

## Repository Binding

`RepositoryBinding` 连接 Workspace 与一个代码库或知识库来源，记录类型、Git 或本地来源、授权范围、本地工作根、同步状态、错误信息和最近同步时间。

- 一个 workspace 可以绑定多个代码仓库。
- 一个 workspace 最多绑定一个当前知识库来源。
- 当前未实现 Repository Binding 持久化。目标以新表为持久化起点：本地来源只引用用户拥有的路径，Git 来源可以克隆和刷新。

## Skill/Plugin Library Item

`SkillPluginLibraryItem` 是统一的 skill/plugin 定义与版本容器，归属个人库或团队库。它可包含流程规则、提示词、工具配置、触发条件、检查清单和版本元数据，但定义本身不授予 workspace 资源权限。

## Workspace Skill/Plugin Installation

`WorkspaceSkillPluginInstallation` 将一个确定版本的 Skill/Plugin Library Item 安装到 Workspace，保存启用状态、运行配置、授权资源范围、安装人和变更记录。运行时只解析当前 workspace 的有效安装态。

当前 `skills.ts` 仅做全局 `SKILL.md` 文件系统扫描并在 agent 运行前组合提示词，无 workspace 作用域、无安装态与版本持久化；该扫描行为是过渡实现，不替代安装态、版本和授权的持久化模型。

## Backlog Requirement

`BacklogRequirement` 是当前主触发对象，归属一个 Workspace，记录需求内容、来源、优先级、触发模式、当前状态、创建人和关闭/归档信息。状态流至少覆盖 `draft`、`queued_for_analysis`、`analyzing`、`design_ready`、`approved_for_execution`、`executing`、`delivered`、`closed`、`blocked` 与 `failed`。

它可以关联多个分析尝试，但只有通过 Review Gate 的有效 Design Plan 可以进入执行。

## Design Plan

`DesignPlan` 保存 Agent Orchestrator 为 Backlog Requirement 生成的需求设计与实施计划，包括范围、依赖、风险、验收方式、版本、生成来源和修订关系。一个需求可因重跑或审查意见产生多个版本；执行只引用被批准的版本。

## Execution Task

`ExecutionTask` 表示对一个已批准 Design Plan 的受控执行尝试，关联 Backlog Requirement、执行 agent、开始/结束时间、状态、验证结果、交付摘要和可选 PR/MR 信息。它不代表通用聊天会话，也不应在批准前创建。Phase 2 P2.1 已持久化：`execution_tasks`、`execution_repository_runs`、`execution_validation_runs`、`execution_events`（见 `apps/daemon/src/loop/persistence.ts`）；执行状态以这些表为准，不以 `/api/runs` 为模型。

## Worktree

`Worktree` 是 Execution Task 使用的隔离代码修改环境，关联 Repository Binding、基线 revision、路径或远端引用、创建时间、清理状态和最终 diff。一个任务可因多仓库或重试关联多个 worktree；所有创建与代码修改都必须晚于 Review Gate 批准记录。

## Loop Proposal

`LoopProposal` 记录从分析、审查或执行经验提炼出的改进建议，类型为知识库建议或 skill/plugin 建议。它关联来源 Backlog Requirement、Design Plan、Execution Task 和证据，并保存目标 workspace、目标库、建议版本、审查状态和应用结果。

## Approval Record

`ApprovalRecord` 是人工审查的不可变决定记录，可关联 Design Plan、Loop Proposal 或关键 workspace 安装变更。它至少保存决定（批准、要求调整、拒绝）、审查人、时间、意见和被审对象的版本；Design Plan 的批准是创建 Worktree 的必要条件。

## Audit Log

`AuditLog` 记录跨对象的安全与流程事件，包括成员和资源授权变化、backlog 状态迁移、分析启动、Review Gate 决定、worktree 创建、代码交付、proposal 应用和失败原因。日志应保存操作者或系统主体、时间、workspace、对象类型、对象标识、事件类型和可检索上下文。

## Historical OD Compatibility

OD 的 project 和 artifact 记录可以继续保留为历史兼容对象，用于迁移、查询和追溯；它们不替代 Backlog Requirement 作为当前触发模型。旧 tasks、automations、plugins、integrations 和 design systems 的数据仅通过兼容映射或新对象的归位语义接入，不能重新定义当前 Workspace Backlog Loop Agent 的主关系。

## 关系摘要

```text
User / Team --< Workspace Member >-- Workspace
Workspace --< Repository Binding
Workspace --< Workspace Skill/Plugin Installation >-- Skill/Plugin Library Item
Workspace --< Backlog Requirement --< Design Plan --< Approval Record
Design Plan (approved) --< Execution Task --< Worktree
Backlog Requirement / Design Plan / Execution Task --< Loop Proposal --< Approval Record
Workspace --< Audit Log
```
