# 总体系统架构

- 状态：已批准的设计基线，待实施验证
- 更新时间：2026-07-27
- 来源：`docs/superpowers/specs/2026-07-26-product-management-and-od-boundary-design.md`
- 依赖：`01-product-design.md`

## 1. 架构目标与边界

产品在 OD 技术底座上增加原生产品管理层。产品管理保存 Requirement、Bug、Task、交付目标、验收和管理事实；Project Studio 保留 Conversation、文件、Artifact、Skill 与 AI CLI 的工作空间体验。

```text
Native Product Management
Requirement / Bug / Task / Acceptance / Administration
                         ↓
Task Studio shell + Task API
                         ↓
Reused OD Project Studio
Conversation / Files / Artifacts / Skills / AI CLI
                         ↓
Worker execution and external integrations
```

架构遵守以下边界：

1. Requirement 与 Bug 是产品事项；Task 是独立、可执行、可验收的工作单元。
2. Task Studio 包装并复用 Project Studio，不建设第二套聊天、文件或 Artifact 存储。
3. Project 可独立使用，也不要求代码仓库、Knowledge 仓库或部署能力。
4. 控制面拥有权限、Task 状态、验收和审计；Worker 只执行获授权工作，不能自行决定业务状态。
5. Web 与 `od` CLI 调用同一 API 和 Contract。
6. PostgreSQL 保存当前业务状态与事件历史；对象存储保存大型不可变内容；Git 保存代码和可信 Knowledge。

面向用户的通用编排器不是产品要求。后台队列、幂等和外部副作用防重只为安全执行服务，不能替代原生的 Task 管理模型。

## 2. 目标拓扑

```text
Browser / od CLI / Enterprise WeChat / Email
                         │
                         ▼
                 SaaS Control Plane
        ┌────────────────┼────────────────┐
        ▼                ▼                ▼
   PostgreSQL       Object Store      Secret Manager
        │                │                │
        └──────────── Durable Queue ──────┘
                         │
                         ▼
                   Worker Machines
        ┌────────────────┼────────────────┐
        ▼                ▼                ▼
   Local AI CLI      Git Resources    Test Toolchain
```

控制面可以水平扩展。Worker 仅通过出站加密连接领取受限执行工作和回传结果，不暴露公网执行端口。

## 3. 逻辑组件与控制面/Worker 分离

### 3.1 Task Studio 与原生产品管理

`apps/web` 的 Task Studio shell 提供：

- 产品事项入口：Requirement 与 Bug 的非执行生命周期、Owner、Labels、字段、关联和 Task 汇总。
- Task 入口：负责人、优先级、状态、交付目标、验收标准、问题、结果与审计。
- 管理入口：Workspace、成员、资源、Skill Installation、集成与策略。
- 对 Task 专属 Conversation、Artifact、进度和验收的统一视图。

Task Service 是 Task 状态、验收和完成的唯一权威。它向运行中的 Skill 提供最小必要的 Task Context，并验证每一个回写命令。

### 3.2 Reused OD Project Studio

Project Studio 保留 OD 的通用 AI 工作空间能力：

- Project、普通 Conversation 与 Task 专属 Conversation。
- 文件工作区、文件版本、Artifact 与预览。
- Skill 选择、AI CLI Adapter、消息流和 Run 历史。

一个 AI Task 绑定一个 Project 和一条专属 Conversation。纯人工 Task 可以未绑定；Project 也可以完全不关联 Task。Task Studio 只引用 Project Studio 已持久化的消息、文件和 Artifact。Task 专属 Conversation/Run 产生的 File/Artifact 默认为 Task 私有；Project 全局内容和逐 Task 明确共享的版本由 Project Studio 保存同一份内容、由 Task Service 统一授权。

### 3.3 控制面

控制面负责：

- Auth、Workspace、Membership、授权与审计。
- ProductItem、Task、Project 以及验收、结果、外部效果的事务状态。
- Project Studio 消息、文件和 Artifact 的元数据与访问控制。
- Task Context 组装、命令校验、事件、Outbox、队列和集成回调。
- Skill 安装、版本、Capability 授权与 Run Snapshot。

公网 API 进程不执行客户代码，也不依赖本地信任或本地文件系统来完成业务操作。

### 3.4 Worker 与外部集成

Worker 领取已授权的 Run，创建隔离环境，调用本地 AI CLI，运行测试，并回传消息、文件、Artifact、Run 事件和外部结果。它只持有短期凭据，不能直接写业务数据库。

Git、部署、通知和其他集成通过控制面的意图、结果与幂等记录协调。Worker 或回调都只能提交受控命令；Task Service 决定是否写入 Task 状态、结果或验收记录。

