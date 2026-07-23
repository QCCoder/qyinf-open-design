# AI 自动开发 SaaS 设计方案

**日期：** 2026-07-23

**状态：** 已在产品设计讨论中确认

**实施路线：** 整体 Fork Open Design，作为独立产品持续演进

## 1. 方案摘要

建设一个公网 SaaS 产品，把用户最初提交的需求或 Bug 转换为可管理、可追踪的 AI 开发任务。每个任务以用户的原始提示词开始，澄清沟通、原型确认、调试、开发进度、产物、测试、Commit 和 PR 全部保存在同一条主聊天时间线中。

本产品是 Open Design（以下简称 OD）的独立 Fork，不采用“独立系统拼接 OD 服务”的方式。产品保留 OD 的创建 Project、Web 聊天、文件工作区、产物预览、问题表单、可移植 Skill 和调用本地 AI CLI 的方式；同时把 OD 的本地单用户架构改造成具备 Workspace 隔离、多租户控制面、持久化工作流、队列化执行、Git 资源管理和外部审批渠道的 SaaS 架构。

## 2. 产品原则

1. **一个任务只有一条主聊天时间线。** 后台可以运行多个 Job、Stage 或 AI CLI 进程，但用户只看到一条有序、连续的聊天记录。
2. **Workspace 是管理与安全边界。** 代码仓库、知识库、Skill、Workflow、成员、渠道、凭据、策略和任务都归属于 Workspace。
3. **需求和 Bug 共用一套任务系统。** 任务类型决定动态字段和 Workflow Skill，不复制第二套执行引擎。
4. **Skill 连接 Workflow 与资源。** 资源保存真实数据，Skill 定义如何发现、读取、修改、审核和交付这些数据。
5. **代码和知识都以 Git 为唯一真相源。** 搜索索引只是衍生缓存；每次 Run 都记录不可变的资源版本。
6. **规则决定任务是否可以启动，AI 决定任务如何路由。** 必须先通过确定性 Policy Gate，才能进入 AI Triage。
7. **外部回复必须显式关联。** 企业微信和邮件回复通过唯一 Interaction 定位任务，禁止让模型猜测回复属于哪个任务。
8. **不可逆或高风险操作必须人工审批。** AI 可以准备分支和 PR，但不能自动合并 PR 或部署生产环境。
9. **Fork 后独立演进。** 不承诺与 OD 上游保持无冲突同步。

## 3. 范围

### 3.1 本方案包含

- 公网 SaaS 登录与 Workspace 隔离。
- 需求和 Bug 的统一任务管理。
- 从 OD Project Studio 演进而来的 Task Studio。
- 每个 Workspace 连接多个 Git 代码仓库。
- 每个 Workspace 维护多个 Git 化知识库。
- 保留标准 `SKILL.md`，支持 Workspace 安装、授权和不可变版本快照。
- 需求开发与 Bugfix 的 Workflow Skill。
- 自动触发、Triage、队列、重试和中断恢复。
- 通过 Codex、Claude Code、OpenCode 等已安装 CLI 执行 AI 任务。
- 原型、Spec、开发计划、测试报告、Diff、Commit 和 PR 产物。
- 企业微信作为首选外部确认渠道，邮件作为兜底渠道。
- 对资源版本、Skill 版本、命令、审批和产物进行审计。

### 3.2 第一轮实施不包含

- 自动合并 PR 或自动部署生产环境。
- 跨 Workspace 读取或共享资源。
- 迭代、路线图、项目组合等通用项目管理能力。
- 自研一个全新的通用 Agent；产品只编排已有 AI CLI。
- 使用产品私有 DSL 替代标准 Agent Skill。
- 把未经审核的聊天内容直接当作可信知识。
- 保证 Fork 后持续兼容 OD 上游。

## 4. 产品信息架构

Workspace 是产品的顶层容器：

