# 领域模型与状态机

- 状态：完整草案，等待统一审核
- 更新时间：2026-07-23
- 依赖：`02-system-architecture.md`

## 1. 聚合关系

```text
User
└── Membership ── Workspace
                    ├── Resources
                    ├── Skill Installations
                    ├── Workflow Definitions
                    ├── Automation Rules
                    └── Tasks
                        └── Project (默认 1:1)
                            ├── Primary Conversation
                            │   └── Messages
                            ├── Project Files
                            └── Artifacts

Task
├── Resource Bindings
├── Workflow Instance
│   └── Stage Instances
│       └── Runs
│           ├── Jobs
│           └── Checkpoints
├── Interactions / Approvals
├── Pull Requests
└── Knowledge Proposals
```

## 2. 身份与租户

### User

代表登录身份。一个 User 可以加入多个 Workspace，但没有脱离 Membership 的 Workspace 权限。

### Workspace

是租户、资源、预算、并发、凭据和数据隔离边界。首期不增加独立 Organization 层；未来如果需要组织级结算，由 Organization 聚合多个 Workspace，不改变 Workspace 数据边界。

### Membership

关联 User、Workspace、Role 和状态。首期角色：

- `owner`
- `admin`
- `developer`
- `reviewer`
- `viewer`

精细权限由 Policy 计算，角色只是默认权限集合。

## 3. Task 与 OD Project

### Task

统一表示需求和 Bug。核心字段：

- 全局 ID 与 Workspace 内可读编号。
- `type`：首期为 `requirement`、`bug`，允许后续扩展。
- 标题、原始提示词、动态字段、优先级、标签。
- 负责人、评审人和等待对象。
- `project_id`、`primary_conversation_id`。
- Workflow Definition Version 与当前 Stage。
- 通用状态、乐观版本号和时间信息。

类型特有字段保存在受 Schema 校验的 JSONB 中；状态、负责人、资源和权限不能只放 JSONB。

### Project

保留 OD 的工作环境语义，拥有：

- 主 Conversation 和可选系统子会话。
- 文件树、文件版本和选中入口文件。
- Artifact、预览、评论和生成记录。
- 当前 Agent、Design System、Skill 和执行上下文展示信息。

新 Task 默认创建一个 Project。首期禁止一个 Task 绑定多个 Project，也禁止一个 Project 同时归属多个 Task。导入的历史 OD Project 可以暂时没有 Task。

### Conversation 与 Message

- 用户只看到一个 Primary Conversation。
- 原始提示词是第一条不可变 User Message。
- 网页、企微和邮件回答都写入该 Conversation，并保存来源元数据。
- 后台 Agent 子会话或工具流可以独立保存，但必须通过 Task Event 汇总到主时间线。
- Message 不物理删除；允许通过补充事件标记撤回、隐藏或纠错。

### Project File 与 Artifact

Project File 是文件工作区中的持久文件。Artifact 是带业务含义、版本、来源和审核状态的产物。一个 Artifact 可以引用一个或多个 Project File；普通临时文件不必成为 Artifact。

## 4. 执行模型

### Workflow Definition

不可变版本定义 Stage 图、条件、输入输出、使用的 Skill 和 Gate。修改 Workflow 会产生新版本，不改变运行中的 Task。

### Workflow Instance

Task 创建或 Triage 完成后固定一个 Workflow Version，并实例化 Stage。

### Stage Instance

表示业务阶段。状态：

```text
pending → queued → running
running → waiting_input → queued
running → waiting_approval → queued
running → succeeded
running → failed / cancelled
pending → skipped
```

### Run

Stage 的一次执行尝试。状态：

```text
queued → leased → running → succeeded
                        ↘ failed
                        ↘ timed_out
                        ↘ lost
                        ↘ cancelled
```

失败 Run 可以根据策略创建新 Run；历史 Run 不覆盖。

### Job 与 Lease

Job 是 Worker 可领取的执行单元。一个 Run 可以包含一个主 Job，也可以在多仓库验证时包含并行 Job。Lease 有所有者、过期时间、Fence Token 和心跳，过期 Worker 的迟到写入必须被拒绝。

### Checkpoint

成功 Stage 或关键副作用后写入，包含输入 Snapshot、输出引用、外部副作用引用和 Hash。Checkpoint 是恢复依据，不复制大型内容。

## 5. Task 状态

```text
open → triaging → in_progress
                  ↘ waiting_input → in_progress
                  ↘ waiting_approval → in_progress
                  ↘ blocked
                  ↘ cancelled
in_progress → completed
```

不变量：

- Task 当前状态是 Stage 状态的业务投影，不替代 Stage 事实。
- Run 或 Job 失败不直接等于 Task 失败。
- `completed` 必须满足 Workflow 完成条件。
- `cancelled` 不可自动恢复，只能显式复制或重新打开为新执行版本。
- `blocked` 必须包含机器可读原因和建议恢复动作。

## 6. Interaction 与 Approval

Interaction 状态：

```text
created → delivering → pending → answered
                              ↘ expired
                              ↘ cancelled
```

它保存问题 Schema、允许回答者、渠道投递、过期时间和最终回答。第一个通过身份、权限、签名和版本检查的回答获胜。

Approval 是 Interaction 的一种业务类型，额外保存审批对象、版本、风险和审批结论。批准旧版本 Artifact 不能推进新版本 Stage。

## 7. Resource 与 Skill

### Resource

统一表示 `code_repository` 和 `knowledge_repository`。保存来源类型（远程或受管 Git）、服务商、仓库身份、默认分支、凭据引用、Webhook 和访问策略。

### Resource Binding

Task 或 Run 使用资源的不可变绑定，包括 Resource、Commit、角色、访问模式和索引版本。Task 可以更新后续 Stage 的 Binding，但已完成 Run 仍引用原版本。

### Skill Installation 与 Snapshot

Installation 表示 Workspace 当前安装和授权状态。Snapshot 表示某次 Run 实际使用的 Skill 内容、依赖、Hash 和能力集合。

## 8. Automation、PR 与 Knowledge

- Automation Rule：确定性触发条件、动作、预算和审批要求。
- Policy Decision：每次评估结果、输入版本和命中原因。
- Pull Request：按代码 Resource 分别保存分支、Commit、服务商 ID、URL 和状态。
- Knowledge Proposal：保存目标 Knowledge Resource、基线 Commit、Diff Artifact、来源证据和审核状态。
- Audit Event：记录安全与管理操作，不等同于面向用户的 Task Event。

## 9. 标识和并发

- 内部主键使用全局唯一、可按时间排序的 ID。
- Task 在 Workspace 内另有连续可读编号，例如 `REQ-1042`。
- 所有可变聚合保存 `version`，命令使用乐观并发。
- Task Event 使用 `(task_id, sequence)` 唯一约束。
- 外部副作用使用 `(workspace_id, idempotency_key)` 唯一约束。
- 所有业务实体必须能追溯 Workspace，不允许依靠跨表猜测租户。
