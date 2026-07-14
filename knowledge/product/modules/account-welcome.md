---
type: 产品模块
title: 账号与进入
description: 提供登录、会话、用户中心和运行环境设置入口。
tags:
  - product
  - module
  - account
  - loop-agent
timestamp: 2026-07-12
---

# 账号与进入

## 模块定位

账号与进入负责让用户进入产品、确认身份、查看个人信息，并完成必要的运行环境设置。它不再承担旧 OD welcome 的产品主路径职责。

## 功能点树

- 登录
- 会话守卫
- 用户中心
- 运行环境设置

## 用户流程

1. 用户登录系统。
2. 系统确认会话有效。
3. 用户进入 workspace 首页。
4. 用户需要时从用户中心或设置中完成运行环境配置。

## 权限规则

- 未登录用户不能访问 workspace、backlog、skill/plugin 安装态和执行记录。
- 已登录用户只能看到自己有权限的个人或团队 workspace。

## 当前状态

账号与进入保留为主路径的起点。旧 onboarding 只作为账号和运行环境设置能力保留，不作为当前产品的第一层 welcome 主路径。

## 相关文档

- 产品总览：`/product/overview.md`
- 模块树：`/product/module-tree.md`
- 系统设计：`/architecture/system-design.md`