```text
Workspace
├── 概览
├── 任务管理
│   ├── 需求任务
│   └── Bug 任务
├── 执行记录
├── 资源
│   ├── 代码仓库
│   └── 知识库
├── Skills
├── Workflows 与自动化
└── 管理
    ├── 成员与权限
    ├── 企业微信与邮件
    └── 凭据与策略
```

需求和 Bug 位于同一个任务列表和搜索入口。用户可按任务类型、状态、负责人、优先级、标签、关联资源以及“等待我处理”筛选。点击任意任务进入对应的 Task Studio。

### 4.1 Task Studio

Task Studio 保留 OD 的核心交互方式：

- 一个 Task 默认创建并绑定一个 OD Project；Task 管理业务流程，Project 承载聊天和文件工作区。
- 用户创建需求或 Bug 时提交的原始提示词是第一条用户消息。
- 所有人工回复都进入同一会话；企业微信或邮件回复需要标记消息来源。
- AI 的问题、阶段进度、阻塞原因和恢复记录按时间顺序展示。
- 原型、Spec、计划、测试报告、知识提案、Commit 和 PR 以可打开的卡片展示。
- OD Project 的文件树、文件查看、Artifact 预览和生成文件能力继续保留。
- 右侧产物区集中列出所有产物和版本，并能跳回产物对应的聊天消息。
- 后台 Job 只是实现细节，不创建相互竞争的用户会话。

## 5. 核心领域模型

### 5.1 Workspace

Workspace 拥有成员、角色、资源连接、Skills、Workflows、自动化规则、渠道配置、密钥、预算、并发限制和任务。所有 API 操作必须先在 Workspace 范围内完成鉴权，再访问数据。

### 5.2 Task

Task 是统一工作项，共同字段包括：

- ID、标题、原始提示词、类型、优先级、负责人、评审人、标签和时间信息。
- 唯一的 Project ID 与主 Conversation ID。
- Workflow Skill 与当前 Workflow Stage。
- 通用执行状态。
- Resource Binding 与 Skill Snapshot。
- 当前待处理的 Interaction（如果存在）。

第一期支持 `requirement` 和 `bug` 两种类型。

需求特有字段包括验收标准、目标用户、原型确认人和期望交付时间。Bug 特有字段包括严重程度、环境、复现步骤、日志和截图。

Task 使用以下通用执行状态：

```text
open → triaging → in_progress
                  ↘ waiting_input → in_progress
                  ↘ waiting_approval → in_progress
                  ↘ blocked
                  ↘ cancelled
in_progress → completed
```

一次执行失败属于 Stage、Run 或 Job；只有无法自动或人工恢复时，Task 才进入 `blocked`。Workflow Stage 与通用执行状态分开保存。例如，需求可能处于 `prototype_review` Stage，同时通用状态为 `waiting_approval`；Bug 可能处于 `reproduction` Stage，同时通用状态为 `in_progress`。

### 5.3 Run 与 Stage Checkpoint

Run 表示执行一个 Task Stage 的一次尝试，记录 Worker、AI CLI 配置、模型、时间、输入快照、事件流、输出、成本和最终结果分类。Stage 成功后生成 Checkpoint。中断恢复时从最近成功的 Checkpoint 继续，避免重复执行已经完成的外部副作用。

### 5.4 Artifact

Artifact 是版本化产物，必须关联 Task、来源消息、Run、Stage、Skill Snapshot 和资源版本。Artifact 类型包括原型、Spec、开发计划、测试报告、Diff、PR 和知识变更提案。

### 5.5 Interaction

Interaction 表示一个尚未完成的问题或审批请求，保存：

- Task、Conversation、Stage 和 Run ID。
- 问题内容、回答 Schema、允许回答的人、过期时间和状态。
- 各渠道的投递状态与服务商消息 ID。
- 最终接受的回答、回答人、渠道和时间。

只有第一个合法回答能够以原子方式完成 Interaction。

### 5.6 Execution Job

