# 数据与存储设计

- 状态：已批准的设计基线，待实施验证
- 更新时间：2026-07-27
- 来源：`docs/superpowers/specs/2026-07-26-product-management-and-od-boundary-design.md`
- 依赖：`03-domain-model.md`

## 1. 真相源分工

| 数据 | 真相源 | 说明 |
|---|---|---|
| Workspace、ProductItem、Task、Project 元数据 | PostgreSQL | 当前业务状态与约束 |
| Conversation、Message、文件和 Artifact 元数据 | PostgreSQL | Project Studio 的有序元数据和访问控制 |
| Task Timeline、Audit、Run 与外部效果历史 | PostgreSQL | 追加事件与审计 |
| Project File 内容、附件、Artifact 内容和大型日志 | 对象存储 | 不可变内容；数据库保存版本和对象引用 |
| 代码 | 外部或受管 Git 仓库 | Commit 是版本引用 |
| 可信 Knowledge | Git Knowledge 仓库 | 审核合并后才进入可信索引 |
| 凭据 | Secret Manager | 数据库仅保存受控引用 |
| 全文与向量检索 | 派生索引 | 可删除并从事实源重建 |
| Worker 临时文件 | 隔离执行环境 | Run 完成后销毁 |

PostgreSQL 保存当前业务状态和审计/事件历史；对象存储承载大型不可变内容；Git 保存代码和可信 Knowledge；搜索索引不是业务真相源。

## 2. PostgreSQL 逻辑表

### 身份、租户与管理

- `users`、`workspaces`、`memberships`、`workspace_policies`、`workspace_sequences`
- `integration_connections`、`resource_credentials`、`audit_events`

### 产品事项与 Task

- `product_items`
- `requirements`
- `bugs`
- `workspace_labels`
- `product_item_labels`
- `bug_requirement_associations`
- `task_product_items`
- `tasks`
- `task_result_references`
- `task_acceptances`
- `task_events`

`product_items` 保存共同身份、Workspace、可读编号、`creator_membership_id`、可空 `owner_membership_id`、`lifecycle_state`、`resolution`、关闭/归档时间、乐观并发版本和通用索引字段；`requirements` 与 `bugs` 保存各自的受 Schema 约束字段。数据库约束确保 `lifecycle_state` 只能是 `draft|active|closed|archived`，进入 `active` 必须有同 Workspace 的有效 Owner，关闭/归档/恢复不会级联更新 Task。

`workspace_labels` 保存 Workspace 内唯一名称、颜色和停用状态；`product_item_labels` 以 `(workspace_id, product_item_id, label_id)` 唯一并校验三者同租户。Label 关联不参与 RLS 授权和 Task 状态。Requirement、Bug 与 Task 是分离记录，Task 通过 `task_product_items` 保留来源关联；每个 Task 对同一 ProductItem 类型最多保留一条关联。

`tasks.project_id` 与 `tasks.task_conversation_id` 对纯人工 Task 可同时为空。AI 执行前两者必须同时存在；`task_conversation_id` 唯一，且 Conversation 的 `project_id` 与 Task 的 `project_id`、`workspace_id` 必须一致。Task 不存储第二份消息、文件或 Artifact 内容。

### Project Studio

- `projects`、`conversations`、`messages`
- `project_files`、`project_file_versions`
- `artifacts`、`artifact_files`
- `content_task_share_grants`、`content_visibility_promotions`
- `runs`、`run_events`、`run_context_snapshots`
- `task_run_references`

Project Studio 消息、文件和 Artifact 只持久化一次。每个 File Version 和不可变 Artifact Version 保存 `workspace_id`、`project_id`、可空 `owner_task_id`、来源 Conversation/Run 与 `visibility`；数据库约束保证 `project_global` 没有 Owner Task，`task_private` 有 Owner Task，`explicit_shared` 有 Owner Task 和至少一个有效 Share Grant，且所有引用属于同一 Workspace/Project。

`content_task_share_grants` 逐内容类型、逐 File/Artifact Version、逐目标 Task 保存 `read|reference` 权限、授予者、理由、时间和撤销信息；目标 Task 必须绑定同一 Project。`content_visibility_promotions` 保存从 Task 私有版本提升为 Project 全局的原 Owner Task、操作者、理由、时间和来源 Hash。共享与提升不复制对象；新版本不会继承旧 Share Grant、Promotion 或 Acceptance。Task 使用专属 Conversation、来源字段、`task_result_references` 与 `task_run_references` 引用这些记录，避免复制存储和上下文串线。

Share Grant 的权限含义是固定 Contract，不得由调用方或 UI 放宽：

| Grant | 可见信息/动作 | 明确禁止 |
|---|---|---|
| `reference` | 版本元数据（标识、类型、逻辑路径/名称、Hash、来源、可见性）以及建立/读取指向该版本的 Result Reference、Run Reference 等引用关系 | 内容预览、内容下载、将内容或内容片段注入 Task Context |
| `read` | `reference` 的全部能力，加上内容预览、内容下载，以及将获授权版本的内容注入 Task Context | 无；仍受 Workspace、Project、版本有效性和撤销状态约束 |

