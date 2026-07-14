---
type: 产品模块
title: Skill/Plugin
description: 统一管理个人、团队和 workspace 的扩展能力。
tags: [product, module, skill, plugin, workspace]
timestamp: 2026-07-12
---

# Skill/Plugin

## 模块定位

Skill/plugin 是统一扩展概念，既可以表达开发流程，也可以表达工具能力。用户可以在个人库或团队库中维护 skill/plugin，并将其安装到 workspace 形成 workspace 安装态。

## 功能点树

- 个人库
- 团队库
- Workspace 安装态
- 触发条件
- 版本管理

## 用户流程

1. 用户在个人库或团队库创建、维护或选择 skill/plugin。
2. 用户将经过授权的版本安装到目标 workspace。
3. 用户配置触发条件和运行时所需资源。
4. 系统按 workspace 安装态在分析、审查或执行时调用对应能力。

## 权限规则

- 个人库 skill/plugin 由创建人维护。
- 团队库 skill/plugin 由团队 owner 或授权维护者维护。
- Workspace 安装态的启用、禁用或重大配置变更必须留下审批记录。
- skill/plugin 运行时只能访问当前 workspace 授权资源。

## 当前状态

Skill/Plugin 是一层统一产品对象。它既不把工具能力和流程能力割裂，也不把个人库、团队库和 workspace 安装态混为一处。

## 相关文档

- 产品总览：`/product/overview.md`
- 工作区：`/product/modules/workspace.md`
- 设置：`/product/modules/settings.md`
- 数据模型：`/architecture/data-model.md`