Execution Job 是一次 Task Stage 执行的队列记录。幂等键由 Task、Stage 和输入资源快照共同生成。Job Lease 保证同一 Stage 在同一时间只能由一个 Worker 执行。

## 6. 资源与 Skill

### 6.1 资源模型

代码仓库和知识库都是 Workspace 中的 Git 资源。

代码仓库保存 Git 服务商、Clone URL、默认分支、凭据引用、Webhook 状态和默认访问策略。知识库保存相同的 Git 身份信息，并额外保存负责人、内容范围、索引版本和知识写入策略。

Task 通过不可变 Resource Binding 使用资源：

- 资源 ID 与 Commit SHA。
- 资源角色，例如主代码仓库、关联代码仓库或知识库。
- 访问模式：`read-only`、`read-write` 或 `propose-only`。
- Worker 中的挂载路径和衍生索引版本。

跨多个仓库的任务可以修改多个仓库。每个可写仓库分别创建任务分支和 PR。只读关联仓库可以帮助 AI 理解跨服务关系，但在通过 Policy Gate 完成权限升级之前不能被修改。

### 6.2 知识库

知识库是普通的版本化目录，不是产品私有内容存储。它可以包含产品规则、API 文档、架构决策记录（ADR）、Runbook、代码规范、术语表和故障复盘。

Workspace 的知识库采用以下标准目录：

```text
knowledge/
├── README.md
├── design/
│   ├── product-vision.md
│   ├── DESIGN.md
│   ├── architecture/
│   └── decisions/
├── requirements/
│   └── <requirement-id>/
│       ├── brief.md
│       ├── decisions.md
│       └── acceptance.md
├── bugs/
│   └── <bug-id>/
│       ├── reproduction.md
│       └── resolution.md
├── prototypes/
│   └── <task-id>/
│       ├── manifest.md
│       └── review-history.md
└── progress/
    ├── tasks/
    ├── weekly/
    └── releases/
```

各目录职责如下：

- `design/` 保存产品方向、设计系统、架构、长期约束和已经批准的决策。
- `requirements/` 保存已经确认的 Brief、关键讨论结论和验收标准。
- `bugs/` 保存复现证据、根因和最终解决方案。
- `prototypes/` 保存批准版本的 Manifest、Artifact 链接、摘要和评审历史。大型原型文件仍保存在 Artifact Store，不重复提交到知识仓库。
- `progress/` 保存从 Task 生成的可读进度快照、周报和 Release 汇总。

必须区分两类真相源：

- PostgreSQL 与 Artifact Store 是运行时真相源，负责 Task 当前状态、聊天、Interaction、Run、实时进度和大型产物。
- Git Knowledge 是长期知识真相源，只保存经过确认、以后仍应该被 AI 使用的内容。

`progress/` 只能从运行时状态生成快照，不能反向覆盖 Task 状态。每个知识条目都应保留来源 Task、消息、Artifact 或代码版本的引用。

全文索引和向量索引按知识库 Commit 生成，并且必须经过 Workspace 和资源权限过滤。检索结果必须返回文件路径和版本引用。索引可以随时删除并重建，不会导致真实知识丢失。

Task 完成或关键 Stage 获得人工确认后，仍不能直接写入可信知识。knowledge Skill 根据任务证据选择目标目录，提取规则、需求结论、原型索引、进度摘要、架构决策或复盘候选，并创建知识变更提案。提案必须包含 Diff、来源、关联 Task 和影响范围。授权评审人合并提案后，新 Commit 触发索引刷新，后续任务才能使用这些新知识。

### 6.3 Skill 模型

产品保留标准、可移植的 `SKILL.md` 格式。Skill 可以包含 scripts、assets、references 和 capability 声明。Workspace 管理员可以从产品内置源、Registry、上传目录或 Git 安装、升级、禁用和授权 Skill。

Workflow 决定“什么时候做”，Skill 决定“具体怎么做”。

第一期 Skill 能力包括：

