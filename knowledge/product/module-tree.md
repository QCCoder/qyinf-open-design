---
type: 产品模块树
title: Workspace Backlog Loop Agent 产品模块树
description: 定义当前产品模块、子功能和对应模块文档。
tags: [cxin, loop-agent, workspace, backlog, product, modules]
timestamp: 2026-07-12T00:00:00+08:00
---

# 产品模块树

本文档是产品功能讨论的总入口。一级节点对应模块文档，二级节点对应模块文档里的章节。

```text
Workspace Backlog Loop Agent
├── Account & Entry
│   ├── Login
│   ├── Session Guard
│   ├── User Center
│   └── Runtime Setup
├── Workspace
│   ├── Workspace Home
│   ├── Personal / Team Context
│   ├── Members
│   └── Permissions
├── Repository Binding
│   ├── Code Repositories
│   ├── Knowledge Repositories
│   ├── Git Import
│   └── Sync Status
├── Skill/Plugin
│   ├── Personal Library
│   ├── Team Library
│   ├── Workspace Installation
│   └── Versioning
├── Backlog
│   ├── Requirement List
│   ├── Auto Trigger
│   ├── Manual Control
│   └── Requirement Status
├── Design Review
│   ├── Requirement Design
│   ├── Implementation Plan
│   ├── Human Approval
│   └── Approval Records
├── Execution
│   ├── Execution Task
│   ├── Worktree
│   ├── Verification
│   └── Diff / PR
├── Loop Proposal
│   ├── Knowledge Proposal
│   ├── Skill/Plugin Proposal
│   ├── Review
│   └── Apply
├── Settings
│   ├── Account
│   ├── Runtime
│   ├── Model / Provider
│   ├── MCP
│   └── Integrations
└── Compatibility & Cleanup
    ├── OD Hidden Entry Points
    ├── OD Capability Reuse
    └── Historical Claims
```

## 模块入口

| 模块 | 文档 | 说明 |
|---|---|---|
| Account & Entry | [account-welcome.md](/product/modules/account-welcome.md) | 登录、会话、用户中心和运行环境设置 |
| Workspace | [workspace.md](/product/modules/workspace.md) | 产品线级上下文、成员和权限 |
| Repository Binding | [repository-binding.md](/product/modules/repository-binding.md) | Git 导入代码库和知识库 |
| Skill/Plugin | [skills.md](/product/modules/skills.md) | 个人库、团队库和 workspace 安装态 |
| Backlog | [backlog.md](/product/modules/backlog.md) | workspace 需求池和触发入口 |
| Design Review | [design-review.md](/product/modules/design-review.md) | 需求设计、实施计划和人工确认 |
| Execution | [execution.md](/product/modules/execution.md) | execution task、worktree、验证和交付 |
| Loop Proposal | [loop-proposal.md](/product/modules/loop-proposal.md) | 知识库和 skill/plugin 改进建议 |
| Settings | [settings.md](/product/modules/settings.md) | 账号、运行时、模型、MCP 和 integrations |
| Compatibility & Cleanup | [cleanup.md](/product/modules/cleanup.md) | OD 旧入口归位、兼容和历史声明 |

## 规则

- 模块按用户理解的产品对象划分，不按工程切片拆碎。
- `Workspace` 是上下文容器，不等同于单个执行任务。
- `Backlog` 是主触发入口，project 不再作为当前产品主触发对象。
- `Skill/Plugin` 是统一概念，不拆成两个一层对象。
- `Execution` 只在设计和实施计划确认后发生。
- OD 旧能力按兼容与复用处理，不回到第一层主导航。
