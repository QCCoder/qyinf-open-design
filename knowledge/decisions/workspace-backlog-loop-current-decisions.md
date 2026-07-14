---
type: 决策记录
title: Workspace Backlog Loop Agent 当前决策
description: 记录当前产品从 OD-first Workbench 转向 Workspace Backlog Loop Agent 后仍然有效的产品和架构决策。
tags: [cxin, loop-agent, workspace, backlog, decisions]
timestamp: 2026-07-12T00:00:00+08:00
---

# Workspace Backlog Loop Agent 当前决策

本文档是当前产品方向的决策真源。旧 Workbench 决策只作为历史背景，不覆盖本文。

## 产品主轴

- 当前产品是 Workspace Backlog Loop Agent，面向多产品线的日常开发 agent。
- Workspace 是长期上下文容器，承载代码库、知识库、backlog、skill/plugin 安装态、执行记录和 Loop proposal。
- Workspace backlog requirement 是主触发对象；project 不再作为当前产品主触发对象。
- 用户流程以登录、创建 workspace、Git 导入代码和知识库、配置 skill/plugin、新建需求、自动分析、人审设计计划、worktree 执行为主线。

## Skill/Plugin

- skill 和 plugin 是同一个产品概念。
- skill/plugin 可以包含流程规则、提示词、工具使用方式、触发条件、检查清单和能力配置。
- skill/plugin 支持个人库、团队库和 workspace 安装态。
- skill/plugin 定义可以跨 workspace 复用；运行时只能访问当前 workspace 已授权资源。

## 审查与执行

- 新需求默认自动分析，也必须支持暂停、手动触发、重跑和指定 skill/plugin。
- Agent 产出需求设计和实施计划后，必须人工确认才能创建 worktree 或修改代码。
- 代码执行默认交付本地 worktree diff、测试结果和总结；PR/MR 创建是显式可选动作。
- 多用户第一版使用 owner/member 加关键审批记录，不引入复杂 RBAC。
- 用户创建对象遵循创建人删除原则；进入分析、审批或执行后的对象以关闭、归档或冻结替代物理删除。

## Loop 自我迭代

- Loop 自我迭代只生成可审查 proposal，不允许无人审查直接应用。
- Knowledge proposal 写入 workspace 授权知识库。
- Skill/plugin proposal 写入所属个人库或团队库的新版本。
- Proposal 必须保留来源任务、审查记录和应用结果。

## OD 能力归位

- OD 旧第一层入口继续从主导航隐藏，不作为当前主路径恢复。
- `tasks` / `automations` 作为自动触发、运行历史、复盘和 proposal 的概念基础保留。
- `plugins` 归位为统一 skill/plugin 库与 workspace 安装态。
- `integrations` 归位到 settings 或 skill/plugin 运行配置。
- `design-systems` 条件保留为 workspace 资产、设计知识或 skill/plugin 资源。
- `projects` 只保留历史 OD project 和 artifact 兼容能力。
- `onboarding` 只保留账号和运行环境设置价值，不作为第一层 welcome 主路径。

## 知识库规则

- `knowledge/` 保持 product、architecture、decisions、progress 四层真源结构。
- `knowledge/scripts/` 存放知识库检查脚本；`knowledge/index.md` 是根入口；`knowledge/log.md` 是更新日志。
- 产品层只写产品行为和边界，不写 API、表名、组件名或实现细节。
- 架构层记录数据模型、系统边界、API 映射和代码级事实。
- 进度层只记录当前状态、执行计划、路线图和开发计划登记。

## 相关真源

- [产品总览](/product/overview.md)
- [产品模块树](/product/module-tree.md)
- [数据模型](/architecture/data-model.md)
- [系统设计](/architecture/system-design.md)
- [当前状态](/progress/current-status.md)
- [路线图](/progress/roadmap.md)
