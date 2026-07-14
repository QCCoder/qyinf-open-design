---
type: 架构设计
title: Loop Agent 后端架构
description: 定义 Workspace Backlog Loop Agent 的服务边界、持久化责任和执行控制。
tags: [architecture, backend, loop-agent, worktree]
timestamp: 2026-07-12
---

# Loop Agent 后端架构

后端将 Workspace Runtime、业务状态机和 agent/代码执行隔离。API 层只负责认证、输入校验和调用服务；服务层负责授权、状态迁移、持久化与 Audit Log；执行层只能接受 Review Gate 已批准的命令。

## Workspace Resource Access

Workspace resource access 服务解析 Workspace、Workspace Member、Repository Binding、知识库、安装的 skill/plugin 和运行时设置。所有读取、agent 上下文装配和写入都以 workspace 标识与授权范围为过滤条件，拒绝跨 workspace 资源访问。

当前 SQLite 仅有 OD 的 `projects`、`conversations`、`messages`、`routines` 等表；无 `workspaces` 或 `workspace_repositories`，成员、团队和授权范围均为待补充的持久化边界。

## Git Repository Binding

Repository binding 服务创建、列出、刷新、删除并浏览代码库与知识库绑定。它支持 Git 与本地来源，保留同步/错误状态；删除本地绑定不删除用户路径，删除受管 Git 克隆可以清理其受管目录。服务在未来还需保存最小权限凭据、分支策略和执行允许范围。

## Skill/Plugin Library And Installation Persistence

skill/plugin 服务维护个人库、团队库、版本、Workspace Skill/Plugin Installation、启用状态和运行授权。当前 `skills.ts` 仅扫描全局 `SKILL.md` 并组合 agent 提示词，是过渡 discovery 能力，无 workspace 作用域与持久化安装态。目标服务须以持久化安装态选择版本，并在版本或授权变更时写入 Approval Record 与 Audit Log。

## Backlog State Transition Service

backlog 服务创建和维护 Backlog Requirement，并以显式状态机处理 `draft` 到 `closed`、`blocked` 或 `failed` 的迁移。它验证操作者、前置状态、触发来源与幂等键，向 Agent Orchestrator 发布可分析事件，并将每次迁移写入 Audit Log。

## Analysis Orchestration

Agent Orchestrator 接收 backlog 可分析事件或手动请求，装配当前 workspace 授权的仓库、知识与 Skill/Plugin Installation，运行 agent 并持久化分析产物和 Design Plan。重跑创建新版本而不覆盖已审版本；运行故障将 Backlog Requirement 标记为 `blocked` 或 `failed` 并保存证据。

现有 daemon 的 run-based agent transport（`/api/runs`、`/api/chat`，SSE）可继续承担交互式 agent transport，但不能把 run/chat/message 当作 Backlog Requirement、Design Plan 或审批记录的替代模型。

## Review Gate Service

Review Gate 服务对 Design Plan 版本创建 Approval Record，执行审批权限和状态校验，并原子地把需求推进到 `approved_for_execution` 或返回设计调整。它是唯一能向 execution/worktree 服务发放执行许可的边界；未批准、拒绝、过期或已冻结版本一律不能创建 Execution Task、Worktree 或修改代码。

## Execution/Worktree Service

execution 服务从已批准的 Design Plan 创建 Execution Task，解析允许的 Repository Binding 和基线 revision，并创建隔离 Worktree。它运行 agent、命令与验证，收集 diff、日志、测试结果和阻塞/失败证据。默认交付本地 worktree diff、验证结果和总结；PR/MR 是在结果审查后显式调用的可选动作。

## Proposal/Versioning Service

proposal 服务从 Backlog Requirement、Design Plan 或 Execution Task 生成 Loop Proposal，并为知识库和 skill/plugin 目标建立待审变更。批准应用后，它写入授权目标和版本关系；拒绝或要求调整保留原建议、证据和决定，而不丢失可追溯性。

## Audit Log

Audit log 服务以追加式事件记录关键用户与系统行为。每一条记录包含 workspace、主体、对象、事件、时间、前后状态和必要上下文；审计写入应与关键状态迁移同一事务或有可恢复的投递机制。

## OD Compatibility

兼容服务只为历史 OD project、artifact 和隐藏入口提供读取、迁移或映射。它可将历史 plugins 映射到 Skill/Plugin、将 automations/tasks 的历史记录关联到 Agent Orchestrator 的运行历史，但不会让兼容对象绕过 Backlog Requirement、Review Gate、Execution Task 或 Worktree 的当前控制链。
