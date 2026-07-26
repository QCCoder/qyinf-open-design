# 产品管理层与 Open Design 核心能力边界设计

- 日期：2026-07-26
- 状态：已完成讨论，等待书面规格审核
- 适用范围：`knowledge/` 产品设计体系的统一修订
- 主要输入：`knowledge/01-product-design.md` 至 `knowledge/12-verification-and-migration.md`

## 1. 背景与审查结论

现有设计希望把 Open Design Fork 演进为支持需求、Bug、任务、Knowledge、自动执行和外部确认的 SaaS。方向成立，但当前文档把产品管理、Workflow 和 Skill 混成了一套过重的执行平台，存在以下结构性问题：

1. `Workflow Skill`、原生任务状态和 AI 内部步骤形成多套流程真相源。
2. Task 与 Requirement/Bug 被合并为同一实体，无法清楚表达“一个产品事项拆成多个执行任务”。
3. Project 被默认描述为代码工作区，无法覆盖文档、产品、设计、运营等无代码 Workspace。
4. Task Studio 与 Project Studio 的职责重叠，存在复制聊天、文件和 Artifact 能力的风险。
5. `completed` 没有绑定任务自身的交付目标，软件任务可能在 PR 创建后过早完成。
6. “首期、首版、后续”等范围切割遍布文档，使目标能力与实施顺序混在一起。
7. Job、Stage、Checkpoint、Workflow State 等概念直接暴露到产品模型，增加不必要复杂度。

修订后的产品不围绕 Workflow 重做 OD，而是在保留 OD 核心能力的基础上增加原生产品管理层。

## 2. 产品骨架

目标导航与能力结构：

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
    ├── Workspace 与成员
    ├── 资源与集成
    ├── Worker 与 AI CLI
    ├── 凭据与权限
    └── 审计
```

端到端关系：

```text
Requirement / Bug
        ↓ 拆分
      Tasks
        ↓ 每个 AI Task 绑定
Project + Task 专属 Conversation
        ↓ 执行
Skill + AI CLI + Files + Artifacts
        ↓ 回写
Task 状态、结果、验收与审计
```

## 3. 核心职责

### 3.1 Requirement 与 Bug

Requirement 定义目标、背景、验收标准、决策和关联 Tasks。

Bug 定义现象、环境、复现信息和期望行为。Bug 可以独立存在，也可以关联 Requirement。

Requirement 与 Bug 统一归入“产品事项”入口，使用不同视图和字段，但不复制任务执行系统。需要 AI 澄清、原型、开发或验证时，创建关联 Task。

### 3.2 Task

Task 是具体执行单元，负责：

- 负责人、优先级、状态和交付目标。
- 关联 Requirement 或 Bug。
- 关联 Project 和 Task 专属 Conversation。
- 汇总进度、问题、结果、验收和审计引用。

一个产品事项可以拆成多个 Tasks。一个 Task 只绑定一个 Project，并独占其中一条 Conversation；一个 Project 可以关联多个 Tasks。

AI 执行前必须绑定 Project。纯人工管理任务可以不绑定 Project。

### 3.3 Project Studio

保留 OD 原始 Project Studio，继续负责：

- Conversation 与 AI 对话。
- 文件工作区。
- Artifact 生成、预览和版本。
- Skill 选择和执行。
- AI CLI Adapter。

Project 是通用 AI 工作空间，不强制包含代码仓库、Knowledge 或部署能力。无代码 Workspace 可以只使用 Conversation、上传文件、Skill 和 Artifact。

普通 Project 可以完全独立于 Task 使用。

### 3.4 Task Studio

Task Studio 是任务业务外壳，中间核心区域复用 Project Studio，不复制 Project Studio 的数据或执行实现。

Task Studio 增加：

- Requirement/Bug 上下文。
- 负责人、优先级和任务状态。
- 验收标准和交付目标。
- 问题、审批和结果汇总。
- Artifact、PR、部署等结果引用。

Task 时间线引用 Project Conversation 中的消息和 Artifact，不维护第二份聊天或文件副本。

### 3.5 Skills

保留 OD 标准 `SKILL.md` 及创建、编辑、安装、选择和运行能力。

Skill 负责“如何完成工作”，但不能：

- 直接写 Task 数据库。
- 任意修改业务状态。
- 绕过审批或权限。
- 自行宣布任务完成。
- 扩大资源访问范围。

Workflow 不再作为 Skill。删除 `Workflow Skill` 和 `auto-development` 顶层 Skill 作为业务状态机的设计。

### 3.6 Knowledge

Knowledge 页面负责：

- 连接和管理 Knowledge Git 仓库。
- 浏览内容、版本和索引状态。
- 配置 Project、Task 和 Skill 的读取权限。
- 展示 Citation。
- 审核、合并 Knowledge Proposal 并触发索引更新。

Skill 可以读取已授权 Knowledge，并提交有来源的变更 Proposal；未经审核的内容不能进入可信 Knowledge。

## 4. Task 状态与完成定义

面向用户只保留一套简单状态：

```text
待处理 → 进行中 → 等待处理 → 待验收 → 已完成
                    ↘ 已取消
