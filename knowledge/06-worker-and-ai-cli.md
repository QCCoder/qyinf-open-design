# Worker 与本地 AI CLI

- 状态：已批准的设计基线，待实施验证
- 更新时间：2026-07-27
- 来源：`docs/superpowers/specs/2026-07-26-product-management-and-od-boundary-design.md`
- 依赖：`02-system-architecture.md`、`05-api-and-events.md`

## 1. 原则

- 系统复用 OD Agent Adapter 调用现有 AI CLI，不自研通用 Agent。
- Worker 是隔离执行环境，不是 ProductItem、Task、验收或审计的真相源。
- Worker 只处理当前 Run 所授权的 Workspace、Task、Project、Conversation 和资源。
- 所有持久输出回传 Project Studio 或 Task Service；Worker 不直接写业务数据库。
- CLI 差异由 Capability 与 Adapter 处理，不进入产品事项或 Task 状态模型。

## 2. 唯一执行路径

```text
1. Task Service assembles authorized Task Context.
2. Project Studio starts a Skill/AI CLI Run in the dedicated Conversation.
3. Worker executes with short-lived credentials.
4. Project Studio persists messages, files, Artifacts, and Run history.
5. Skill submits Task commands.
6. Task Service validates and applies valid changes.
```

AI 执行前，Task 必须已绑定同一 Workspace 下的 Project 和专属 Conversation。纯人工 Task 不进入此路径，可保持未绑定。

执行不能继续时，Task Service 记录等待或阻塞原因。失败处理在同一 Task 专属 Conversation 创建新的 Run，并保留旧 Run 与其输出；产品不暴露可配置重试或通用编译器。

## 3. Worker 注册、调度与隔离

Worker 周期上报 ID、版本、健康、容量、操作系统、工具链、已安装 AI CLI、Adapter Capability、Sandbox Driver、可服务 Workspace/区域/网络策略与当前负载。调度器只为满足全部授权和能力条件的 Run 分配 Worker。

`ExecutionSandbox` 统一提供 `prepare`、`mountResources`、`injectCredentials`、`runProcess`、`collectChanges`、`terminate` 与 `destroy`。隔离实现可使用独占 Worker 机器或独立系统用户；无论实现如何，都必须限制目录、进程、凭据、网络出口和执行时间。

Worker 通过 Lease 和 Fence Token 证明当前写入权。失联或取消后授权失效，迟到写入被拒绝；环境清理失败进入运维隔离队列。

## 4. Authorized Task Context

Task Service 组装不可变、最小必要的 Context，包含：

- Task、关联 Requirement/Bug、交付目标、验收标准、已确认决策、问题和已有 ResultReference。
- Project、专属 Conversation 摘要、必要 Message 引用，以及只包含 `project_global`、当前 Task 所有或显式共享给当前 Task 版本的 Project File/Artifact 索引。
- 已批准的 Resource Binding、代码/Knowledge 版本、Skill Snapshot、AI CLI Capability、预算、超时和网络策略。
- 已批准的外部副作用范围与必要的审核信息。

Context 不包含长期凭据或无关完整聊天。大型内容使用有签名引用与 Hash；旧聊天可由带来源的 Summary Artifact 压缩，但不能覆盖原始 Message。

## 5. Skill、CLI 与消息持久化

Prompt 组合优先级为：产品安全和权限约束、Task Context、已确认的产品事项/交付目标/验收信息、资源与 Knowledge 引用、Skill Snapshot，以及用户当前输入。CLI 原生支持 Skill 时优先原生装载，否则以 Prompt 或项目指令文件注入；Run 始终保存相同的 Skill Snapshot。

Adapter 统一输出 `text_delta`、`assistant_message`、`tool_started`、`tool_finished`、`file_changed`、`question_requested`、`usage`、`warning` 与 `run_finished`。Project Studio 持久化消息、文件、Artifact 和 Run history；未验证的 CLI 文本不能直接解释为 Task 状态。

## 6. 资源、文件与结果

- 每个 Resource Binding 固定到 Commit、角色和访问模式；代码与 Knowledge 分别授权，读写限制由 Sandbox 强制。
- 可写代码资源从固定基线创建 Task 分支；多仓库分别记录基线、验证、Commit 和 PR。
- Worker 观察文件变化并计算 Hash；普通文件成为 Project File Version，满足产物契约的文件集合成为 Artifact。Task Run 输出默认写为当前 Task 的 `task_private`，Worker 无权创建 Share Grant 或提升为 `project_global`。
- 上传、Hash 验证与数据库提交完成后，Artifact 才可 ready。
- Skill 通过 `attach_artifact`、`report_verification`、`report_external_result` 等 Task commands 提交事实；Task Service 写入 ResultReference、Timeline 和审计。

PR、部署、通知和回滚等外部效果在执行前检查已有 ResultReference 与 `external_effects` 去重记录。任何单一结果都不默认使 Task 完成；Task Service 依据声明的交付目标和验收证据判断。

## 7. 取消、失联与安全恢复

- 用户取消后，控制面撤销 Lease 与临时授权；Worker 终止 CLI 并上报最后事件。
- Worker 失联后 Lease 到期；新的 Run 可在同一 Task 专属 Conversation 继续，重新检出固定资源并检查已有消息、Artifact、Commit、PR 与外部效果。
- 无法安全重复的副作用保留为待处理事实，等待有权主体决定，而非自动重做。
- 恢复 Run 重新组装当前 Task Context；不得因为复用同一 Project 沙箱、路径或缓存而带入其他 Task 私有 File/Artifact。
- 本地开发可在单机运行控制面和 Worker，但仍使用正式 Worker 协议；生产环境必须以独立身份和权限运行。
