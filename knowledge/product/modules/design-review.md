---
type: 产品模块
title: 设计审查
description: 审查需求设计与实施计划，并以人工批准控制执行入口。
tags: [product, module, design-review, approval, planning]
timestamp: 2026-07-12
---

# 设计审查

## 模块定位

设计审查是需求从分析走向执行的人工控制关口。它把 agent 产出的需求设计和实施计划呈现给有权限的审查者，并将批准决定留存在可追溯的记录中。

## 功能点树

- 需求设计
- 实施计划
- 人工批准
- 批准记录

## 用户流程

1. Backlog 需求完成分析后，系统生成需求设计和实施计划。
2. 审查者查看范围、风险、依赖和预期交付。
3. 审查者批准、要求调整或拒绝该计划。
4. 系统保存批准记录；只有批准后的需求才能进入执行。

## 审查规则

- 需求设计应说明要解决的问题、范围和验收目标。
- 实施计划应说明实现步骤、影响范围和验证方式。
- 未获得人工批准前不得创建 worktree。
- 批准、调整和拒绝均须保存审查人、时间和意见。

## 当前状态

设计审查是第一阶段的关键边界：产品可以在批准闭环处停留，代码执行只能从已批准计划继续。

## 相关文档

- 产品总览：`/product/overview.md`
- Backlog：`/product/modules/backlog.md`
- 执行：`/product/modules/execution.md`
- 系统设计：`/architecture/system-design.md`
