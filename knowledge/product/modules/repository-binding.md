---
type: 产品模块
title: 仓库绑定
description: 通过 Git 将代码库和知识库接入 workspace。
tags: [product, module, repository, git, workspace]
timestamp: 2026-07-12
---

# 仓库绑定

## 模块定位

仓库绑定负责把真实代码库和知识库通过 Git 接入 workspace。它让 agent 在需求分析、实施计划、代码执行和 Loop proposal 中参考真实项目，而不是只依赖用户临时描述。

## 功能点树

- 代码仓库
- 知识库
- Git 导入
- 同步状态
- 访问权限

## 用户流程

1. 用户为 workspace 选择代码库或知识库来源。
2. 系统完成 Git 导入并记录仓库身份与授权范围。
3. 系统展示同步状态，用户在需要时发起更新。
4. agent 在当前 workspace 权限内引用已同步的仓库内容。

## 权限规则

- 只有 workspace owner 或授权维护者可以新增、替换或移除仓库绑定。
- 仓库访问凭据按最小权限保存和使用。
- agent 只能读取或操作当前 workspace 已授权的仓库与分支范围。

## 当前状态

仓库绑定是让产品主路径连接真实项目的基础能力。代码库与知识库可独立绑定，也可共同服务同一 workspace 的开发闭环。

## 相关文档

- 产品总览：`/product/overview.md`
- 工作区：`/product/modules/workspace.md`
- 数据模型：`/architecture/data-model.md`
