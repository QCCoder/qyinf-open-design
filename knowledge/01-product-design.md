# AI 自动开发 SaaS 产品设计

- 状态：已批准的设计基线，待实施验证
- 更新时间：2026-07-27
- 来源：`docs/superpowers/specs/2026-07-26-product-management-and-od-boundary-design.md`

## 1. 产品摘要

本产品在 Open Design（OD）技术底座上增加原生产品管理层。它让团队把产品事项拆解为可验收的执行任务，同时保留 OD 的 Project、Conversation、文件、Artifact、Skill 和 AI CLI 能力。产品管理负责业务对象、交付目标、验收和审计；Project Studio 负责 AI 工作空间与执行体验。

```text
Requirement / Bug
        ↓ decomposes into
      Tasks
        ↓ each AI Task binds
Project + Task-specific Conversation
        ↓ executes through
Skill + AI CLI + Files + Artifacts
        ↓ reports through Task API
Task state + acceptance evidence + audit
```

产品是 OD 的独立 Fork。Fork 复用技术底座和核心交互链路，但不把 OD 的本地单用户、桌面、Loopback 信任或本地数据目录假设作为 SaaS 合同。

## 2. 产品原则

1. 产品管理是原生能力；AI 执行保留在 Project Studio。
2. Requirement 和 Bug 是产品事项，不是执行任务。
3. 一个产品事项可以产生多个 Tasks。
4. 一个 AI Task 绑定一个 Project 和一条专属 Conversation。
5. Project 可以没有 Task，也可以没有代码资源。
6. Task Studio 包装并复用 Project Studio，而不是复制它。
7. Skill 执行工作，但 Task Service 拥有状态和完成权。
8. Knowledge 只接受已经审核的 Proposal。
9. Workspace 是租户边界。
10. 完成由每个 Task 声明的交付目标和证据定义。

## 3. 产品范围与边界

### 3.1 包含的能力

- Workspace、成员、资源、凭据、权限与审计管理。
- Requirement 与 Bug 产品事项，以及它们与 Tasks 的拆分、聚合和追踪。
- 可独立使用的 Projects，以及复用 Project Studio 的 Task Studio。
- Conversation、文件工作区、Artifact、Skill 和 AI CLI 执行。
- Git 代码资源、Knowledge 资源、上传文件、数据源和外部集成等可选资源。
- Task Context、受控 Task API、交付证据、验收和外部结果引用。
- Knowledge Citation、Proposal 审核、合并与可信索引更新。

### 3.2 明确的产品边界

- 不建设第二套 Project Studio、聊天、文件或 Artifact 存储。
- 不建设面向用户的通用 BPMN、低代码 Workflow 编辑器或 Stage 编排器。
- 不让 Skill 自主管理业务状态、审批或 Task 完成。
- 不强制 Workspace 或 Project 配置代码仓库、部署能力或编码权限。
- 不把未经审核的内容写入可信 Knowledge。
- 不把 PR 创建视为所有软件 Task 的默认完成条件。

## 4. 产品信息架构

```text
平台
├── 产品事项
│   ├── 需求
│   └── Bug
├── 任务
├── Projects
├── Knowledge
├── Skills
└── 管理
```

- **产品事项**提供 Requirement 和 Bug 的各自字段、非执行生命周期、负责人、标签、搜索、过滤和关联 Tasks 汇总。
- **任务**提供任务列表、负责人、优先级、状态、交付目标、验收和结果。
- **Projects**保留通用 AI 工作区；它不要求关联 Task。
- **Knowledge**管理版本、读取权限、Citation、Proposal 审核和索引状态。
- **Skills**提供 `SKILL.md` 的创建、编辑、导入、安装、选择、版本和授权。
- **管理**包含 Workspace 与成员、资源与集成、Worker 与 AI CLI、凭据与权限以及审计。

平台管理员创建 Workspace 并分配首个 Workspace 管理员；Workspace 管理员管理本 Workspace 成员。所有用户可见导航和 API 都在 Workspace 范围内授权。

## 5. 核心实体和关系

### 5.1 Requirement

Requirement 是描述目标、背景、验收标准、决策和关联 Tasks 的产品事项。它可以独立存在；需要澄清、设计、实现或验证时，创建一个或多个关联 Tasks。

### 5.2 Bug

Bug 是描述现象、环境、复现信息、期望行为和关联 Tasks 的产品事项。Bug 可以独立存在，也可以关联 Requirement。Bug 的修复活动由关联 Tasks 承担，而不是由 Bug 自身充当执行状态机。

