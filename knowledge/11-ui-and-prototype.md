# UI、Project Studio 与可点击原型

- 状态：已批准的设计基线，待实施验证
- 更新时间：2026-07-27
- 来源：`docs/superpowers/specs/2026-07-26-product-management-and-od-boundary-design.md`
- 依赖：`01-product-design.md`、`02-system-architecture.md`、`05-api-and-events.md`

## 1. 信息架构与入口

```text
Workspace
├── 产品事项
│   ├── Requirement
│   └── Bug
├── Tasks
├── Projects
├── Knowledge
├── Skills
└── 管理
```

Requirement 与 Bug 在同一个产品事项入口下提供各自的结构化详情、Owner、Labels、`draft|active|closed|archived` 产品治理状态、决定、原型引用、关联 Tasks 和聚合进度；它们不复制 Project Studio，也不使用 Task 执行状态。关闭、恢复或归档 ProductItem 的交互必须明确提示不会改变关联 Task。Projects 始终独立可访问，可创建普通 Conversation、使用文件、Artifact、Skill 和 AI CLI，也可完全无代码。

Knowledge 与 Skills 保持单独管理入口。Knowledge 管理 Resource、版本、索引、Citation、Proposal 审核、合并和再索引；Skills 管理 Package、Version、Installation 与 Capability。管理入口负责成员、资源、Policy、Worker、集成与审计。

## 2. Task Studio 与 Project Studio

Task Studio 是 Task 的业务外壳，包含：

- Task header：关联 Requirement/Bug、负责人、优先级、状态、等待原因、交付目标和验收标准。
- 产品事项 context：结构化详情、已接受决策、原型引用、关联 Tasks 和聚合进度。
- 中心工作区：直接复用既有 Project Studio 组件与数据，包括专属 Conversation、文件、Artifact、Skill、AI CLI 与 Run 历史。
- 状态、结果与验收 panels：Task Context 摘要、授权资源、问题/批准、Result References、验收证据和审计。

一个 AI Task 绑定一个 Project 和一条专属 Conversation。Task Studio 只引用 Project Studio 已持久化的消息、文件和 Artifact，绝不创建第二份聊天、文件或 Artifact 数据。Project 中原有普通 Conversation 和其他 Task Conversation 不会被修改；从普通 Conversation 创建 Task 时，创建 Fork 或快照。

文件树与 Artifact 卡明确标记“Project 全局”“本 Task 私有”或“已明确共享”，并显示 Owner Task 与版本。其他 Task 私有内容不会出现在列表、搜索、预览、下载、选择 Artifact 或验收证据面板。具有权限的用户可以对具体版本执行“共享给 Task”或“提升为 Project 全局”，看到影响范围并填写理由；新版本需要重新共享，验收不会自动共享。

## 3. 创建、列表与详情

产品事项列表统一展示 Requirement 与 Bug，可按类型、`draft|active|closed|archived`、Owner、Labels 和关联 Task 过滤。详情页展示创建者、Owner、Labels、产品处置结论和各自字段：Requirement 关注目标、背景、验收标准和决定；Bug 关注现象、环境、复现、期望行为与验证。两者都能拆分一个或多个 Task，并汇总 Tasks 的进度、结果和验收；ProductItem 状态不能显示为 Task 的“进行中/待验收/已完成”。

创建 Task 时声明交付目标与验收标准；纯人工 Task 可以不绑定 Project。需要 AI 时，用户选择已有或新建 Project，系统创建专属 Conversation 并将原始 Prompt 作为第一条消息。Task Studio 显示 AI 使用的 Resource、Knowledge Citation、Skill 版本和授权范围。

## 4. Interaction、Artifact 与可访问性

问题和审批在 Task Studio 中定位到对应专属 Conversation、Artifact Version 和结果。Artifact 卡显示来源、版本、Owner Task、Visibility、验证和验收证据；新版本不会继承旧批准或共享。等待面板显示等待原因与恢复条件，条件解决后提供受权“恢复处理”。验收面板显示请求者、决策者、目标/证据版本，并提供接受、拒绝或要求返工；生产及不可逆目标不显示自动接受。企业微信和邮件入口必须先鉴权后再定位到同一 Task。

所有关键操作支持键盘、清晰 Focus、屏幕阅读器状态和窄屏可切换面板。720px 宽度下 Task Studio、产品事项详情和 Project Studio 不产生水平溢出；加载、空状态、执行、等待、审批、权限不足、Worker 不可用和断线恢复均有明确反馈。

## 5. 可点击原型边界

原型只验证信息架构，使用固定 Fixture 和前端内存状态，不请求真实 AI、Git、Knowledge、外部消息或 Daemon API。它使用独立的 `noindex` 路由，不进入生产导航，不新增后端 Contract、数据库或 CLI 能力。

原型必须展示 Requirement/Bug 列表与结构化详情、产品事项拆分 Tasks、Task Studio 包装复用 Project Studio、一条专属 Conversation、一个无代码 Project、Skill 读取 Task Context 后报告结果、按声明交付目标验收，以及 Knowledge Proposal 审核。原型不得暗示存在独立的通用流程或编排器。

## 6. Web 与 CLI 对等

ProductItem、Task、Project、Task Context、Interaction、Knowledge、Skill、验收和外部结果能力必须同时通过 Web 和 `od` CLI 调用同一 API/Contract。视觉预览可由 CLI 返回路径、URL 或 JSON，而不要求终端复刻页面。