权限蕴含仅为 `read ⇒ reference`；`reference` 不蕴含任何内容读取能力。服务层必须按动作检查该版本的有效 Grant，而不是先以“可见”查询内容再由调用方隐藏结果。

### 资源、Skills、Knowledge 与外部效果

- `resources`、`resource_bindings`、`knowledge_indexes`、`knowledge_proposals`
- `skill_packages`、`skill_versions`、`skill_installations`、`skill_snapshots`
- `external_effects`、`outbox_events`、`inbox_receipts`、`notification_deliveries`

保留 Run、外部效果和 Inbox/Outbox 记录，用于执行历史、重放、审计及 PR、部署、通知等副作用的去重。删除只为面向用户的通用编排平台服务的定义、实例、阶段和检查点表；Task、Run 和结果引用不依赖这些表。

## 3. 多租户隔离

- 所有 Workspace 业务表包含非空 `workspace_id`。
- 应用查询必须显式携带 Workspace；禁止无 Workspace 的通用 Repository 方法。
- Task 路径下的 File/Artifact 查询还必须携带 `task_id`，并在数据库/服务层过滤 `project_global`、`owner_task_id = task_id` 或授予该 Task 的有效 Share Grant；只按 `project_id` 查询不能用于 Task Context。对 `reference` Grant，只能返回版本元数据和引用关系；预览、下载与 Task Context 内容注入必须要求 `read`（或同等的 Owner/`project_global` 内容访问权）。
- PostgreSQL Row Level Security 是纵深防御，不替代应用鉴权。
- 对象存储对象使用不可猜测标识和短期签名 URL；下载前验证 Workspace 与对象授权。
- 搜索与向量查询先过滤 Workspace、Resource Binding 和可见性，再返回内容。
- 备份、导出、保留和删除均按 Workspace 审计。

## 4. 事务、Timeline 与审计

系统采用“关系表保存当前状态 + 追加事件保存历史”，不以纯 Event Sourcing 重建全部业务表。

业务命令在同一个 PostgreSQL 事务中：

1. 验证 Workspace/对象权限、Schema、幂等键和聚合版本。
2. 修改允许变更的当前状态。
3. 追加面向用户的 Task Timeline 事件和必要的 Audit Event。
4. 写入 Outbox Event。
5. 提交事务。

事务外的 Publisher 投递 SSE、队列、Webhook 和通知。消费者先写 Inbox Receipt 再处理，适配至少一次投递。Task Timeline 事件使用 Task 内递增 Sequence，不能由 Worker 自行生成。

## 5. 消息、文件、Artifact 与 Run

- 最终 User/Assistant Message 存储在 PostgreSQL；高频 token delta 与 stdout/stderr 分块写对象存储。
- Run Event 保存事件类型、时间、摘要和分块引用，支持实时订阅及事后重放。
- Project File 使用稳定逻辑路径、版本表和内容 Hash；内容先上传和校验，再以事务发布版本。
- Artifact 内容与版本不覆盖旧记录；`supersedes_artifact_id` 形成版本链，所有引用内容存在且 Hash 验证后才可标记 ready。每个新版本重新计算可见性，不沿用旧版本 Share Grant。
- Task Result Reference 指向 Artifact、测试、Commit、PR、部署或其他结果，而不复制其内容；引用 Artifact 时在写入事务中校验当前 Task 的版本级可见性。
- `task_acceptances` 保存目标版本、请求者、决策者/决策角色、请求/决定时间、结论、原因和失效信息；拒绝/返工和证据失效保留旧 Acceptance，不覆盖历史。

## 6. Git、Knowledge 与凭据

- Resource 支持远程或受管 Git；数据库保存仓库身份、Commit、分支、PR 和索引引用，不镜像完整 Git 内容。
- 每个 Run 按固定 Resource Binding 检出 Commit；可写代码资源创建 Task 分支。
- Knowledge Proposal 从固定基线生成；未审核内容不进入默认可信索引。
- 索引键至少包含 Workspace、Resource、Git Commit、路径、Chunk、权限标签、内容 Hash 与模型版本。
- Worker 以一次性授权换取短期凭据；凭据不得写入 Task Context、Message、Artifact 或普通日志。

## 7. 保留、恢复与迁移

- Task、产品事项、Message、Acceptance、Audit Event、Run 与外部效果记录不物理删除。
- 高频 Run delta、临时预览和构建缓存可按 Workspace Policy 过期；Artifact 与 Project File 使用软删除和延迟清理。
- PostgreSQL 采用时间点恢复；对象存储采用版本或不可变备份；恢复演练验证 Timeline Sequence、Artifact Hash、交付目标证据和 Git Commit 引用。
- OD 数据迁移导入既有 Project、Conversation、Message、File 和 Artifact；历史 Project 保持未关联 Task，不伪造 Requirement、Bug 或 Task。

迁移不重新定义 OD daemon 数据目录；具体本地路径仍遵守仓库根 `AGENTS.md` 的唯一数据目录 Contract。