#### ProductItem 共同治理

Requirement 与 Bug 共用非执行的产品治理字段：`owner_membership_id`、Workspace 范围的 Labels，以及 `draft`、`active`、`closed`、`archived` 生命周期。`draft` 表示仍在整理，`active` 表示正在进行产品判断或拆分，`closed` 表示产品负责人已经记录处置结论，`archived` 表示从默认视图隐藏但保留追踪。`draft → active → closed → archived` 是正常路径；有权限的 ProductItem Owner 可以把 `closed` 或 `archived` 恢复为 `active`，并必须记录原因。

ProductItem Owner 对详情完整性、标签和处置结论负责；创建者与 Owner 分开记录。进入 `active` 前必须指定一个当前 Workspace 的 Owner。Labels 只用于分类、筛选和报告，不授予权限，也不驱动 Task 状态。ProductItem 的 `closed` 不等于任何 Task 的“已完成”，关闭、恢复或归档产品事项都不能自动改变关联 Task 的状态、负责人、交付目标或验收。

### 5.3 Task

Task 是可执行、可验收的工作单元，保存负责人、优先级、状态、交付目标、验收标准、进度、问题、结果和审计引用。Task 可以关联一个 Requirement、一个 Bug 或两者；一个产品事项可以关联多个 Tasks。

AI 执行前，Task 必须绑定一个 Project 和一条 Task 专属 Conversation。纯人工管理 Task 可以不绑定 Project。Task Service 是 Task 状态、验收和完成的唯一权威。

### 5.4 Project

Project 是 OD 的通用 AI 工作空间，拥有 Conversation、文件工作区、Artifact、Skill 选择和 AI CLI 配置。一个 Project 可以关联零到多个 Tasks，也可以完全独立于 Task 使用。Project 的资源全为可选：无代码工作区可以只使用 Conversation、上传文件、Skill 和 Artifact。

### 5.5 Conversation

Conversation 是 Project 内的 AI 对话时间线。每个 AI Task 独占一条 Task 专属 Conversation；创建或关联该 Task 不修改 Project 中已有的普通 Conversation 或其他 Task Conversation。用户从普通 Conversation 创建 Task 时，系统创建 Fork 或快照，而不原地转换原 Conversation。

### 5.6 Artifact

Artifact 是可打开、可版本化的执行产物，例如文档、设计、原型、测试报告、Diff、PR、部署记录或生产验证。Artifact 保存来源消息、Run、Skill Snapshot 和资源版本引用，并可作为验收证据。

#### Project File 与 Artifact 的 Task 隔离

Project Studio 仍只保存一份 File/Artifact 数据，但同一 Project 内的多个 Tasks 不因此相互可见。每个 File Version 与 Artifact Version 都保存 `workspace_id`、`project_id`、可空的 `owner_task_id`、来源 Conversation/Run，以及下列 `visibility` 之一：

- `project_global`：Project 全局内容；只有普通 Project 操作或有权主体的显式提升才能创建。
- `task_private`：Task 私有内容；Task 专属 Conversation/Run 生成的内容默认属于该 Task。
- `explicit_shared`：仍由来源 Task 拥有，但通过逐 Task、逐版本的 Share Grant 明确共享给一个或多个目标 Tasks。

Task Context、预览、下载、搜索、Artifact 关联和验收都按当前 Task 重新授权；仅属于同一 Project 不足以访问其他 Task 的私有内容。共享只新增版本化授权，不复制内容或转移所有权。把 Task 私有内容提升为 `project_global` 是独立的高权限操作，必须记录操作者、理由、版本与审计；验收、链接 Result Reference 或生成新版本都不会隐式共享或提升。新 Artifact/File Version 不继承旧版本的 Share Grant 或验收结论。

### 5.7 Skill

Skill 是描述如何完成工作的可移植 `SKILL.md` 包及其版本、Installation、配置和 Capability 声明。Skill 可以读取获授权的上下文、调用 AI CLI、生成文件和提交结果；它不能直接写 Task 数据库、授予自身权限、绕过审批或自行宣布 Task 完成。

### 5.8 Knowledge Resource

Knowledge Resource 是受 Workspace 权限保护的版本化知识资源，保存产品规则、决策、规范、Runbook 和复盘等长期可复用内容。检索必须返回 Citation，至少包含文件路径和版本引用。可信 Knowledge 仅由已审核并合并的 Proposal 产生。

### 5.9 Task Result Reference

