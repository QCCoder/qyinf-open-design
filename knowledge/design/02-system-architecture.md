# 总体系统架构

- 状态：完整草案，等待统一审核
- 更新时间：2026-07-23
- 依赖：`01-product-design.md`

## 1. 架构目标

目标系统是一个独立演进的 OD Fork。它保留 OD 的 Project、Web 聊天、文件工作区、Artifact 预览、Skill 和本地 AI CLI Adapter，同时增加公网 SaaS 所需的多租户控制面、持久化 Workflow、Worker、队列、Git 资源、自动化和外部 Interaction。

架构遵守以下边界：

1. 控制面处理业务状态，但不执行客户代码。
2. Worker 执行客户代码，但不能自行决定业务权限和 Task 状态。
3. Web 与 `od` CLI 调用相同 API 和 Contract。
4. Task 管理业务流程，Project 保留 OD 的聊天和文件工作区。
5. PostgreSQL 保存运行时业务状态，Git 保存代码与长期 Knowledge。
6. 所有跨进程消息可重试、可去重、可审计。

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

控制面可以水平扩展；Worker 只通过出站加密连接领取 Job 和上报事件，不开放公网执行端口。

## 3. 逻辑组件

### 3.1 Web

`apps/web` 继续承载：

- 登录、Workspace、统一任务列表和管理界面。
- OD Project 创建、聊天、文件树、文件查看和 Artifact 预览。
- Task Studio 外层业务状态、Stage、审批、资源和自动化信息。
- SSE 实时消息、Worker 进度和 Interaction 状态。

### 3.2 控制面

现有 `apps/daemon` 的 HTTP Contract 与路由能力演进为 SaaS 控制面。目标职责包括：

- Auth、Workspace、Membership 和 Policy。
- Task、Project、Conversation、Project File 和 Artifact。
- Workflow、Stage、Run、Job、Checkpoint 和 Automation。
- Resource、Skill、Knowledge、Interaction 和 Integration。
- PostgreSQL 事务、Outbox、对象存储、队列和审计。

当前 daemon 中直接启动 AI CLI、依赖本地信任和本地文件系统的能力必须从公网请求路径中移出。

### 3.3 Worker

新增独立 Worker 运行入口，负责：

- 注册机器和 Agent CLI 能力。
- 领取带 Lease 的 Job。
- 创建隔离执行环境。
- 检出多个代码仓库和 Knowledge Commit。
- 装载 Workflow 与 Skill Snapshot。
- 调用 OD Agent Adapter 和本地 CLI。
- 运行测试、生成 Artifact、Commit 和 PR。
- 上传事件、Checkpoint 和结果后清理环境。

### 3.4 共享包

- `packages/contracts`：API DTO、SSE、Worker 事件和错误类型。
- 纯领域包：Task、Workflow、Policy、Interaction 和状态流转，不依赖 Web、Express、Node 文件系统或数据库。
- 执行协议包：Run Context Package、Worker Capability、Job Lease 和标准 Agent Event。
- 现有 sidecar、platform 和 Agent Runtime 能力继续按原边界复用。

具体包名和文件拆分在对应里程碑的即时 Plan 中确定，但依赖方向必须保持为“应用依赖纯包”，纯包不能导入应用私有实现。

## 4. OD 能力处理矩阵

| OD 能力 | 目标处理 |
|---|---|
| 创建 Project | 保留；新 Task 创建时同步创建 Project |
| Web Chat / SSE | 保留并增加 Task、Run、Stage 来源 |
| 文件树和文件查看 | 保留；持久文件改由对象存储和元数据提供 |
| Artifact 预览与评论 | 保留并关联 Task、Message、Run 和版本 |
| Agent Adapter | 提取后在 Worker 中复用 |
| 标准 `SKILL.md` | 保留并增加 Workspace 安装和 Snapshot |
| Question Form | 保留为 Task Studio 的网页 Interaction 渠道 |
| 本地 SQLite | 替换为 PostgreSQL |
| daemon 直接执行 CLI | 改为控制面投递 Job、Worker 执行 |
| 本地数据目录 | 仅保留本地/开发兼容；SaaS 数据进入正式存储 |
| Electron / packaged | 可保留为可选客户端，不作为 SaaS 必要依赖 |

## 5. 核心数据流

### 5.1 创建需求或 Bug

```text
Create Task Command
→ 鉴权与 Workspace Policy
→ 同一事务创建 Task、Project、Primary Conversation
→ 原始提示词写入第一条 Message
→ 写入 task.created Outbox Event
→ 返回 Task Studio 地址
→ Automation 异步处理
```

### 5.2 AI 执行

```text
Task Event
→ Automation Rule
→ Policy Gate
→ Triage
→ Stage + Job
→ Worker Lease
→ Run Context Package
→ Local AI CLI
→ Standard Run Events
→ Control Plane Transaction
→ Chat / File / Artifact / Checkpoint
```

### 5.3 用户确认

```text
Stage 创建 Interaction
→ Task Studio + 企微 + 邮件投递
→ 验签、身份和权限检查
→ 第一个合法回答完成 Interaction
→ 回答写入 Primary Conversation
→ Stage 从 Checkpoint 恢复
```

## 6. 一致性与故障边界

- API 请求只写 PostgreSQL 事务和 Outbox，不在事务内调用外部系统。
- 队列、Webhook、Worker 事件和通知均按至少一次投递处理。
- 外部副作用使用幂等键，并在本地先保存意图和最终结果。
- Worker 丢失不会丢失 Task、Project、聊天或持久 Artifact。
- 对象存储不可用时禁止把 Artifact 标记为 ready。
- Git、企微或邮件故障不会破坏 Task 状态；失败记录进入可重试投递表。
- 一个 Workspace 的故障、配额或恶意任务不能占用其他 Workspace 的凭据和执行环境。

## 7. 可扩展性

- 控制面服务无本地会话依赖，可水平扩展。
- PostgreSQL 是事务协调点；高频流日志分块写对象存储，避免数据库膨胀。
- 队列按 Workspace、公平性、优先级和能力路由。
- Worker Pool 可按 CLI、操作系统、网络策略和隔离驱动分组。
- 搜索与向量索引是派生服务，不参与核心事务提交。

## 8. 架构非目标

- 不实现通用 BPMN 平台。
- 不自研模型工具循环。
- 不让浏览器直接连接 Worker。
- 不把 Project 文件工作区等同于 Git 仓库。
- 不允许控制面为了方便而在 API 进程中执行客户脚本。
