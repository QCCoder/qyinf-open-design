# API、事件与兼容协议

- 状态：完整草案，等待统一审核
- 更新时间：2026-07-23
- 依赖：`03-domain-model.md`、`04-data-storage.md`

## 1. Contract 原则

- Web UI 和 `od` CLI 调用同一 `/api/*` 端点。
- 共享 DTO、SSE Event、Worker Event 和 Error Shape 定义在 `packages/contracts`。
- API Handler 只负责鉴权、校验、调用领域服务和映射响应。
- 长任务通过 Command + Event 工作，不保持同步 HTTP 请求直到执行结束。
- 所有创建外部副作用的命令接受幂等键。
- 现有 OD Project、Chat、File API 通过兼容层迁移，不复制业务数据。

## 2. API 分组

| 路径 | 责任 |
|---|---|
| `/api/auth/*` | 登录、会话和身份 |
| `/api/workspaces/*` | Workspace、成员、角色、策略和预算 |
| `/api/tasks/*` | 需求/Bug、状态、Stage、审批和 Timeline |
| `/api/projects/*` | OD Project、Conversation 和文件工作区 |
| `/api/chat` | 保留 SSE 聊天入口，增加 Task/Project 关联 |
| `/api/artifacts/*` | Artifact、版本、预览和下载 |
| `/api/resources/*` | 远程 Git 连接、压缩包导入、代码仓库、Knowledge 和 Binding |
| `/api/skills/*` | 安装、授权、版本和 Snapshot |
| `/api/workflows/*` | Workflow 定义、版本和实例 |
| `/api/automations/*` | Rule、Policy 测试和执行记录 |
| `/api/interactions/*` | 问题、审批、回答和投递状态 |
| `/api/integrations/*` | Git、企微、邮件和其他连接 |
| `/api/workers/*` | Worker 注册、能力、Lease、事件和结果 |
| `/api/audit/*` | 权限受控的审计查询与导出 |

新能力必须同时提供 UI 和 `od` CLI 入口；CLI 支持 `--json`，长文本支持 `--prompt-file <path|->`。

## 3. Task 与 Project 创建

`POST /api/tasks` 在一个事务中：

1. 验证 Workspace 权限、Task Type Schema 和幂等键。
2. 创建 Task。
3. 创建 Project。
4. 建立唯一 Task-Project 关系。
5. 创建 Primary Conversation。
6. 把原始 Prompt 写为第一条 Message。
7. 追加 `task.created` Event 与 Outbox。

响应立即返回 Task、Project 和导航地址。Automation 异步处理，不能延长创建请求。

`POST /api/projects` 继续支持纯 OD Project。它创建的 Project 可以没有 Task。

## 4. Chat 与文件兼容

- `/api/chat` 继续返回 `text/event-stream`。
- 请求至少包含 Project；Task Project 同时携带 Task。
- Chat Service 写 Message 和 Project File，Task Timeline 通过相同记录投影，不复制消息。
- 文件 API 使用 Project File Version；URL 和 UI 行为尽量保持 OD 兼容。
- 当前不具备 SaaS 权限语义的旧调用必须经过 Workspace Adapter，不允许绕过鉴权。

## 5. Task Event Envelope

```json
{
  "eventId": "evt_xxx",
  "workspaceId": "ws_xxx",
  "taskId": "task_xxx",
  "projectId": "project_xxx",
  "sequence": 18,
  "type": "artifact.ready",
  "actor": { "type": "worker", "id": "worker_xxx" },
  "correlationId": "run_xxx",
  "causationId": "evt_previous",
  "idempotencyKey": "artifact:run_xxx:prototype:v3",
  "occurredAt": "2026-07-23T10:00:00Z",
  "payloadVersion": 1,
  "payload": {}
}
```

Event Type 必须使用版本化 Payload。未知非关键 Event 可以忽略；未知状态变更 Event 必须停止投影并报警。

## 6. 首期事件目录

- `task.created`
- `task.updated`
- `task.state_changed`
- `project.created`
- `message.added`
- `project_file.version_created`
- `artifact.ready`
- `artifact.approved`
- `workflow.selected`
- `stage.queued`
- `stage.started`
- `stage.waiting`
- `stage.succeeded`
- `stage.failed`
- `run.started`
- `run.event`
- `run.finished`
- `job.leased`
- `job.lease_lost`
- `interaction.requested`
- `interaction.delivered`
- `interaction.answered`
- `interaction.expired`
- `pull_request.created`
- `knowledge_proposal.created`
- `knowledge_proposal.merged`
- `automation.matched`
- `policy.denied`

Task Timeline 只展示对用户有意义的 Event；完整 Event 仍可供审计和调试。

## 7. SSE 恢复

- Task Studio 订阅 Task 和 Project 的合并事件流。
- Event 带稳定 Cursor；浏览器通过 `Last-Event-ID` 或 Query Cursor 恢复。
- 服务端先从持久 Event Store 补发，再切换实时流。
- Client 根据 Event ID 去重。
- Keepalive 不参与业务 Sequence。
- SSE 断线不影响 Worker 和 Workflow 执行。

## 8. Worker 协议

Worker 使用服务身份：

1. 注册或刷新 Capability。
2. 请求与自身能力匹配的 Job。
3. 获得 Lease、Fence Token 和短期访问授权。
4. 定期 Heartbeat。
5. 分批上报 Run Event 和文件清单。
6. 上传 Artifact 后上报完成意图。
7. 控制面验证 Lease、Hash 和副作用后完成 Run。

迟到 Worker 的 Fence Token 失效后，所有写入返回不可重试冲突。Worker 不能直接写业务数据库。

## 9. 外部 Callback

- Git Webhook、企微 Callback 和邮件入站使用独立公开端点。
- 先验签并写 Inbox Receipt，再异步执行业务逻辑。
- Callback Body 原文加密或按最小需要保留，敏感字段脱敏。
- Interaction 回答必须同时验证 Interaction Token、Workspace 身份和回答权限。
- 无法明确关联的自然语言回复不进入 Task，返回待处理 Interaction 选择入口。

## 10. 幂等与并发

- 创建命令：Workspace + Client Idempotency Key。
- Stage Job：Task + Stage + Input Snapshot Hash。
- Artifact：Run + Artifact Type + Version。
- PR：Task + Resource + Head Branch + Base Commit。
- Interaction Answer：Interaction + Answer Version。
- Webhook：Provider + Delivery ID。

聚合更新要求 `If-Match` 或 Body Version；冲突返回当前版本和稳定错误码。

## 11. Error Shape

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

错误信息不能泄露其他 Workspace 的存在、文件路径、凭据或 Worker 环境。