- `repo`：检出、分支、Diff、Commit 和 PR 准备。
- `knowledge`：检索、来源引用、变更提案和索引刷新。
- `prototype`：基于代码与知识上下文生成和修改原型。
- `coding`：开发、测试、调试和变更总结。
- `delivery`：提交 Commit、创建 PR 和通知相关人员。
- `auto-development`：作为 Workflow Skill 编排以上 Skills。
- `triage`：判断任务类型、选择 Workflow Skill、建议资源并评估风险。

每个 Run 保存不可变 Skill Snapshot。Skill 升级不能改变历史 Task。Shell、网络、Git 写入和 Connector 等能力必须显式声明，并由 Workspace Policy 授权。

## 7. 系统架构

OD Fork 在同一个产品代码库中演进为两个逻辑平面。

### 7.1 SaaS 控制面

控制面包含：

- Web 应用与 Task Studio。
- 登录、Workspace 成员与权限系统。
- Task、Project、Conversation、Project File、Artifact、Workflow、Interaction 和 Automation API。
- 使用 PostgreSQL 保存事务状态。
- 使用对象存储保存附件、原型、日志和报告。
- 持久化任务队列与调度器。
- Git、模型和渠道凭据的密钥存储。
- Git 服务商、企业微信和邮件 Adapter。

控制面不能执行客户代码。

### 7.2 执行面

执行面由 Worker Pool 组成。Worker 获得带 Lease 的 Job 后，创建隔离的临时执行环境，只检出已经授权的资源版本，解析不可变 Skill Snapshot，注入短期凭据，调用选定的 AI CLI，并把标准化事件持续回传控制面。

实现时以 OD daemon 的 CLI 发现、启动、流解析、Prompt 构造、Skill、question-form 和 Artifact 协议为基础。OD 原有的本地 SQLite、Electron、Loopback 信任、本地文件夹选择器和本地数据目录假设需要被替换，不能直接作为 SaaS Contract 暴露。

Worker 文件是一次性的；Project 中需要长期查看的文件、Artifact 和日志必须同步到控制面存储。

## 8. 核心流程

### 8.1 自动启动 Task

1. 用户创建 Task，提交原始提示词和 Task 类型。
2. Task 创建事件触发 Workspace Automation Rule。
3. 确定性规则检查状态、标签、执行时间、并发、预算、凭据以及禁用 AI 的标记。
4. triage Skill 选择 Workflow Skill、建议 Resource Binding 并判断风险。
5. Policy Gate 从以下结果中选择一个：
   - 自动开始；
   - 因缺少信息或权限而先询问用户；
   - 阻塞并显示明确原因。
6. 符合条件的 Stage 创建幂等 Execution Job。
7. 周期扫描器查找“符合条件但未启动”、卡住或可安全重试的 Task。周期扫描是恢复机制，不是主要触发方式。

### 8.2 需求 Workflow

```text
triage → clarification → prototype → prototype_approval
       → specification → planning → plan_approval
       → implementation → verification → delivery
       → knowledge_proposal → completed
```

原型必须经过人工确认，才能进入 Spec 和开发阶段。

### 8.3 Bug Workflow

```text
triage → reproduction → failing_test → diagnosis
       → fix → verification → delivery
       → knowledge_proposal → completed
```

缺少复现证据、目标行为不清楚或需要提升权限时，Workflow 必须请求人工输入。影响 UI 的 Bug 可以按需插入原型确认 Stage。

### 8.4 外部确认

1. Stage 创建 Interaction。
2. Channel Adapter 把同一个 Interaction 投递到 Task Studio、企业微信和可选的邮件渠道。
3. 企业微信操作携带签名 Token；邮件使用唯一回复地址或签名操作链接。
4. 入站请求依次完成验签、Workspace 身份映射、回答权限检查和去重。
5. 第一个合法回答以原子方式完成 Interaction。
6. 回答以带渠道元数据的用户消息写入 Task 主会话。
7. 被阻塞的 Stage 重新入队，并从 Checkpoint 继续。

