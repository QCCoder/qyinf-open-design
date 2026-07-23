# 数据与存储设计

- 状态：完整草案，等待统一审核
- 更新时间：2026-07-23
- 依赖：`03-domain-model.md`

## 1. 真相源分工

| 数据 | 真相源 | 说明 |
|---|---|---|
| Workspace、Task、Project 元数据 | PostgreSQL | 事务状态 |
| Conversation、Message、Stage、Interaction | PostgreSQL | 有序、可查询、可审计 |
| Task Event、Audit Event | PostgreSQL | 追加记录 |
| Project File 内容、附件和大型日志 | 对象存储 | 数据库保存版本和对象引用 |
| Artifact 元数据 | PostgreSQL | 内容可以引用对象或 Git |
| 代码 | 外部 Git 仓库 | Commit 是版本引用 |
| 长期 Knowledge | Git Knowledge 仓库 | 审核合并后才可信 |
| Git、渠道和服务凭据 | Secret Manager | 数据库只保存引用 |
| 全文与向量索引 | 派生索引服务 | 可删除重建 |
| Worker 临时文件 | 执行环境 | Run 结束后销毁 |

## 2. PostgreSQL 逻辑表

### 身份与租户

- `users`
- `workspaces`
- `memberships`
- `workspace_policies`
- `workspace_sequences`

### Project 与 Task

- `tasks`
- `task_type_schemas`
- `projects`
- `conversations`
- `messages`
- `project_files`
- `project_file_versions`
- `artifacts`
- `artifact_files`
- `task_events`

### Workflow 与执行

- `workflow_definitions`
- `workflow_versions`
- `workflow_instances`
- `stage_instances`
- `runs`
- `jobs`
- `job_leases`
- `checkpoints`
- `run_events`
- `run_context_packages`

### 资源、Skill 与交付

- `resources`
- `resource_credentials`
- `resource_bindings`
- `skill_installations`
- `skill_snapshots`
- `pull_requests`
- `knowledge_proposals`
- `knowledge_indexes`

### 自动化与外部渠道

- `automation_rules`
- `policy_decisions`
- `interactions`
- `interaction_deliveries`
- `interaction_answers`
- `integration_connections`
- `notification_deliveries`
- `external_effects`
- `outbox_events`
- `inbox_receipts`
- `audit_events`

实际迁移可以分里程碑创建表，但 Contract 不能用多个相互矛盾的临时模型。

## 3. 多租户隔离

- 所有 Workspace 业务表包含非空 `workspace_id`。
- 应用查询必须显式携带 Workspace；禁止提供无 Workspace 的通用 Repository 方法。
- PostgreSQL Row Level Security 作为纵深防御，不替代应用鉴权。
- 使用连接池时以事务级上下文设置 Workspace，事务结束自动清除。
- 对象存储对象引用包含不可猜测 ID，下载使用短期签名 URL。
- 搜索和向量查询先过滤 Workspace 与 Resource Binding，再返回内容。
- 备份、导出和删除任务按 Workspace 可审计执行。

## 4. 事务和事件

业务命令在同一个 PostgreSQL 事务内：

1. 检查权限和聚合版本。
2. 修改当前状态。
3. 追加 Task Event 或 Audit Event。
4. 写入 Outbox Event。
5. 提交事务。

Outbox Publisher 在事务外投递队列、SSE、Webhook 和通知。消费者把消息 ID 写入 Inbox Receipt 后再处理，保证至少一次投递下的幂等。

Task Event 使用 Task 内递增 Sequence。Sequence 由数据库锁定 Task 或原子计数器分配，不能由 Worker 自行生成。

## 5. Message 与流日志

- 用户和 Assistant 最终消息保存在 PostgreSQL。
- 高频 Token Delta 和 stdout/stderr 按 Run 分块写对象存储。
- Run Event 保存类型、时间、摘要和分块引用，支持实时订阅和事后重放。
- 工具调用保存输入摘要、结果、权限决策和关联文件，不默认长期保存敏感明文。
- 聊天摘要是派生 Artifact，不能替代原始 Message。

## 6. Project File 与 Artifact

Project File 使用稳定逻辑路径和版本表，内容写对象存储。写入顺序：

1. 上传临时对象并校验 Hash。
2. 数据库事务创建 File Version。
3. 成功后发布文件变更事件。
4. 异步清理无引用临时对象。

Artifact 进入 `ready` 前必须验证全部文件版本存在。新版本不会覆盖旧版本；通过 `supersedes_artifact_id` 形成版本链。

## 7. Git 资源

- Resource Source 支持 `remote_git` 和 `managed_git`。
- 连接远程 Git 时只保存服务商身份、仓库引用和凭据引用。
- 上传代码或 Knowledge 压缩包时，Import Service 完成路径、安全和大小检查，然后创建私有受管 Git 仓库和初始 Commit；后续流程仍只使用 Git Resource。
- 本地/桌面模式的文件夹导入属于兼容能力，公网 SaaS Worker 不能直接依赖用户电脑路径。
- 数据库不镜像完整 Git 内容，只保存 Resource、Commit、分支、PR 和索引引用。
- Worker 每个 Run 按 Resource Binding 检出固定 Commit。
- 可写资源从固定 Commit 创建任务分支。
- Knowledge Proposal 从固定基线 Commit 生成，基线变化时必须重新合并或标记冲突。
- Git Webhook 只触发同步和索引任务，不能直接改变 Task 的已完成 Run Snapshot。

## 8. Secret Manager

- 数据库保存 Secret Reference、用途、Workspace、版本和轮换状态。
- Worker 通过一次性授权换取短期凭据。
- 凭据不得写入 Run Context Package、聊天、Artifact 或普通日志。
- 撤销 Membership、Resource 或 Job 时同步撤销可撤销凭据。
- 无法提供短期 Token 的服务商使用 Worker 注入的临时凭据文件，并在 Run 后销毁。

## 9. Knowledge 索引

索引键至少包含：

- Workspace ID
- Knowledge Resource ID
- Git Commit
- 文件路径
- Chunk ID
- 权限标签
- 内容 Hash
- Embedding Model Version

索引状态与 Git Commit 一一对应。未合并分支和 Proposal 不进入默认可信索引，但可以在审核界面建立临时 Diff 索引。

## 10. 保留与恢复

- Task、Message、Approval、Audit Event 和外部副作用记录不物理删除。
- 高频 Run Delta、临时预览和构建缓存按 Workspace Policy 过期。
- Artifact 和 Project File 删除采用软删除与延迟清理。
- PostgreSQL 执行时间点恢复；对象存储启用版本或不可变备份策略。
- 定期执行数据库引用与对象存储对象的一致性扫描。
- 恢复演练必须验证 Task Event Sequence、Artifact Hash 和 Git Commit 引用。

## 11. OD 数据迁移

1. 为现有用户创建默认 Workspace。
2. 导入现有 OD Project、Conversation、Message、File 和 Artifact。
3. 历史 Project 默认保持“未关联 Task”，不伪造需求或 Bug。
4. 用户可以显式把历史 Project 转成 Task；转换只增加管理外壳，不复制聊天和文件。
5. 保存旧 ID 到新 ID 的迁移映射，保证链接和导入重试幂等。
6. 导入校验通过前保留原数据只读副本。

迁移不能重新定义 OD daemon 数据目录；具体本地路径继续遵守仓库根 `AGENTS.md` 的唯一数据目录 Contract。
