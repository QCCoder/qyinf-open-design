---
type: 产品模块
title: 工作区
description: 承载产品线级开发上下文、资源访问和多人协作边界。
tags: [product, module, workspace, loop-agent]
timestamp: 2026-07-12
---

# 工作区

## 模块定位

工作区是产品线级开发上下文容器。它承载代码库、知识库、backlog、skill/plugin 安装态、执行记录和 Loop proposal，并作为资源访问和多人协作的边界。

## 功能点树

- Workspace 首页
- 个人与团队上下文
- 成员
- 权限
- 资源概览

## 用户流程

1. 用户从账号与进入模块进入有权限的 workspace。
2. 用户查看已绑定仓库、需求 backlog 和已安装的 skill/plugin。
3. 用户在当前 workspace 内协作处理需求、审查结果和交付物。
4. 用户切换 workspace 时，系统同步切换可访问资源和执行上下文。

## 权限规则

- workspace 只向成员和被明确授权的协作者开放。
- 团队 workspace 的成员管理和关键资源授权由 owner 或授权维护者执行。
- 资源访问、执行记录和 proposal 审查均以当前 workspace 为边界。

## 当前状态

workspace 是第一阶段产品主路径的上下文容器，不等同于单个执行任务，也不再绑定为单个 project 的一对一附属对象。

## 相关文档

- 产品总览：`/product/overview.md`
- 仓库绑定：`/product/modules/repository-binding.md`
- Backlog：`/product/modules/backlog.md`
- Skill/Plugin：`/product/modules/skills.md`
- 数据模型：`/architecture/data-model.md`
