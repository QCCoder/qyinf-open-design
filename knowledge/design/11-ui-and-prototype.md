# UI、OD Project 与可点击原型

- 状态：完整草案，等待统一审核
- 更新时间：2026-07-23
- 依赖：`02-system-architecture.md`、`03-domain-model.md`、`05-api-and-events.md`

## 1. UI 原则

- 保留 OD 创建 Project、Web 聊天、文件树、文件查看和 Artifact 预览体验。
- Task 是 Project 外层的业务管理壳，不重新实现第二套聊天或文件区。
- 需求和 Bug 共用任务入口，通过类型、字段和 Workflow 区分。
- 所有等待、阻塞、审批和自动化原因对用户可见。
- 原型、Spec、Plan、报告、Diff、Commit、PR 和 Knowledge Proposal 都可以从聊天打开。
- 页面同时说明 AI 使用了哪些代码、Knowledge、Skill 和版本。

## 2. 信息架构

```text
Workspace
├── 概览
├── 任务
│   ├── 全部
│   ├── 需求
│   ├── Bug
│   └── 等待我处理
├── 资源与 Knowledge
├── Skills
├── Workflows
├── Automations
├── 执行记录
└── 设置
    ├── 成员与权限
    ├── 企微与邮件
    ├── Worker 与 AI CLI
    ├── 凭据
    └── 预算与策略
```

## 3. 路由模型

目标路由表达 Workspace 和 Task，而 Project ID 作为执行上下文：

- Workspace 概览。
- 统一任务列表。
- 新建任务。
- Task Studio。
- Resource、Knowledge、Skill、Workflow 和 Automation。
- Workspace 设置和审计。

具体 URL 命名在原型确认后确定。现有 OD Project 路由通过兼容跳转进入绑定 Task 的 Studio，历史无 Task Project 仍能正常打开。

## 4. 新建任务

新建入口类似 OD 新建 Project：

1. 选择需求或 Bug。
2. 输入原始 Prompt。
3. 按类型填写最少必要字段。
4. 选择或接受建议的代码与 Knowledge Resource。
5. 显示 Automation 是否会自动启动。
6. 创建 `Task + Project + Primary Conversation`。
7. 立即进入 Task Studio。

原始 Prompt 在主聊天中可见，不只保存在表单字段。

## 5. 统一任务列表

列表字段：

- 可读编号、标题和类型。
- 当前 Task 状态与 Workflow Stage。
- 优先级、负责人、评审人和标签。
- 等待对象和等待时长。
- 最近活动。
- 自动化规则和 Worker 状态。
- 关联代码与 Knowledge 摘要。

支持按类型、状态、Stage、负责人、风险、标签、资源和“等待我处理”筛选。

## 6. Task Studio

Task Studio 由四个协作区域组成：

### Task Header

显示类型、状态、Stage、负责人、风险、自动化、预算和主要操作。

### OD Project Chat

保留原聊天：

- 原始 Prompt。
- AI 澄清和用户回答。
- 工具和调试摘要。
- 命令、测试、错误和文件变化按可读摘要进入聊天，完整原始日志作为可打开 Run Artifact 保存。
- Stage 进度、重试、阻塞和恢复。
- Artifact、Approval、PR 和 Knowledge 卡片。
- 网页、企微和邮件消息来源。

### File Workspace（文件工作区）

保留原文件树和文件查看：

- Project 生成文件。
- 原型、Spec、Plan 和报告。
- Artifact 关联文件。
- 代码变更和 Diff 视图。
- 多仓库和 Knowledge 以 Resource 分组展示。

Resource Git 目录与 Project 生成文件在概念上分开，UI 可以统一浏览，但不能误导用户把临时 Worker 文件当作持久 Project File。

### Context / Artifact Rail

显示：

- Workflow Stage 和 Checkpoint。
- Resource Binding 与 Commit。
- Skill Snapshot。
- Artifact 版本。
- 待处理 Interaction。
- Run、测试、Commit 和 PR。

