---
type: 产品总览
title: Workspace Backlog Loop Agent 产品总览
description: 描述面向日常开发 agent 的产品定位、核心路径、边界和阶段范围。
tags:
  - product
  - loop-agent
  - workspace
  - backlog
timestamp: 2026-07-12
---

# Workspace Backlog Loop Agent 产品总览

## 产品定位

Workspace Backlog Loop Agent 是面向多产品线日常开发的 AI 工作台。它把 workspace、Git 仓库、知识库、skill/plugin、需求 backlog、人工审查、worktree 执行和 Loop 自我迭代组织成一个可持续演进的开发闭环。

第一阶段的重点不是恢复 OD 的旧第一层入口，而是先让知识库和产品主路径统一到 workspace backlog 驱动的开发 agent。

## 目标用户

- 产品线负责人：需要维护需求池、确认设计计划，并让 agent 持续理解真实项目。
- 工程负责人：需要控制代码执行边界、审查 diff、沉淀团队工程约定。
- 开发协作者：需要在 workspace 中查看需求、设计、执行结果和知识库更新建议。
- 内部流程维护者：需要编写和复用 skill/plugin，让开发流程随项目经验持续改进。

## 核心价值

- 用 workspace 承载产品线级上下文和权限边界。
- 用 Git repository binding 导入真实代码和知识库。
- 用 workspace backlog 承载持续需求池和自动触发入口。
- 用 skill/plugin 统一表达流程能力和工具能力。
- 用 design review gate 防止 agent 在未确认计划前修改代码。
- 用 worktree 隔离代码执行风险。
- 用 Loop proposal 让知识库和 skill/plugin 在人工审查后持续变好。

## 第一阶段核心路径

1. 用户登录并进入 workspace。
2. 用户通过 Git 绑定代码库和知识库。
3. 用户安装或创建 workspace 可用的 skill/plugin。
4. 用户在 workspace backlog 中新建需求。
5. 系统默认自动分析需求，产出需求设计和实施计划。
6. 人工确认设计和计划。
7. 确认后进入后续 worktree 执行阶段；Phase 1 可以先停在确认闭环。

## 当前不做范围

- 不恢复 OD 旧第一层入口作为主导航。
- 不把 project 作为新产品的主触发对象。
- 不允许未确认设计计划就修改代码。
- 不让 Loop proposal 无人审查直接应用。
- 不做复杂 RBAC。
- 不做管理员强删机制。

## 模块地图

- 账号与进入：见 `/product/modules/account-welcome.md`
- 工作区：见 `/product/modules/workspace.md`
- 仓库绑定：见 `/product/modules/repository-binding.md`
- Skill/Plugin：见 `/product/modules/skills.md`
- Backlog：见 `/product/modules/backlog.md`
- 设计审查：见 `/product/modules/design-review.md`
- 执行：见 `/product/modules/execution.md`
- Loop Proposal：见 `/product/modules/loop-proposal.md`
- 设置：见 `/product/modules/settings.md`
- 兼容与清理：见 `/product/modules/cleanup.md`

## 架构参考

- 数据模型：`/architecture/data-model.md`
- API 映射：`/architecture/api-map.md`
- 前端架构：`/architecture/frontend-arch.md`
- 后端架构：`/architecture/backend-arch.md`
- 系统设计：`/architecture/system-design.md`