群聊中单独发送“可以”不能被系统猜测为某个 Task 的回答。只有回复指定机器人消息、携带 Interaction Token、使用唯一回复入口或明确包含 Task ID 时才受理；否则机器人应返回待处理 Interaction 列表供用户选择。

## 9. 自动化策略

Workspace Automation Rule 可以配置：

- 可以自动执行的 Task 类型、标签、优先级和状态。
- 立即执行或定时执行窗口。
- Workspace 最大并发 Task 数和单 Task 时间/成本预算。
- 允许使用的 AI CLI 配置与模型。
- 可以自动授权的 Capability。
- 必须人工审批的 Gate。
- 明确禁止的动作。

第一期禁止自动合并 PR、部署生产环境、跨 Workspace 读取资源以及使用未声明凭据。

## 10. 安全与隔离

- 控制面的所有查询和修改都必须按 Workspace 鉴权。
- 每个 Task Stage 在隔离且可销毁的临时环境中执行。
- Worker 只能获得当前任务所需资源和短期凭据。
- 网络出口按策略限制到需要访问的 Git、包管理、模型和 Connector 地址。
- Git 写权限按 Resource Binding 授权，不能继承过大的 Workspace 通用权限。
- Worker 启动前检查 Skill Capability，并通过挂载、凭据和网络策略落实限制。
- 审计记录包含 Skill Snapshot、Resource Snapshot、命令、审批、产物、Commit 和外部渠道事件。
- AI 不能自动合并 PR、操作生产环境或直接把未经审核的内容提升为可信知识。

## 11. 失败处理

- Stage Checkpoint 让任务具备断点恢复能力。
- 临时基础设施故障使用有次数上限的指数退避重试。
- 缺少信息、测试失败、Capability 被拒绝或凭据无效等确定性失败，将 Task 转为 `blocked` 并显示原因。
- Job 使用幂等键和 Lease，因此队列重复投递不会造成重复执行。
- 取消任务时必须终止 Worker、撤销临时凭据、释放 Lease 并记录终止事件。
- 多仓库修改分别保留在各自任务分支。验证失败时不能创建正式 PR；策略可以允许创建明确标记的 Draft PR 供人工检查。
- 企业微信投递失败不能阻塞 Task Studio。通知 Adapter 可以重试并回退到邮件。
- 重复或迟到的 Interaction 回复返回已经接受的结果，不能重复恢复 Task。

## 12. 验证策略

### 12.1 单元测试

- Task 与 Workflow 状态流转。
- Policy、资源权限和 Capability Gate。
- Job 幂等、Lease、重试分类和 Checkpoint。
- Interaction 验证、身份映射、去重和过期处理。
- Skill Snapshot 解析与 Resource Binding 构造。

### 12.2 集成测试

- 使用 OD 的 Mock CLI 方式回放确定性的 Agent 事件流。
- 使用测试仓库验证 Git 检出、分支、Diff、Commit 和多仓库行为。
- 验证知识索引、来源引用、变更提案、合并事件和索引刷新。
- 使用签名回调 Fixture 验证企业微信与邮件 Adapter。
- 验证 Artifact 存储和主聊天事件顺序。

### 12.3 端到端与安全测试

- 需求：Prompt → 澄清 → 原型确认 → Spec → 开发 → PR。
- Bug：报告 → 复现 → 红色测试 → 修复 → 验证 → PR。
- 多个 Task 同时等待，并通过不同渠道收到回答。
- Worker 崩溃后从 Checkpoint 恢复，不重复发送消息或创建 PR。
- 跨 Workspace 读取代码、知识、Artifact、日志或凭据必须失败。
- 队列重投、重复 Webhook、Interaction 过期和渠道故障。

## 13. 交付拆分

完整产品范围过大，不能只写一份实施计划。正式实施前先完成 Knowledge 基线和可点击原型，再把真实产品拆成五个顺序执行的里程碑。每个里程碑分别编写 Spec、实施计划和验收测试。

