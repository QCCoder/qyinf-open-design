# 第一版可点击原型范围

- 状态：范围草案，等待完整系统设计统一审核后实施
- 更新时间：2026-07-23
- 来源：产品讨论与完整产品设计

## 验证目标

第一版原型只验证产品信息架构和关键交互，不验证真实执行能力。核心问题是：用户能否从 Workspace 进入统一任务管理，并在一个 Task 中理解“原始提示词 → 沟通 → 原型 → 确认 → 开发记录 → PR”的全过程。

## 必须出现的页面

1. Workspace 概览：任务、代码仓库、Knowledge、Skills 和自动化入口。
2. 统一任务列表：需求与 Bug 在一起，通过类型和状态区分。
3. 新建任务：输入原始提示词并选择需求或 Bug。
4. Task Studio：保留 OD Project 的主聊天和文件工作区，并增加 Stage、资源绑定和 Artifact 列表。
5. Artifact 预览：打开原型、Spec 或报告，并可执行原型确认。
6. 资源与 Knowledge：展示多个代码仓库及标准 Knowledge 目录。
7. Skills：展示 Workflow Skill 与资源能力的关系。
8. Automations：展示规则、Policy Gate、Triage 和自动触发开关。

## 必须可点击的主流程

```text
创建需求或 Bug
→ 进入统一任务列表
→ 打开 Task Studio
→ 使用 OD Chat 和 File Workspace
→ 查看主聊天中的原型 Artifact
→ 打开并确认原型
→ 同一聊天追加“生成 Spec 与开发计划”的记录
```

## 原型约束

- 全部使用固定模拟数据和前端内存状态。
- 不调用真实 AI、Git、Knowledge 索引、企业微信、邮件或 Daemon API。
- 不进入生产导航，不构成可发布产品功能。
- 所有关键文案使用中文。
- 独立路由不进入生产导航，并设置 noindex。
- 720px 宽度下无水平溢出，键盘仍可完成关键操作。
- Knowledge 基线未确认前，不开始编写原型代码。

## 体验后需要回答的问题

- Workspace、任务、资源、Skill 和 Workflow 的层级是否容易理解？
- 需求与 Bug 放在一起后，类型和字段区分是否足够？
- 主聊天加 Artifact 的方式，是否能完整承载原型和开发过程？
- 用户是否能清楚知道当前等待谁、下一步是什么、AI 使用了哪些代码与 Knowledge？
