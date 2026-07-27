# 安全与部署设计

- 状态：已批准的设计基线，待实施验证
- 更新时间：2026-07-27
- 来源：`docs/superpowers/specs/2026-07-26-product-management-and-od-boundary-design.md`
- 依赖：`02-system-architecture.md`、`04-data-storage.md`、`06-worker-and-ai-cli.md`

## 1. 信任边界

```text
Public Client / od CLI / Callback
        ↓ authenticated and authorized command
Control Plane
        ↓ scoped lease + short-lived credentials
Worker Sandbox
        ↓ explicit Resource Binding
Git / AI CLI / deployment / external services
```

浏览器、CLI、Webhook Payload 和 Skill 都是不可信输入。Control Plane 是 Workspace 权限、Task 状态、验收与审计真相源；Worker 只能在当前 Lease 的最小权限内执行，不能直接写业务数据库。外部调用必须验证结果并以幂等记录保护。

## 2. 身份、租户与授权

- 平台管理员创建 Workspace 管理员；Workspace 管理员只管理本 Workspace 成员。登录不提供公开注册。
- Web 使用安全 Session；`od` CLI 使用设备授权或短期 Personal Token；Worker 使用可轮换服务身份。
- 所有请求先解析 Workspace，并由 PostgreSQL RLS 与应用层过滤双重隔离；对象、索引、队列、缓存和日志均携带 Workspace 范围。
- Workspace Policy 决定 Automation 能否创建/分派 Task、启动或继续 Run、发出 Interaction 或观察外部结果。
- 无代码 Workspace 不需要 Git、部署权限或代码资源；它可以使用 Project Studio、Conversation、文件、Artifact、Skill 和受授权的 Task Context。

角色、Membership、Task、Resource、Skill、Capability、请求来源、风险、预算和环境共同参与授权。拒绝响应不得泄露其他 Workspace 的对象存在性。

## 3. Worker、凭据与供应链

- 每个 Worker 同时只服务一个 Workspace；每个 Run 在当前 Lease 下使用独立身份或等价强隔离，目录、进程、环境、临时凭据和网络出口相互隔离。
- Worker 只领取绑定当前 Run 与 Lease 的短期凭据；长期凭据只保存于 Secret Manager，且不得进入 Message、Artifact、Task Context、命令参数或普通日志。
- Lease、Fence Token、资源限额和清理验证防止迟到写入与残留访问；清理失败的 Worker 退出调度。
- 同一 Project 的 Task 私有 File/Artifact 也属于授权边界；Worker、下载、预览、搜索和 Task Context 均校验 Owner Task、Visibility、Version 与 Share Grant，Project 访问权不能替代 Task 授权。
- Git 写入仅允许受 Policy 授权的 Task 分支与远端；未信任 Skill 默认没有 Shell、网络、凭据或 Git 写入能力。
- Skill、脚本、工具链和运行 Snapshot 进入审计；发布版本内容不可变，Capability 扩张必须重新授权。

## 4. 外部效果与生产控制

生产合并和部署是完整支持的交付能力，不是被排除的范围。默认要求人工批准；数据迁移、权限变更和不可逆操作始终要求人工批准。Task 必须先声明交付目标，外部效果以 Result Reference 和意图键去重。

生产验证失败或已触发回滚时，只有在生产验证/回滚属于当前 Task 的声明交付目标或验收标准，或失败明确使目标证据失效时，才阻止完成或使既有 Acceptance 失效并进入返工。以 PR 创建等较早环节为目标的 Task 不因后续关联生产失败而被隐式重开；系统保留结果并创建/关联后续 Task。PR、合并、部署、通知和回滚都必须经过 Capability 授权、审计与幂等检查。

## 5. 审计、部署与恢复

Audit Event 追加记录登录、Membership、Policy Decision、Resource/Credential/Skill 变更、Lease、Task command、Interaction、Artifact、Proposal、Commit、PR、部署、生产验证、回滚、导出和管理员访问。

生产拓扑包含多副本 Web/Control Plane、PostgreSQL、对象存储、持久队列、Secret Manager、搜索索引、独立 Worker Pool、外部集成 Adapter 及集中可观测性。Control Plane 无本地持久状态；Worker 仅使用临时环境。备份、Outbox 重放、对象版本、Git/Knowledge Commit 引用和 Worker 恢复演练必须验证交付目标与验收证据仍可追溯。

公网开放前必须通过跨 Workspace 拒绝、Worker 隔离与清理、Secret 扫描、Artifact XSS、Callback 重放、授权变更、备份恢复、供应链和生产验证/回滚门禁测试。
