---
type: 产品模块
title: 设置
description: 管理账户、运行环境和扩展运行时配置。
tags: [product, module, settings, runtime, integrations]
timestamp: 2026-07-12
---

# 设置

## 模块定位

设置负责管理账户偏好、运行环境以及连接外部能力所需的配置。它服务于 workspace 主路径和 skill/plugin 运行，不作为 integrations 的第一层产品入口。

## 功能点树

- 账户偏好
- 运行环境设置
- 模型与 Provider
- MCP
- Integrations
- Skill/Plugin 运行时配置

## 用户流程

1. 用户在需要时打开设置调整账户偏好或运行环境。
2. 用户配置可用的模型、Provider、MCP 或 integrations。
3. 用户为 skill/plugin 提供其运行所需的授权配置。
4. 系统在当前权限范围内保存并应用配置。

## 权限规则

- 个人账户偏好由用户本人维护。
- 团队共享的运行时配置由 owner 或授权维护者维护。
- 凭据和集成授权只向被授权的 workspace 与 skill/plugin 暴露。

## 当前状态

设置是支持性配置模块。integrations 作为配置能力归入这里，或作为 skill/plugin 的运行配置存在，不单独占据主导航的第一层入口。

## 相关文档

- 产品总览：`/product/overview.md`
- 账号与进入：`/product/modules/account-welcome.md`
- Skill/Plugin：`/product/modules/skills.md`
- 系统设计：`/architecture/system-design.md`
