---
type: 决策记录
title: Phase 1 范围与取舍决策
description: 记录 Phase 1 Workspace Backlog Design Loop 的实现基线、范围边界、复用取舍和后置项。
tags: [cxin, loop-agent, phase-1, decisions, scope]
timestamp: 2026-07-12T00:00:00+08:00
---

# Phase 1 范围与取舍决策

本文记录 Phase 1 Workspace Backlog Design Loop 的阶段取舍。产品与架构目标以 [当前决策](/decisions/workspace-backlog-loop-current-decisions.md) 为准；本文只界定 Phase 1 这一刀切到哪里、复用什么、后置什么。详细设计见 `docs/superpowers/specs/2026-07-12-phase1-workspace-backlog-design-loop-design.md`。

## 基线

- 代码基线为 `qyinf-open-design` 的 `main` 分支（OD 上游）。`codex/od-workbench-phase1` 分支的 `wb_*` 原语已随重置丢弃，不作为基线、不迁移。
- 复用 main 上已实现能力：`skills.ts`（全局 `SKILL.md` 扫描/解析/导入/服务）、agent CLI 检测（`runtimes/`）、基于 run 的 agent/chat transport（`/api/runs`、`/api/chat`）。

## 范围（核心 = 完整设计闭环 − 用户体系）

Phase 1 实现：workspace、repository binding、skill/plugin 库与安装态、backlog requirement、agent 自动分析、Design Plan、Review Gate / Approval Record、Audit Log。

## 右边界

- Phase 1 停在审批闭环：需求状态到达 `approved_for_execution` 即结束。
- 不创建 worktree、不修改代码、不交付 diff、不创建 PR/MR（均为 Phase 2）。
- Review Gate 不可绕过：非 approved 版本（superseded / rejected / changes_requested）永远无法让需求到达 `approved_for_execution`。

## 后置项（不在 Phase 1）

- **用户体系后置到 Phase 4**：Phase 1 不建 users 表、不做 session、不提供 `/api/auth/*`；保护沿用 OD loopback 网络边界。`approval_records.decider` 与 `audit_log.actor` 暂填 `"local"`，表预留可空 user FK，等用户体系落地时回补。
  - 这不推翻"多用户第一版 owner/member"目标决策，只界定其属于多用户第一版（Phase 4），而非 Phase 1。
- Loop Proposal（Phase 3）；Team / 多用户 / membership / 团队库 / RBAC / 管理员强删（Phase 4）；Git 凭据 vault（后续）。

## Skill/Plugin 取舍

- 复用 `skills.ts`：`SKILL.md` 作为 skill/plugin 的内容真源（扫描/解析/导入/服务）；DB 只新建库 / 版本 / 安装 / 授权元数据表。
- **不碰 OD plugins 子系统**（`installed_plugins` / marketplaces / snapshots 偏设计流、无 workspace 作用域，形状不符）。
- `SKILL.md` frontmatter 继承 `name` / `description` / body 核心，弃用 OD 的 `od.*` 设计字段，新增 dev-loop 字段（流程规则 / 提示词 / 触发条件 / 检查清单 / 工具与授权）。

## 实现路径

- Path A：新建模块化 Loop 域（`registerLoop*Routes` registrar + `migrate<Domain>` 子迁移），与 OD 代码并行；OD 旧对象冻结为兼容层（只读、从主导航隐藏），不迁移不嵌套。
- agent 自动分析复用 run-based transport；Design Plan 是从 run 派生的结构化持久产物，不替代 run/chat/message 模型。

## 相关真源

- [Workspace Backlog Loop Agent 当前决策](/decisions/workspace-backlog-loop-current-decisions.md)
- [Loop Agent 路线图](/progress/roadmap.md)
- [Loop Agent 当前状态](/progress/current-status.md)
- 详细设计：`docs/superpowers/specs/2026-07-12-phase1-workspace-backlog-design-loop-design.md`