### 3.5 共享包

- `packages/contracts`：API DTO、SSE、Task 命令、Worker 事件和错误类型。
- 纯领域包：ProductItem、Task、Acceptance、Policy 与命令前置条件；不得依赖应用私有实现。
- 执行协议包：Task Context、Run、Worker Capability、Lease 与标准 Agent Event。

应用依赖纯包；纯包不能导入 Web、Express、Node 文件系统或数据库实现。

## 4. OD 能力处理矩阵

| 分类 | OD 能力 | 目标处理 |
|---|---|---|
| 核心保留 | Project、Conversation、Chat / SSE | Project 可独立运行；AI Task 绑定 Project 与专属 Conversation |
| 核心保留 | 文件树、文件查看、Artifact | Project Studio 一次持久化，Task 通过引用追溯 |
| 核心保留 | Agent Adapter、`SKILL.md`、Question Form | Worker 复用 Adapter；Skill 用 Task Context 与受控命令集成 |
| 重点改造 | 首页、Projects、Tasks、Settings | 形成 Workspace、产品事项、Task Studio 与管理 Shell |
| 重点改造 | 本地 SQLite、数据目录和 daemon 执行 | 演进为 PostgreSQL、对象存储、队列与 Worker 执行 |
| 保留底层 | Design System、Brands、Plugin Runtime、MCP | 作为扩展与底层能力，不定义产品事项或 Task 真相 |
| 兼容保留 | Library、媒体、Deck、Figma、研究和开放市场 | 保持既有扩展能力；不定义产品事项、Task 状态或验收真相 |

## 5. 核心数据流

### 5.1 创建产品事项与 Task

```text
Create Requirement or Bug
→ 记录产品目标或问题
→ 拆分一个或多个 Task
→ 每个 Task 声明交付目标与验收标准
→ 纯人工 Task 可保持未绑定
→ 需要 AI 时绑定 Project 并创建专属 Conversation
→ 返回 Task Studio
```

Bug 可以关联 Requirement，但两者均不承担执行状态机。产品事项汇总关联 Tasks 的状态、结果和验收，不改变 Task 的独立状态。

### 5.2 AI 执行

```text
Task Service assembles authorized Task Context
→ Project Studio starts Skill / AI CLI Run in dedicated Conversation
→ Worker executes with short-lived credentials
→ Project Studio persists messages, files, Artifacts, and Run history
→ Skill submits Task commands
→ Task Service validates and applies valid changes
```

### 5.3 验收与外部结果

```text
Skill / integration reports Artifact, test, Commit, PR, deployment, or other result
→ Task Service validates and writes Task Result Reference
→ declared delivery target is evaluated
→ authorized acceptance decider (or narrowly configured objective policy) records acceptance evidence
→ Task becomes completed only when target and evidence both satisfy requirements
```

等待条件解决后，Task Service 通过受权恢复命令把“等待处理”转回“进行中”。验收拒绝或要求返工会保留结论并转回“进行中”，需要新外部条件时才转入“等待处理”。自动验收只适用于 Policy 明确声明的低风险、客观判定目标；Skill、Worker 与 Run 不能成为验收决策者。

## 6. 一致性与故障边界

- API 请求只在 PostgreSQL 事务内写业务状态、时间线事件、审计和 Outbox；不在事务中调用外部系统。
- 队列、Webhook、Worker 事件和通知按至少一次投递处理，消费者必须幂等。
- 外部副作用先保存意图和最终结果，使用 Task Result Reference 与外部效果记录防止重复 PR、部署或通知。
- Worker 丢失不会丢失 Task、Project、消息、Artifact 或 Run 历史；失败后的继续处理会在同一 Task 专属 Conversation 创建新 Run。
- Task Context 和 File/Artifact API 在每次读取、搜索、下载、引用、共享和验收时校验 Owner Task、Visibility、版本与 Share Grant；同 Project 不自动产生跨 Task 访问权。
- 对象存储不可用时不得把 Artifact 标记为 ready。
- 一个 Workspace 的故障、配额或恶意 Task 不得占用其他 Workspace 的凭据、数据或执行环境。

## 7. 可扩展性与非目标

- 控制面无本地会话依赖，可水平扩展；PostgreSQL 是事务协调点。
- 高频流日志分块写入对象存储；搜索和向量索引是可重建的派生服务。
- Worker Pool 可按 AI CLI、操作系统、网络策略与隔离驱动分组。
- 不建设通用 BPMN、低代码流程编辑器或可配置重试产品。
- 不让浏览器直接连接 Worker，不把 Project 文件工作区等同于 Git 仓库，也不允许控制面执行客户脚本。
