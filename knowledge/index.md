---
okf_version: "0.1"
title: Workspace Backlog Loop Agent 知识库
description: CXIN 面向日常开发 agent 的产品、架构、决策和进度知识库。
timestamp: 2026-07-12T00:00:00+08:00
---

# Workspace Backlog Loop Agent 知识库

这里是当前项目的唯一工作入口。新会话或后续开发接手时，先读本文，再按必读顺序读取产品、进度、决策和架构。

## 当前方向

当前产品是 Workspace Backlog Loop Agent。它面向多条产品线的日常开发工作，用 workspace 承载代码库、知识库、backlog、skill/plugin 安装态、执行记录和 Loop proposal。

主路径：

1. 登录。
2. 创建或进入 workspace。
3. 通过 Git 导入代码库和知识库。
4. 创建或安装 skill/plugin。
5. 在 workspace backlog 中新建需求。
6. 系统默认自动分析需求并产出需求设计和实施计划。
7. 人工确认设计和计划。
8. 系统创建 worktree 执行代码调整，默认交付本地 diff。
9. 任务结束后生成知识库和 skill/plugin 的 Loop proposal。
10. 人工审查通过后再应用知识库或 skill/plugin 更新。

## 必读顺序

1. `/decisions/workspace-backlog-loop-current-decisions.md`
2. `/product/overview.md`
3. `/product/module-tree.md`
4. `/progress/current-status.md`
5. `/architecture/index.md`

## 工作规则

- 产品层只写产品视角，不写 API 路径、表名、组件名或实现逻辑。
- 代码级事实写入 `/architecture/`。
- 进度只写入 `/progress/`，其中 status = 现在，plan = 下一步，roadmap = 阶段。
- 决策记录写入 `/decisions/`。
- OD 旧入口和历史能力只能作为兼容或历史事实出现，不覆盖当前主路径。
- 概念文档必须有合法 frontmatter 和 canonical `type`。

## canonical type 枚举

1. `产品总览`
2. `产品模块树`
3. `产品模块`
4. `数据模型`
5. `API 映射`
6. `架构设计`
7. `历史架构`
8. `决策记录`
9. `项目状态`
10. `执行计划`
11. `路线图`