```

“等待处理”使用原因区分等待用户回答、等待审批、等待外部系统和执行受阻，不再为每种原因创建一套顶层状态。

Run 是 Project Studio 的执行记录，不作为第二套 Task 状态。

每个 Task 必须声明交付目标：

- 文档、设计和分析任务可以以 Artifact 获批为目标。
- 开发任务可以以 PR、合并、部署或生产验证为目标。
- 其他类型使用自身可验证的结果。

只有交付目标满足并通过验收，Task 才能进入已完成。Skill 只能请求验收，Task Service 决定状态变更是否合法。

软件交付能力完整覆盖：

```text
实现 → 验证 → PR → 合并 → 部署 → 生产验证
```

具体 Task 可以声明较早的交付终点，但系统必须明确记录，不能含糊使用同一个“完成”。自动合并和自动部署由 Workspace Policy 控制；生产环境默认人工审批，不可逆操作始终人工审批。

## 5. Task Context 与 Skill API

Task Service 向 Skill 提供受控接口。

读取内容包括：

- Task 与关联 Requirement/Bug。
- 验收标准和交付目标。
- Project、Conversation 和授权资源。
- 已确认决策、回答和审批结果。
- 已有 Artifact、测试、PR、部署和验证结果。

写入命令包括：

- 追加进度。
- 提问并等待回答。
- 提交 Artifact 引用。
- 报告测试、Commit、PR、部署和生产验证结果。
- 报告阻塞。
- 请求验收。
- 提出字段修改建议。

Skill 默认只能读取和提交结果。标题、标签、优先级和负责人等字段只有在明确授权后才能直接修改。状态、审批和完成结果始终由 Task Service 校验。

所有写命令需要：

- Workspace 与 Task 鉴权。
- Schema 校验。
- 幂等键。
- 状态前置条件。
- 时间线记录。
- 审计记录。

Web 和 `od` CLI 使用同一 API 与 Contract。

## 6. 资源模型

Project 的默认资源全部可选，可以包含：

- Code Repository。
- Knowledge Repository。
- 文档和上传文件。
- 数据源。
- 外部集成。
- Skills 和 AI CLI 配置。

Task 默认继承 Project 配置，并可以缩小权限；增加额外资源必须经过授权。每次 Skill Run 固定实际使用的资源版本和权限快照。

编码 Skill 缺少代码资源时不能启动，但总结、设计、原型等 Skill 不受影响。

## 7. 执行与失败处理

执行流程：

1. 用户在 Task Studio 启动或继续处理任务。
2. Task Service 生成最小必要 Task Context 和资源授权。
3. Project Studio 在 Task 专属 Conversation 中启动 Skill 与 AI CLI。
4. Project Studio 保存消息、文件、Artifact 和 Run。
5. Skill 通过 Task API 回写进度和结果。
6. Task Service 校验并更新 Task。

不建设面向用户的通用 Workflow 编辑器、Stage 编排器或复杂自动重试系统。

执行失败时：

- 用户在同一 Task Studio 中继续处理。
- 系统在同一 Project 和专属 Conversation 下创建新的 AI Run。
- 新 Run 获得失败原因、已有结果和当前上下文。
- 旧 Run 永久保留。
- 外部副作用执行前检查已有记录，避免重复创建 PR、部署或通知。
- 无法继续时，Task 进入等待处理并显示明确原因。

## 8. 权限与安全

- Workspace 是租户与权限边界。
- 所有业务数据和资源必须携带 Workspace 范围。
- Skill 只能通过受控 Task API 和 Worker Sandbox 访问数据。
- Skill 声明 Capability，但不能自行授予权限。
- Worker 使用短期凭据，不能直接写业务数据库。
- 代码、Knowledge、外部系统和生产环境分别授权。
- 控制面管理状态和权限，Worker 执行 AI CLI 或客户内容。
- 跨 Workspace API、对象、索引、日志和 Worker 残留访问必须失败。
- 普通无代码 Workspace 不需要 Git、部署或编码权限。

## 9. 验收与追踪

完整追踪链：

```text
产品目标
→ Requirement / Bug
→ Task
→ 验收标准
→ Project Studio 执行
→ Artifact / 外部结果
→ 验收证据
→ 完成
```

必须验证：

- Requirement/Bug 可以拆分和汇总多个 Tasks。
- Task、Project 和专属 Conversation 不串线。
- 普通 Project 不关联 Task 时仍完整可用。
- 无代码 Workspace 和 Project 正常工作。
- Skill 能读取授权上下文并提交结果。
- Skill 不能越权改变状态或访问其他 Workspace。
- Task Studio 不复制 Project Studio 数据。
- AI Run 失败后可以继续且历史不丢失。
- 外部副作用不会重复。
- 不同任务类型使用各自完成条件。
- Knowledge 未经审核不能进入可信索引。
- Web 与 CLI 能力对等。
- OD Project Studio、Skill、聊天、文件、Artifact 和 AI CLI 核心回归通过。

## 10. Knowledge 文档修订规则

书面规格审核通过后，对 `knowledge/` 执行统一修订：

1. `01-product-design.md` 成为产品骨架、实体关系和能力边界的主定义。
2. `02–12` 只能细化 `01`，不得重新定义核心关系。
3. 删除把 Requirement/Bug 当作 Task 类型的旧模型。
4. 删除 `Workflow Skill`、顶层 `auto-development` Skill 和重型 Workflow 平台设计。
5. 把 Stage、Job、Lease、Checkpoint 等实现概念从产品主模型移除；确有需要的后台执行细节必须服从简化产品模型。
6. 把 Project 从代码中心模型修正为资源可选的通用 AI 工作空间。
7. 把 PR 后即完成修正为任务声明交付目标并提供验收证据。
8. 将“首期、首版、后续不做”等表述改为完整目标能力和有依赖关系的实施顺序。
9. 同步修订 requirements、prototype、status 和 tasks，消除状态与范围矛盾。
10. 建立 Requirement → Design → Verification 的追踪矩阵。

## 11. 非目标

本设计不建设：

- 第二套 Project Studio。
- 第二套聊天、文件或 Artifact 存储。
- 面向用户的通用 BPMN 或低代码 Workflow 平台。
- 由 Skill 自主管理的业务状态机。
- 强制所有 Workspace 使用代码仓库。
- 无审批写入可信 Knowledge。

这些不是延后能力，而是明确的产品边界。
