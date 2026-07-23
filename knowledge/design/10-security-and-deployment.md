# 安全与部署设计

- 状态：完整草案，等待统一审核
- 更新时间：2026-07-23
- 依赖：`02-system-architecture.md`、`04-data-storage.md`、`06-worker-and-ai-cli.md`

## 1. 信任边界

```text
Public Client
    │ authenticated request
    ▼
Control Plane
    │ scoped lease + short-lived credentials
    ▼
Worker Sandbox
    │ explicit Resource Binding
    ▼
Git / Package / AI CLI / External Services
```

- 浏览器、CLI、Webhook Payload 和 Skill 都是不可信输入。
- 控制面是权限和状态真相源，但不能执行客户代码。
- Worker 可以执行代码，但只能使用当前 Lease 的最小授权。
- Git、企微、邮件和对象存储都是外部系统，调用结果必须验证和幂等记录。

## 2. 身份与会话

- Web 使用安全 Cookie Session 或等价 OIDC Session。
- `od` CLI 使用设备授权或短期 Personal Token，不复用浏览器 Cookie。
- Worker 使用独立服务身份和可轮换证书。
- Integration Callback 使用服务商签名和防重放时间窗口。
- 高风险审批可以要求近期重新认证。
- Session、Token 和 Worker Credential 都保存颁发时间、过期时间和撤销状态。

## 3. 权限模型

角色提供默认权限，Policy 根据以下上下文做最终决策：

- User、Membership 和 Role。
- Workspace。
- Task、Resource、Skill 和 Interaction。
- Action、Capability 和访问模式。
- 自动化或人工来源。
- 风险、预算、时间和环境。

敏感操作包括：

- 管理成员和凭据。
- 授予 Git 写权限或网络能力。
- 安装未信任 Skill。
- 批准原型和 Plan。
- 推送 Commit、创建 PR。
- 合并 Knowledge Proposal。
- 导出或删除数据。

首期始终禁止 AI 自动合并代码 PR 和生产部署。

## 4. Worker 隔离

`ExecutionSandbox` 提供可替换驱动。初期不强制 Docker，但必须满足：

- 一个 Worker 同一时间只处理一个 Workspace。
- 每个 Job 使用独立操作系统身份或等价强隔离。
- 工作目录、进程组、环境变量和临时凭据相互隔离。
- 资源限制覆盖 CPU、内存、磁盘、进程数和最长时间。
- 网络出口按 Policy 限制。
- Job 完成后验证清理；清理失败的 Worker 退出调度并等待重置。
- Worker 定期重建或重新镜像，不能永久累积客户文件。

容器或虚拟机 Driver 用于提高密度和强化隔离，但不是业务层依赖。无论 Driver 如何，Control Plane 和 Worker Protocol 不变。

## 5. 凭据

- 长期凭据只进入 Secret Manager。
- 控制面数据库保存引用和权限元数据。
- Worker 使用 Job Scope 的短期凭据。
- 凭据不能写入 Message、Artifact、Context Package、命令参数或普通日志。
- 日志和文件上传前执行密钥扫描。
- Membership、Resource Binding、Lease 或 Integration 撤销时及时撤销可撤销 Token。
- 无短期 Token 的 CLI 登录目录必须由机器管理员管理，并限制 Worker 可服务范围。

## 6. Git 与供应链

- Clone URL 和 Host 必须匹配 Resource 配置。
- Known Host、TLS 和服务商身份必须校验。
- Git 写入仅允许 Task Branch 和 Policy 允许的远端。
- 依赖安装遵守网络、Registry 和 Lockfile Policy。
- 未信任 Skill 默认不能使用 Shell、网络、凭据或 Git 写入。
- Skill、Workflow、脚本和工具版本进入 Snapshot 与 Audit。
- Worker 镜像或机器工具链有清单、签名和漏洞扫描。

## 7. Web 与 Artifact 安全

- Artifact 预览继续使用隔离 iframe，不允许访问宿主 Cookie、父 DOM 或 Workspace Token。
- HTML/JS Artifact 使用独立 Origin 或严格 Sandbox。
- 下载响应设置安全 Content-Type 和 Content-Disposition。
- Markdown、日志、Diff 和富文本进行 XSS 清洗。
- 上传文件检查大小、类型、压缩炸弹和恶意内容。
- 签名 URL 短期有效且绑定 Workspace 授权。

## 8. 多租户数据库与对象存储

- 每次请求先解析 Workspace，再进入领域服务。
- PostgreSQL RLS 和应用过滤双重隔离。
- 缓存 Key 必须包含 Workspace。
- 对象存储、搜索、队列和日志均携带 Workspace 标签。
- 错误信息不能暴露其他租户 ID、标题、路径或存在性。
- 运维查询和支持访问必须使用审计的临时授权。

## 9. 审计

审计事件至少覆盖：

- 登录、Token 和 Membership。
- Policy Decision 和权限拒绝。
- Resource、Credential、Skill 和 Workflow 变更。
- Worker Lease、命令、网络策略和 Sandbox Driver。
- Interaction 投递、身份验证和回答。
- Artifact 审批、Commit、PR 和 Knowledge Merge。
- 数据导出、删除、恢复和管理员访问。

Audit Event 追加写入、不可由普通 Workspace 成员删除。

## 10. 公网部署拓扑

生产环境包含：

- CDN / Load Balancer。
- Web 与 Control Plane 多副本。
- 托管 PostgreSQL。
- S3 兼容对象存储。
- 持久队列。
- Secret Manager。
- 搜索与向量索引。
- 独立 Worker Pool。
- 企微、邮件和 Git Integration Adapter。
- 集中日志、指标、Trace 和告警。

控制面无本地持久状态。Worker 只使用临时执行环境。开发环境可以单机运行，但必须走相同 Contract。

## 11. 可用性与恢复

- Control Plane 多副本并通过健康检查摘除故障实例。
- 队列和 Outbox 支持重放。
- PostgreSQL 定期备份并验证时间点恢复。
- 对象存储启用版本或不可变备份。
- Worker 故障通过 Lease 和 Checkpoint 恢复。
- Git 和 Knowledge 的 Commit 引用支持外部真相恢复。
- 定期执行跨数据库、对象存储和 Git 的恢复演练。

## 12. 可观测性

统一 Correlation ID 贯穿：

```text
HTTP Command
→ Task Event
→ Automation Decision
→ Job
→ Worker Run
→ CLI Event
→ Artifact / Interaction / PR
```

指标包括：

- API 延迟和错误率。
- Outbox、队列和 Worker Lease 延迟。
- Stage 成功率、重试和阻塞原因。
- CLI 版本、认证和解析错误。
- Artifact 上传和对象一致性。
- Interaction 投递与回答延迟。
- Workspace 预算和配额。

日志默认脱敏，不记录 Prompt 全文、代码全文和凭据。

## 13. 安全上线门禁

公网开放前必须通过：

- 跨 Workspace 数据访问测试。
- Worker 逃逸和残留文件测试。
- Secret 泄露扫描。
- Artifact XSS 和下载安全测试。
- Webhook 重放与 Interaction 越权测试。
- 备份恢复和 Worker 故障演练。
- 依赖、Skill 和 Worker 镜像供应链检查。
