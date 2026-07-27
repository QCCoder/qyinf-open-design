# API、事件与兼容协议

- 状态：完整草案，等待统一审核
- 更新时间：2026-07-27
- 依赖：`03-domain-model.md`、`04-data-storage.md`

## 1. Contract 原则

- Web UI 和 `od` CLI 调用同一 `/api/*` 端点与 `packages/contracts` DTO。
- API Handler 负责鉴权、校验、领域服务调用和响应映射；Worker 不直接写业务数据库。
- Project Studio 的聊天、文件和 Artifact API 继续存在，Task Studio 通过引用复用其持久数据。
- 长执行以 Run、Timeline 事件和 SSE 观察，不保持 HTTP 请求直到完成。
- 所有会引发外部副作用的写操作都需要幂等键。
- Requirement、Bug、Task、Project、Conversation、Artifact、Skill、Knowledge 和集成都受 Workspace 范围与授权约束。

## 2. API 分组

| 路径 | 责任 |
|---|---|
| `/api/auth/*` | 登录、会话和身份 |
| `/api/workspaces/*` | Workspace、成员、角色、策略和预算 |
| `/api/product-items/*` | Requirement、Bug、关联、字段、搜索和产品事项聚合 |
| `/api/tasks/*` | Task、Task Context、状态、问题、交付目标、验收、结果和 Timeline |
| `/api/projects/*` | Project 与 Project Studio 的工作空间入口 |
| Project Studio chat/file/artifact APIs | Conversation、Message、聊天 SSE、Project File、Artifact、预览和下载 |
| `/api/knowledge/*` | Knowledge Resource、Citation、Proposal、审核和索引 |
| `/api/skills/*` | Skill Package、Version、Installation、Capability 授权和 Snapshot |
| administration and integrations | 策略、审计、成员、资源、Git、通知、部署和外部 Callback |

新用户能力同时提供 Web 与 `od` CLI 入口；CLI 支持 `--json`，长文本支持 `--prompt-file <path|->`。

## 3. ProductItem、Task 与 Project API

`/api/product-items/*` 分别支持 Requirement 与 Bug 的创建、读取、更新、筛选、关联和 Task 聚合。它们不创建或推进执行状态；Bug 与 Requirement 的关联独立于 Task。

`/api/tasks/*` 创建和维护独立 Task。Task 创建时最多关联一个 Requirement 和一个 Bug，并必须声明交付目标与验收标准。纯人工 Task 可不选择 Project；请求 AI 执行前，Task Service 必须在同一 Workspace 绑定 Project 并创建新的专属 Conversation。

`/api/projects/*` 和既有 Project Studio 接口继续支持独立 Project、普通 Conversation、文件与 Artifact。由普通 Conversation 发起 Task 时，使用显式 Fork/快照操作创建新的专属 Conversation；不得把原 Conversation 原地转换。

## 4. Task Context 与命令 API

Task Context 是对获授权 Skill 的只读视图，至少包含：

- Task、关联 Requirement/Bug、交付目标、验收标准、进度与等待原因。
- Project、专属 Conversation、已确认决策、回答、审批和已有 ResultReference。
- 已授权的 Resource、Skill Snapshot、文件/Artifact 引用和必要的 Run 信息。

Skill 通过以下 command-style writes 回写：

```text
append_progress
ask_user
attach_artifact
report_verification
report_external_result
report_blocked
request_acceptance
suggest_field_change
```

每个命令都必须执行 Workspace/Task authorization、schema validation、idempotency、state preconditions、timeline output 和 audit output。命令只表达请求或事实：Skill 不能直接写 Task 记录、转换 Task state、批准操作、声明完成或扩大资源权限。Task Service 验证后才应用有效变化。

## 5. Project Studio 兼容

- 聊天 API 继续使用 `text/event-stream`；请求包含 Project 与 Conversation，Task 专属 Conversation 还携带 Task 关联。
- Project Studio 只写一次 Message、Project File、Artifact 和 Run history；Task Timeline 与 ResultReference 指向相同记录。
- 旧的本地调用通过 Workspace Adapter 取得权限语义，不能绕过 Task 或 Project 授权。
- AI Run 只在 Task 已绑定 Project 和专属 Conversation 时使用 Task Context；独立 Project 的普通 Run 不伪造 Task。

## 6. Task Timeline Event Envelope

```json
{
  "eventId": "evt_xxx",
  "workspaceId": "ws_xxx",
  "taskId": "task_xxx",
  "projectId": "project_xxx",
  "conversationId": "conversation_xxx",
  "sequence": 18,
  "type": "task.result_reported",
  "actor": { "type": "skill", "id": "skill_xxx" },
  "correlationId": "run_xxx",
  "causationId": "cmd_xxx",
  "idempotencyKey": "result:run_xxx:verification:v3",
  "occurredAt": "2026-07-27T10:00:00Z",
  "payloadVersion": 1,
  "payload": {}
}
```

未绑定的纯人工 Task 可有 `projectId` 与 `conversationId` 为 `null`；已启动 AI 的 Task Event 必须同时携带两者。未知非关键事件可以忽略；未知的状态或验收变更事件必须停止投影并报警。

基础 Timeline 事件集合包含 `product_item.linked`、`task.created`、`task.updated`、`task.project_bound`、`progress.appended`、`question.asked`、`artifact.attached`、`verification.reported`、`external_result.reported`、`task.blocked`、`acceptance.requested`、`acceptance.recorded`、`task.state_changed`、`run.started`、`run.finished` 和 `policy.denied`。完整 Audit Event 另行保存。

## 7. SSE、Worker 与 Callback

- Task Studio 订阅 Task 与其 Project Studio 引用的合并事件流；事件带稳定 Cursor，浏览器可用 `Last-Event-ID` 或 Query Cursor 恢复并去重。
- 服务端先从持久 Event Store 补发，再切换实时流；Keepalive 不参与业务 Sequence。
- Worker 以服务身份获取短期授权、上报 Run Event/文件清单和结果意图；控制面验证 Lease、Hash、权限及外部效果去重后，才接受结果。
- Git Webhook、通知和邮件入站先验签并写 Inbox Receipt，再异步处理；自然语言回答只有在明确关联且通过 Workspace 权限后才进入 Task 专属 Conversation。

## 8. 幂等、并发与错误

- Task command：Workspace + Task + command idempotency key。
- Artifact：Run + Artifact 类型 + 内容版本。
- 外部结果：Task + 结果类型 + 外部服务商标识或意图键。
- PR、部署与通知：Task + Resource/目标 + 预期副作用标识。
- Callback：Provider + Delivery ID。

可变聚合使用 `If-Match` 或 Body Version；冲突返回当前版本和稳定错误码。错误不得泄露其他 Workspace 的存在、文件路径、凭据或 Worker 环境。

```json
{
  "error": {
    "code": "TASK_VERSION_CONFLICT",
    "message": "任务已经被其他操作更新",
    "retryable": false,
    "correlationId": "corr_xxx",
    "details": {}
  }
}
```
