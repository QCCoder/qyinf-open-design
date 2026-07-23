# Worker 与本地 AI CLI

- 状态：完整草案，等待统一审核
- 更新时间：2026-07-23
- 依赖：`02-system-architecture.md`、`05-api-and-events.md`

## 1. 原则

- 系统不自研通用 Agent，复用 OD Agent Adapter 调用现有 AI CLI。
- Worker 是执行环境，不是业务真相源。
- Worker 只处理当前 Lease 授权的 Workspace、Task、Run 和资源。
- 所有输入可重建，所有持久输出必须回传控制面。
- CLI 差异通过 Capability 和 Adapter 处理，Workflow 不直接判断 CLI 品牌。

## 2. Worker 注册与调度能力

Worker 周期上报：

- Worker ID、运行版本、健康状态和容量。
- 操作系统、CPU、内存、磁盘和工具链标签。
- 已安装 AI CLI、版本、认证状态和 Adapter Capability。
- 是否支持结构化事件、Resume、原生 Skill、工具调用和权限模式。
- 可用 Sandbox Driver。
- 允许服务的 Workspace、区域和网络策略。
- 当前 Lease 和负载。

Scheduler 只把 Job 分配给满足全部 Required Capability 的 Worker。认证失效、版本不兼容或资源不足的 Worker 不参与调度。

## 3. ExecutionSandbox

Worker 通过统一 `ExecutionSandbox` 接口创建执行环境：

- `prepare`
- `mountResources`
- `injectCredentials`
- `runProcess`
- `collectChanges`
- `terminate`
- `destroy`

首期支持独占 Worker 机器或独立系统用户。一个 Worker 同一时间只执行一个 Workspace 的 Job，避免不同租户共同驻留。后续可以增加容器或虚拟机 Driver，而不改变 Workflow、API 和 Run Event。

即使使用独占机器，也必须限制工作目录、进程、凭据、网络出口和执行时间。CLI 自带权限系统是额外防线，不是唯一隔离措施。

## 4. Run Context Package

每个 Run 生成不可变 Context Package，至少包含：

- Package Version、Task、Project、Stage、Run 和 Correlation ID。
- 原始目标、Task Type 和受 Schema 校验的字段。
- 已确认的需求、决策、审批和待完成验收标准。
- 当前 Stage 输入、前置 Checkpoint 和输出 Contract。
- 主聊天摘要、最近必要消息和引用 Message ID。
- Project File 与 Artifact 索引。
- Resource Binding：仓库、Commit、角色和访问模式。
- Knowledge Citation：文件、Commit、片段 Hash 和索引版本。
- Workflow Version 与 Skill Snapshot。
- CLI Capability 要求、预算、超时和网络策略。
- 允许的外部副作用和审批 Gate。

Context Package 不包含长期凭据或无关完整聊天。大型内容使用签名引用和 Hash。

## 5. 上下文预算

为避免上下文过长：

1. 原始 Prompt、已确认决策和当前验收标准始终保留。
2. 最近消息按 Stage 需要选择，不固定截取全部历史。
3. 旧聊天通过带来源的 Summary Artifact 压缩。
4. Knowledge 由 Skill 检索后只注入相关片段。
5. 代码优先由 CLI 在仓库中按需读取，不预先注入大文件。
6. Artifact 注入索引和摘要，需要时再取内容。
7. 每次 Context Assembly 保存选择理由和 Token 预算。

Summary 不能覆盖原始 Message；用户可以查看来源。

## 6. 资源准备

- 所有 Resource Binding 固定到 Commit。
- 代码与 Knowledge 使用不同逻辑挂载角色，不要求物理目录对用户可见。
- `read-only` 资源由 Sandbox 强制禁止写入。
- `read-write` 代码仓库从固定基线创建 Task Branch。
- `propose-only` Knowledge 允许生成 Diff，但不能推送主分支。
- 多仓库任务分别记录基线、分支、验证和 PR。
- Worker 启动 CLI 前再次验证实际检出 Commit 和目录 Hash。

## 7. Skill 装载与 Prompt 组合

Prompt 组合顺序：

1. 产品安全与权限约束。
2. Workflow Stage 指令和输出 Contract。
3. Workspace Policy 与 Resource Binding。
4. 已确认 Design / Knowledge 引用。
5. Skill Snapshot 主体和所需 references。
6. Task Context 与用户当前输入。

CLI 原生支持 Skill 时优先原生装载；否则通过 Prompt 或项目指令文件注入。无论方式如何，Run 都保存相同 Skill Snapshot。

## 8. Agent Adapter

复用 OD Adapter 的检测、启动、取消、Resume 和流解析能力。标准能力包括：

- `structured_stream`
- `resume`
- `native_skill_loading`
- `tool_use`
- `surgical_edit`
- `permission_mode`
- `context_window_hint`

Adapter 输出统一 Event：

- `text_delta`
- `assistant_message`
- `tool_started`
- `tool_finished`
- `file_changed`
- `question_requested`
- `usage`
- `warning`
- `run_finished`

Worker 不把 CLI 的未验证文本直接解释为 Task 状态；控制面根据标准 Event 和 Workflow Contract 更新。

## 9. 文件与 Artifact

- Worker 观察文件变化并计算 Hash。
- 普通文件同步为 Project File Version。
- 只有满足 Artifact Contract 的文件集合才创建 Artifact。
- 上传成功、Hash 验证和数据库提交完成后，Artifact 才进入 ready。
- 原型预览文件不得获得宿主页面权限。
- stdout/stderr 分块上传，敏感内容先脱敏。

## 10. 多仓库交付

每个可写代码 Resource 独立执行：

1. 检查工作树变化。
2. 运行仓库对应验证。
3. 生成 Diff 和验证 Artifact。
4. 创建 Commit。
5. 推送 Task Branch。
6. 创建 Draft 或 Ready PR。

任何仓库失败都不能伪装成整体成功。Workflow 可以要求全部成功，也可以产生部分完成并等待人工决策。

## 11. Checkpoint 与恢复

Checkpoint 保存：

- Context Package Hash。
- 已成功输出和 Artifact 引用。
- 已完成外部副作用及服务商 ID。
- Resource Head Commit。
- 下一个安全恢复点。

新 Worker 恢复时重新检出资源并验证 Hash。恢复前检查已有 Message、Artifact、Commit、PR 和 Interaction，避免重复副作用。

## 12. 取消和失联

- 用户取消 Task 后，控制面撤销 Lease 和临时授权。
- Worker 收到取消信号后终止 CLI 子进程并上报最后事件。
- Worker 失联后 Lease 到期；旧 Fence Token 的迟到写入被拒绝。
- 无法安全重试的外部副作用把 Stage 置为 waiting_approval，而不是自动重做。
- Run 环境清理失败进入运维队列并隔离 Worker。

## 13. 本地开发与生产

本地开发可以由单机同时运行控制面和 Worker，但仍通过正式 Worker Protocol 通信。生产环境中二者必须以独立身份和权限运行，不能依赖共享进程内状态或隐式本地文件。
