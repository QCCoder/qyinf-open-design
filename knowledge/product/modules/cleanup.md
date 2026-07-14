---
type: 产品模块
title: 兼容与清理
description: 说明 OD 旧入口的能力归位、兼容边界和历史声明。
tags: [product, module, compatibility, cleanup, od]
timestamp: 2026-07-12
---

# 兼容与清理

## 模块定位

兼容与清理负责记录 OD 旧入口在新产品中的能力归位，维持必要的历史数据和 artifact 兼容，并避免旧叙事重新成为当前主路径。

## OD 能力复用矩阵

| OD 入口 | 新产品归位 |
|---|---|
| `onboarding` | 账号和运行环境设置 |
| `projects` | 历史 OD project 和 artifact 兼容 |
| `tasks` / `automations` | 自动触发、运行历史、复盘和 Loop proposal 的概念基础 |
| `plugins` | 统一 skill/plugin 库与 workspace 安装态 |
| `design-systems` | workspace 资产、设计知识或 skill/plugin 资源 |
| `integrations` | settings 或 skill/plugin 运行配置 |

## 兼容原则

- 旧入口和历史对象仅在迁移、查询或 artifact 追溯时保留兼容能力。
- 新产品以 workspace、backlog、设计审查、执行和 Loop proposal 为主路径。
- 兼容层不改变当前资源权限边界，也不把旧入口恢复为主导航。

## 当前状态

OD 能力被重新归位为当前产品的支撑能力或历史兼容范围；相关历史声明应明确标注为历史，不作为当前产品承诺。

## 相关文档

- 产品总览：`/product/overview.md`
- 模块树：`/product/module-tree.md`
- 系统设计：`/architecture/system-design.md`
