---
type: 架构设计
title: Loop Agent 系统设计
description: 描述 Workspace Backlog Loop Agent 的运行时边界、关键控制点与 OD 历史兼容层。
tags: [architecture, system-design, loop-agent, review-gate]
timestamp: 2026-07-12
---

# Loop Agent 系统设计

系统以 Workspace 为长期上下文与授权边界，以 Backlog Requirement 为主触发对象。Agent 产生可审查的 Design Plan，Review Gate 批准后才允许 Execution Task 在受控 Worktree 中修改代码；执行经验再以 Loop Proposal 回写为人工可审查的改进建议。

## 边界

### Workbench UI

Workbench UI 提供 workspace 内的 backlog、设计审查、执行结果、Loop Proposal、skill/plugin 安装与设置入口。它展示当前对象状态并提交用户操作，不直接绕过后端服务改变资源、创建 Worktree 或应用 proposal。

### Workspace Runtime

Workspace Runtime 解析当前 workspace 的成员资格、Repository Binding、知识库、已安装 skill/plugin、运行配置和本地存储根。所有 agent、文件访问和执行操作都必须在此边界内取得授权资源，不可把一个 workspace 的上下文泄漏给另一个 workspace。

### Agent Orchestrator

Agent Orchestrator 订阅或轮询 Backlog Requirement 的可分析状态，选择当前 workspace 已安装且授权的 skill/plugin，读取允许的仓库与知识上下文，并生成需求分析和 Design Plan。它需要支持自动触发、暂停、手动触发、重跑和指定能力，但不得把分析结果直接当作执行许可。

Agent Orchestrator 可以响应 backlog 状态变化并创建执行任务，但 Review Gate 通过前不得创建 worktree 或修改代码。

### Review Gate

Review Gate 是 Design Plan 到 Execution Task 的硬性控制边界。它验证审批主体、被审版本、决定和审查意见，写入 Approval Record，并只在明确批准后开放创建 Worktree 与代码修改的命令权限。要求调整、拒绝、冻结或失效的版本均不能进入执行。

### Knowledge And Skill Versioning

该边界维护 skill/plugin 库定义、版本、workspace 安装态、运行配置和知识库更新候选。Loop Proposal 只能产生待审版本或待应用的知识变更；应用动作必须记录来源、审查决定、目标版本和结果，且遵循 workspace 授权。

### Audit Log

Audit Log 接收跨边界的安全与流程事件：资源绑定、安装变更、backlog 状态迁移、分析、Review Gate 决定、Execution Task、Worktree、验证、交付和 Loop Proposal 应用。审计记录独立于展示层，用于追溯和故障分析。

### OD Compatibility Layer

OD Compatibility Layer 只处理旧 project、artifact 与被隐藏入口的读取、迁移或语义映射。它可以将 automations/tasks 的历史运行概念映射到新触发和复盘语义，将 plugins 映射到 Skill/Plugin，将 integrations 映射到 Settings 或运行配置；它不能成为当前主导航、主触发或绕过 Review Gate 的路径。

## 运行序列

1. 用户或导入流程在 Workspace 创建 Backlog Requirement。
2. Agent Orchestrator 在 Workspace Runtime 授权范围内生成 Design Plan。
3. Review Gate 将人工决定写入 Approval Record，并更新需求状态。
4. 仅获批 Design Plan 可以创建 Execution Task 和 Worktree，随后执行、验证并交付 diff。
5. 系统将可复用经验整理为 Loop Proposal，经审查后写入知识库或 Skill/Plugin 的新版本。

## 当前实现与目标

当前代码基线为 `qyinf-open-design` 的 `main` 分支（OD 上游）。已实现：全局 `SKILL.md` 扫描与提示词组合、agent CLI 检测、基于 run 的 agent/chat 流（`/api/runs`、`/api/chat`，SSE），以及 OD 的 `projects`、`conversations`、`messages`、`routines` 等数据表。尚未实现：会话认证与 user/team/member、Workspace、Repository Binding、skill/plugin 安装态与版本、Backlog Requirement、Design Plan、Review Gate、Execution Task、Worktree、Loop Proposal 和完整审计。`codex/od-workbench-phase1` 分支曾实现 `wb_*` 原语，已随 main 重置丢弃，不作为当前基线。以上所有 Loop Agent 原语均以本设计为准，待按阶段实现，且不应被现有 run/chat 模型替代。
