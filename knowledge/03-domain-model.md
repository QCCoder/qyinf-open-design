# 领域模型与状态机

- 状态：完整草案，等待统一审核
- 更新时间：2026-07-27
- 依赖：`01-product-design.md`、`02-system-architecture.md`

## 1. 聚合关系与基数

```text
Workspace 1:N ProductItem
ProductItem = Requirement | Bug
Requirement 1:N Task association (each Task 0..1 Requirement)
Bug 1:N Task association (each Task 0..1 Bug)
Bug N:M Requirement
Workspace 1:N Project
Project 1:N Conversation
Project 0:N Task
Each Task binds 0..1 Project
Task 0..1:1 dedicated Conversation
Task 1:N ResultReference
Task 1:N RunReference
```

ProductItem 是 Requirement 或 Bug 的共同抽象，不是执行实体。一个 Task 最多引用一个 Requirement 和一个 Bug；因此同一个 Task 可以同时承担某项 Requirement 与某个 Bug 的工作，但不能关联同类型的多个产品事项。每个 ProductItem 可产生多个 Task，聚合视图只汇总，不接管 Task 状态。

```text
Workspace
├── ProductItems
│   ├── Requirements
│   └── Bugs
├── Projects
│   ├── Conversations
│   │   └── Messages
│   ├── Project Files
│   ├── Artifacts
│   └── Runs
├── Tasks
│   ├── ProductItem References
│   ├── Result References
│   ├── Run References
│   ├── Acceptance Evidence
│   └── optional Project + dedicated Conversation
├── Skill Installations
└── Resources, integrations, policy, audit
```

## 2. 身份与租户

### User、Membership 与 Workspace

User 代表登录身份。Membership 将 User、Workspace、Role 与状态关联；权限不脱离 Membership 存在。Workspace 是产品数据、资源、预算、并发、凭据、索引、日志和审计的隔离边界。

基础角色为 `owner`、`admin`、`developer`、`reviewer` 与 `viewer`。Policy 从角色和对象范围计算细粒度授权；角色本身不是绕过资源、Task 或验收检查的权限。

## 3. ProductItem：Requirement 与 Bug

### Requirement

Requirement 保存目标、背景、验收标准、决策和关联 Tasks。它可以在没有 Task 时独立存在；需要澄清、设计、实现或验证时，创建关联 Task。

### Bug

Bug 保存现象、环境、复现信息、期望行为和关联 Tasks。Bug 可以独立存在，也可以关联零到多个 Requirement。修复活动由关联 Task 承担，Bug 本身不是执行状态机。

### ProductItem 与 Task 关联

关联记录保存 ProductItem、Task、来源关系、创建者与时间。关联不可把产品事项字段复制为 Task 当前状态，也不可让产品事项的汇总操作改变任何 Task 的交付目标、验收或负责人。

## 4. Task、Project 与 Conversation

### Task

Task 是可执行、可验收的工作单元。核心字段包括：

- Workspace 内可读编号、标题、负责人、优先级、标签与状态。
- 交付目标、验收标准、进度、问题、结果与审计引用。
- 可选的 `project_id` 和 `task_conversation_id`。
- 乐观并发版本与创建、更新、完成时间。

Task 不是 Requirement 或 Bug 的类型化替身；其来源通过 ProductItem 关联表达。状态、负责人、交付目标、验收标准和权限必须是受约束字段，不能仅存放在自由 JSON 中。

### Project

Project 是 OD 的通用 AI 工作空间，拥有多条 Conversation、文件工作区、Artifact、Skill 选择和 AI CLI 配置。它可完全独立创建与运行，也可以关联零到多个 Task。代码、Knowledge、部署和其他资源均为可选。

### Conversation、Message、Project File 与 Artifact

Project 拥有普通 Conversation 和 Task 专属 Conversation。普通 Conversation 不关联 Task；每条 AI Task 独占一条专属 Conversation。Project Studio 只存储一份 Message、Project File 与 Artifact，Task 以引用方式形成自己的时间线、结果和验收证据。

从普通 Conversation 创建 Task 时，系统创建新的专属 Conversation，并保存可见消息 Fork 或快照；原 Conversation 不被原地转换。Task 产生的文件版本和 Artifact 记录来源 Task、Conversation 和 Run，但不会让同一 Project 的其他 Task 共享该 Task 的上下文或证据。

## 5. 执行、结果与验收

### Run 与 RunReference

Run 是 Project Studio 的一次 AI CLI 或 Skill 执行记录，保存输入快照、事件、输出、成本和结果。Task 通过 RunReference 关联其执行历史；Run 不是第二套 Task 状态机。失败后的继续处理在同一 Task、Project 和专属 Conversation 创建新 Run，保留旧 Run。

### ResultReference

ResultReference 是 Task 对结果的结构化引用，可指向 Artifact、测试、Commit、PR、合并、部署、生产验证、回滚或其他外部结果。它保存来源、时间、状态、证据和审计关联，用于判断声明的交付目标是否满足。

### Acceptance

Acceptance 保存声明的交付目标、需要的证据、验收人、验收结论和时间。Artifact 获批、PR 创建、合并、部署或生产验证都可以是不同 Task 的交付目标；系统不把任何一个环节默认视为完成。

## 6. Task 状态与不变量

面向用户的状态只有：

```text
待处理 → 进行中 → 等待处理 → 待验收 → 已完成
                    ↘ 已取消
```

“等待处理”必须保存机器可读原因和建议恢复动作。Run 失败、外部服务异常或缺少用户回答不会自行宣布 Task 失败或完成。

不变量：

1. AI execution requires Project and dedicated Conversation.
2. Pure manual Task may remain unbound.
3. Task Conversation belongs to the same Project and Workspace.
4. Skill cannot directly transition Task state.
5. Completion requires the declared delivery target and acceptance evidence.

Task Service 是状态、验收与完成的唯一权威。取消不能由 Skill 自动恢复；需要继续时由有权主体创建新的 Run、恢复操作或新的 Task，并留下审计。

## 7. Interaction、Resource 与 Skill

Interaction 保存问题 Schema、允许回答者、渠道投递、过期时间与最终回答；回答写入对应的 Task 专属 Conversation，并由 Task Service 更新等待原因或时间线。Approval 是 Interaction 的一种业务形式，保存审批对象、版本、风险与结论。

Resource 表示代码仓库、Knowledge 仓库、文档、上传文件、数据源或外部集成。Task 从 Project 可用资源中获得最小授权并可进一步收窄；Task Context 只暴露本次获授权的 Resource、版本和权限快照，每次 Run 固定实际使用的资源版本和权限快照。

Skill Package、Skill Version、Workspace Installation 与 Run Snapshot 分别表示稳定身份、不可变内容、Workspace 配置/授权与一次执行实际使用的版本。Skill 声明能力，不直接拥有 Task 状态、审批或完成权。

## 8. 标识、并发与审计

- 内部主键使用全局唯一、可按时间排序的 ID；Workspace 内另有可读编号。
- 所有可变聚合保存 `version`，命令使用乐观并发。
- Task Timeline 事件以 `(task_id, sequence)` 唯一；完整 Audit Event 另行保存。
- 外部副作用按 `(workspace_id, idempotency_key)` 去重。
- 每个业务对象必须可直接追溯 Workspace，不允许通过跨表猜测租户。
