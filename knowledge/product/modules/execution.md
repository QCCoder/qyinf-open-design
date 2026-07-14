---
type: 产品模块
title: 执行
description: 在已批准计划下创建隔离 worktree、验证变更并交付 diff。
tags: [product, module, execution, worktree, verification]
timestamp: 2026-07-12
---

# 执行

## 模块定位

执行负责将已批准的实施计划转化为可验证的代码或配置变更。它以 execution task 跟踪工作，以 worktree 隔离改动，并将结果交付给用户审查。

## 功能点树

- Execution Task
- Worktree
- 验证
- Diff 交付
- 可选 PR/MR
- 失败状态

## 用户流程

1. 已批准的需求创建 execution task。
2. 系统在执行任务范围内创建 worktree 并实施变更。
3. 系统运行约定验证并汇总结果。
4. 用户审查本地 diff、测试结果和总结，随后按需显式触发 PR/MR。

## 交付规则

默认交付点是本地 worktree diff、测试结果和总结；PR/MR 创建是用户显式触发的后续动作。

- 执行前必须关联已批准的需求设计和实施计划。
- worktree 用于隔离执行改动，不替代人工审查。
- 验证结果、未解决问题和失败原因必须随交付一起呈现。

## 失败状态

- 环境、依赖或权限不足时，任务进入 `blocked` 并记录阻塞原因。
- 实施或验证无法通过时，任务进入 `failed` 并保留失败证据。
- 用户可在问题解决后重新确认计划并发起新的执行任务。

## 相关文档

- 产品总览：`/product/overview.md`
- 设计审查：`/product/modules/design-review.md`
- Backlog：`/product/modules/backlog.md`
- 系统设计：`/architecture/system-design.md`
