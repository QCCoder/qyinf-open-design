---
type: 产品模块
title: Backlog
description: 管理 workspace 的持续需求池、触发方式和需求状态。
tags: [product, module, backlog, requirement, workflow]
timestamp: 2026-07-12
---

# Backlog

## 模块定位

Backlog 是 workspace 的持续需求池和产品主触发入口。它把需求从记录、分析、设计审查到执行交付组织为可追踪的状态流，而不是以 project 作为当前主触发对象。

## 功能点树

- 需求列表
- 自动触发
- 手动控制
- 需求状态

## 用户流程

1. 用户在 workspace backlog 中创建或导入需求。
2. 系统按自动触发规则将需求送入分析，用户也可以手动控制下一步。
3. 需求产出设计与实施计划后，等待人工批准。
4. 获批需求进入执行并持续回写交付状态。

## 需求状态

- `draft`
- `queued_for_analysis`
- `analyzing`
- `design_ready`
- `approved_for_execution`
- `executing`
- `delivered`
- `closed`
- `blocked`
- `failed`

## 权限规则

- workspace 成员按授权查看和维护需求。
- 自动触发规则由 owner 或授权维护者配置。
- 需求批准、执行和关闭动作必须保留操作者与状态记录。

## 当前状态

Backlog 承担第一阶段的主触发入口；自动化推进不绕过设计审查和人工批准。

## 相关文档

- 产品总览：`/product/overview.md`
- 工作区：`/product/modules/workspace.md`
- 设计审查：`/product/modules/design-review.md`
- 执行：`/product/modules/execution.md`