Task Result Reference 是 Task 对执行结果的结构化引用，指向 Artifact、测试、Commit、PR、合并、部署、生产验证、回滚或其他外部结果。它保存来源、时间、状态、证据和审计关联；Task Service 使用它判断声明的交付目标是否已满足。

### 5.10 Run

Run 是 Project Studio 的一次 AI 执行记录，保存输入快照、AI CLI 配置、事件、输出、成本和结果。Run 是执行历史，不是第二套 Task 状态机；失败后的继续处理在同一 Task、Project 和专属 Conversation 下创建新 Run，并保留旧 Run。

## 6. Task Studio、Project Studio 与执行

Task Studio 是 Task 的业务外壳，展示产品事项上下文、负责人、优先级、状态、交付目标、验收标准、问题、审批和 Task Result References。其核心工作区复用 Project Studio 的 Conversation、文件、Artifact 预览、Skill 选择和 AI CLI 执行，不保存第二份聊天或文件。

执行流程如下：

1. 用户创建或选择一个 Task，并在需要 AI 执行时绑定 Project。
2. Task Service 生成最小必要的 Task Context 和资源授权。
3. Project Studio 在 Task 专属 Conversation 中启动 Skill 和 AI CLI，并保存消息、文件、Artifact 和 Run。
4. Skill 通过 Task API 报告进度、问题和结果。
5. Task Service 校验命令、更新 Task，并记录验收与审计。

后台队列、幂等命令和外部副作用防重仅用于支持安全执行；它们不是用户核心产品模型。执行不能继续时，Task 进入“等待处理”并说明原因。

## 7. Task 状态、等待原因与完成

面向用户只有一套 Task 状态。完整合法转换为：

```text
待处理 → 进行中 | 已取消
进行中 → 等待处理 | 待验收 | 已取消
等待处理 → 进行中（等待条件解决后恢复）| 已取消
待验收 → 已完成 | 进行中（拒绝或要求返工）| 等待处理（出现明确等待条件）| 已取消
已完成 → 进行中（已接受的目标证据后来被正式判定失效）
已取消 → 无后续转换
```

`waiting_reason` 只能表达等待原因，而不是新增顶层状态：

- `user_input`：等待用户补充信息或回答问题。
- `approval`：等待具有权限的人员批准。
- `external_system`：等待外部系统返回或恢复。
- `blocked_execution`：执行受阻，需要明确的处理动作。

进入“等待处理”时还必须保存 `resume_condition`、等待对象和最后期限（如适用）。满足条件后，原请求者、Task 负责人或具备 `task.resume` 权限的主体可请求恢复；Task Service 在确认等待 Interaction/外部条件已经解决、没有互斥 Run 且权限仍有效后，把 Task 转回“进行中”并创建审计事件。Skill 只能报告阻塞或请求恢复，不能自行转换状态。“已取消”是终止状态；继续相同目标需创建新 Task。

每个 Task 在开始前声明交付目标和可接受的证据。可用目标包括：

- Artifact 获批；
- PR 创建；
- 合并完成；
- 部署完成；
- 生产验证通过；
- 其他可验证、可审计的结果。

Task 只有在声明的目标满足、证据已关联并通过验收后才能进入“已完成”。软件交付可以覆盖“实现 → 验证 → PR → 合并 → 部署 → 生产验证”；具体 Task 可以声明其中任何一个终点，但必须明确记录。若 Task 声明回滚责任，回滚记录也是其结果与验收证据的一部分。

验收请求者可以是 Task 负责人、创建者、具备 `task.acceptance.request` 权限的成员，或经 Task Service 校验后的 Skill `request_acceptance` 命令；请求只能把“进行中”转换为“待验收”。请求前必须冻结本次交付目标版本，关联所有必需且仍有效的证据，解决阻塞项，并确保验收人有权读取证据。每个 Task 明确保存 `acceptance_decider_id` 或 Policy 指定的决策角色。验收决策者必须拥有 `task.acceptance.decide` 权限且与当前 Workspace/Task 匹配；Skill、Worker 和 Run 永远不能成为决策者。

“接受”在同一事务内再次验证目标、证据和权限，记录结论后转为“已完成”。“拒绝”或“要求返工”必须记录原因和被否定/需补充的证据，转回“进行中”；若决定明确依赖新的用户、审批或外部条件，可以转入带完整 `waiting_reason`/`resume_condition` 的“等待处理”。新版本证据必须重新请求验收。低风险、完全客观且可重复验证的目标只有在 Workspace Policy 明确配置判定器和证据规则时才允许自动验收；生产合并、生产部署/验证、数据迁移、权限变更和不可逆操作始终由人工决策，自动化或 Skill 只能请求验收。