### 里程碑 0：Knowledge 基线与可点击原型

- 在仓库根目录 `knowledge/` 固化设计、需求、Bug、原型和进度上下文。
- 由 `progress/tasks.md` 维护可领取任务与阶段 Gate，避免依赖超长聊天恢复上下文。
- Knowledge 获得产品负责人确认前，不开始原型编码。
- 先通过隔离的可点击原型验证 Workspace、统一任务、Task Studio、资源、Knowledge、Skill 和自动触发的信息架构。
- 原型确认后，才开始真实 SaaS 里程碑 1。

### 里程碑 1：SaaS 基础与 Task Studio

- 建立独立 OD Fork 与产品身份。
- 增加登录与 Workspace 成员系统。
- 使用 PostgreSQL 与对象存储迁移 Project、Conversation、Project File、Task 和 Artifact 的持久化，同时保留 OD Project 的用户体验。
- 实现统一任务管理与主 Task Studio。
- 支持人工创建 Task 和人工启动 Stage。

### 里程碑 2：资源、Skill 与 Worker 执行

- 增加 Git 代码仓库和 Git 知识库资源。
- 实现 Resource Binding 与不可变 Snapshot。
- 保留和治理标准 Skill。
- 将可销毁 Worker 执行从控制面分离。
- 使用 AI CLI 手动运行一个选定的 Workflow Skill。

### 里程碑 3：Workflow 自动化

- 实现通用 Task 状态、Workflow Stage、Checkpoint、Job、Lease 和重试。
- 增加需求与 Bug Workflow Skill。
- 增加 Automation Rule、Triage、Policy Gate、即时触发和周期恢复扫描。

### 里程碑 4：外部 Interaction

- 实现持久化 Interaction。
- 增加企业微信投递与回调。
- 增加邮件兜底。
- 使用外部回答恢复处于等待状态的 Stage。

### 里程碑 5：交付与知识成长

- 增加多仓库分支、验证、Commit 和 PR。
- 增加基于证据的知识变更提案和人工合并流程。
- 完成审计、预算、安全测试和故障注入测试。

## 14. OD Fork 与许可证

OD 仓库使用 Apache-2.0 许可证。Fork 必须保留根许可证和适用的版权声明，按许可证要求标记修改，并保留内置 Skill、模板和 Vendor 资产各自的独立许可证。对外分发前应完成第三方内容许可证清单。

Fork 是唯一产品代码库。它不调用外部部署的 OD 服务，也不维护另一个嵌入 OD 片段的应用。可以评估并手动移植 OD 上游变更，但上游兼容不是架构目标。

## 15. 已确认决策

- 产品形态是公网 SaaS。
- 整体 Fork OD 并独立演进，不采用拼接方案。
- Workspace 是资源、权限、Skill、Workflow、Automation 和 Task 的边界。
- 需求和 Bug 共用一个 Task 管理入口和执行引擎。
- 一个 Task 只有一条主聊天时间线。
- 一个新 Task 默认绑定一个 OD Project；Task 管理流程，Project 保留聊天、文件树和 Artifact 工作区。
- 代码仓库和知识库都是 Workspace 中的 Git 资源。
- 知识库使用 `design`、`requirements`、`bugs`、`prototypes` 和 `progress` 标准目录，并由 knowledge Skill 通过审核提案维护。
- Skill 承接 Workflow 与资源，并继续使用标准、可移植的 `SKILL.md`。
- 新 Task 通过确定性规则检查后立即触发；周期扫描用于恢复。
- 企业微信和邮件回答通过明确的 Interaction 关联任务。
- 原型确认、不可逆 Git 操作和知识提升必须经过人工审核。
- 正式实施前先完成 Knowledge 基线和可点击原型；真实产品实施拆成五个里程碑。
- 每个阶段先更新 Knowledge 和任务状态，再开始下一阶段，避免关键上下文只存在于聊天中。