点击任何条目可以跳回来源聊天消息。

## 7. Artifact 与审批

- Artifact Card 显示类型、版本、来源 Stage、生成时间和状态。
- 打开后可以查看文件、Diff、来源和验证证据。
- Approval 必须绑定具体 Artifact Version。
- 批准、拒绝和要求修改都会写入主聊天。
- 新版本产生后旧批准不自动继承。
- 原型批准后才进入 Specification；Plan 批准后才进入 Implementation。

## 8. Resource、Skill 和 Automation 页面

Resource 页面展示多个代码仓库和 Knowledge：

- 连接远程 Git 或上传压缩包创建受管 Git Resource。
- 状态、默认分支、最近 Commit。
- 访问策略和凭据状态。
- Knowledge 标准目录和索引状态。
- 当前关联 Task 和 Proposal。

Skill 页面展示来源、版本、Capability、信任状态和 Workflow 使用位置。Automation 页面展示 Rule、命中条件、最近决策、预算和启停状态。

## 9. 外部 Interaction

- 企微和邮件链接打开经过鉴权的 Task Studio。
- 页面定位到对应问题或 Artifact。
- 已回答、过期或版本失效时显示最终状态。
- 用户有多个待办时显示明确列表，不根据一句自然语言自动选择。

## 10. 状态体验

每个异步页面必须设计：

- 初始加载。
- 空状态。
- 正在执行。
- 等待输入。
- 等待审批。
- 部分失败和可重试。
- 权限不足。
- Worker/CLI 不可用。
- SSE 断线和恢复。
- 历史只读状态。

## 11. 可访问性与响应式

- 所有操作可键盘完成，并有可见 Focus。
- 表单、Dialog、Tabs、Tree 和状态变化有正确语义和屏幕阅读器提示。
- 状态不能只用颜色表达。
- 动画遵守减少动态效果设置。
- 桌面宽屏保留多栏 Studio。
- 窄屏把导航、聊天、文件和 Context 转换为可切换面板。
- 720px 宽度下任务列表和 Task Studio 无水平溢出，关键操作仍可完成。

## 12. 第一版可点击原型

原型目标是验证信息架构，不连接真实服务。

稳定约束：

- 独立路由 `/prototype/auto-development`。
- 不进入生产导航，并设置 `noindex`。
- 所有关键文案使用简体中文。
- 原型文案封装在原型模块内，不扩展生产全局 i18n；真实产品页面必须继续满足 OD 的完整多语言 Contract。
- 使用固定 Fixture 和前端内存状态，刷新恢复初始值。
- 不请求真实 AI、Git、Knowledge、企微、邮件或 Daemon API。
- 复用共享 UI Primitive、现有 Token 和组件级 CSS Module。
- 不新增后端 Contract、数据库和 CLI 能力。

必须覆盖：

1. 统一列表同时显示需求和 Bug，并可筛选。
2. 新建 Task 后进入保留 OD Chat 与 File Workspace 的 Task Studio。
3. 第一条消息等于原始 Prompt。
4. Automation/Triage 记录进入同一聊天。
5. 原型 Artifact 可以打开、关闭和确认。
6. 确认后 Stage 与聊天进入 Specification/Planning。
7. Resource 页面展示多个代码仓库和标准 Knowledge 目录。
8. Skill Binding 和 Automation Rule 可以查看。
9. Automation Rule 可以模拟启停。
10. 窄屏仍可操作且无水平溢出。
11. 浏览器不产生真实 `/api/*` 请求。

## 13. UI 与 CLI 对等

Task、Resource、Skill、Workflow、Automation、Interaction 和 Artifact 的用户能力必须同时存在于 Web 和 `od` CLI。文件预览等视觉能力可以由 CLI 返回路径、URL 或 JSON，不要求终端复制 Web 视觉呈现。