生产失败只在生产验证属于当前 Task 的声明交付目标、验收标准，或该失败明确使目标所引用的证据失效时阻止完成。较早终点（例如“PR 已创建”）的 Task 不会仅因后续关联部署失败而被隐式阻止或重开；该失败应记录外部结果并创建/关联后续 Task。已完成 Task 的目标证据后来被正式判定失效时，Task Service 在授权决策和审计下使验收失效，并转回“进行中”返工。

## 8. Task Context 与 Task API

Task Service 向 Skill 提供受控的 Task Context，包含 Task、关联 Requirement/Bug、验收标准、交付目标、Project、Conversation、授权资源、已确认决策、回答、审批以及已有结果。文件与 Artifact 只在它们是 `project_global`、由当前 Task 拥有，或存在授予当前 Task 的有效 Share Grant 时出现。

Skill 可通过受控命令：追加进度、提问并等待回答、提交 Artifact 引用、报告测试/Commit/PR/合并/部署/生产验证/回滚结果、报告阻塞、请求验收和提出字段修改建议。

每个写命令必须通过 Workspace 与 Task 鉴权、Schema 校验、幂等键、状态前置条件、时间线记录和审计记录。引用、预览、下载、分享或提升 File/Artifact 时还必须校验其 Project、Owner Task、Visibility、Version 与 Share Grant；同 Project 成员身份本身不能绕过 Task 边界。状态、审批和完成由 Task Service 校验；标题、标签、优先级和负责人仅在显式授权时可被修改。Web 与 `od` CLI 调用同一 API 和 Contract。

## 9. 资源、Skills 与 Knowledge

Project 可以使用代码仓库、Knowledge 仓库、文档与上传文件、数据源、外部集成、Skills 和 AI CLI 配置；这些资源默认可选。Task 默认继承 Project 资源并可以收窄权限，新增资源必须经过授权。每次 Run 固定实际使用的资源版本与权限快照。

Skill 版本不可变，Workspace 安装与授权一个确定版本，Run 保存 Skill Snapshot。代码仓库与 Knowledge 始终是资源，而不是 Skill 的私有副本。代码 Skill 在没有代码资源时不能启动；总结、设计和原型 Skill 不受此限制。

Skill 可以读取获授权的 Knowledge 并提交包含 Diff、来源、关联 Task 和影响范围的 Proposal。授权评审人合并 Proposal 后，新的知识版本才进入可信索引；任何未审核内容都不能进入可信索引。Citation 必须保留被引用内容的路径和版本。

## 10. Workspace、安全与审计

Workspace 是租户、权限和数据隔离边界。Project、Task、Conversation、Artifact、资源、Skill Installation、凭据、索引、日志和审计记录都必须携带 Workspace 范围。跨 Workspace 的 API、对象、索引、日志和 Worker 残留访问必须失败。

Worker 只获得任务所需的短期凭据和授权资源，在 Sandbox 中运行 AI CLI；它不能直接写业务数据库。代码、Knowledge、外部系统和生产环境分别授权。外部副作用执行前必须检查已有 Task Result Reference，避免重复创建 PR、部署、通知或回滚动作。

## 11. 验收与追踪

产品必须维护以下可追踪链：

```text
产品目标
→ Requirement / Bug
→ Task
→ 验收标准与交付目标
→ Project Studio 执行
→ Artifact / 外部结果
→ 验收证据
→ 完成
```

验收必须覆盖：ProductItem 的非执行生命周期/Owner/Labels、产品事项的拆分与聚合、Task/Project/专属 Conversation 不串线、同 Project 跨 Task File/Artifact 拒绝与显式共享、独立 Project、无代码 Project、Task Studio 不复制 Project Studio 数据、等待后恢复、验收拒绝/返工与自动验收限制、Skill 受控回写、失败后继续处理、外部副作用防重、声明式交付目标、Knowledge 审核与 Citation、Workspace 隔离，以及 Web 与 `od` CLI 能力对等。

## 12. OD Fork 与许可证

OD 的 Project Studio、聊天、文件、Artifact、Question Form、标准 `SKILL.md` 和 AI CLI Adapter 是需要保护的核心链路。Fork 必须保留 Apache-2.0 许可证、适用版权声明和第三方资产许可证；上游变更通过人工评估后移植，不以持续无冲突同步为架构目标。
