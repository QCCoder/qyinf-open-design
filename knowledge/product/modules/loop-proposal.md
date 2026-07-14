---
type: 产品模块
title: Loop Proposal
description: 将执行经验沉淀为可审查的知识库和 skill/plugin 改进建议。
tags: [product, module, loop, proposal, knowledge, skill]
timestamp: 2026-07-12
---

# Loop Proposal

## 模块定位

Loop Proposal 将 backlog 分析、设计审查和执行中的经验整理成后续改进建议，帮助 workspace 的知识库和 skill/plugin 持续演进，同时保持人工审查边界。

## 功能点树

- 知识库建议
- Skill/Plugin 建议
- 审查
- 应用
- 拒绝
- 溯源

## 用户流程

1. 系统或用户根据执行结果创建知识库或 skill/plugin 建议。
2. 建议附带来源需求、执行记录、证据和预期影响。
3. 有权限的审查者批准应用、要求修改或拒绝建议。
4. 被应用的建议记录目标、版本和来源；被拒绝的建议保留理由。

## 审查规则

Loop proposal 是可审查建议，不是 agent 自主修改知识库或 skill/plugin 的权限。

- 知识库建议与 skill/plugin 建议均须标明适用 workspace 和影响范围。
- 审查决定应保留审查者、时间、理由和关联证据。
- 应用后应能回溯到原始需求、执行结果和建议版本。

## 当前状态

Loop Proposal 是开发闭环的学习层。它可以基于运行历史提出改进，但不会绕过 workspace 授权、审查或版本管理。

## 相关文档

- 产品总览：`/product/overview.md`
- Skill/Plugin：`/product/modules/skills.md`
- 执行：`/product/modules/execution.md`
- 数据模型：`/architecture/data-model.md`
