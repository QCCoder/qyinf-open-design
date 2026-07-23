# 首期产品需求

- 状态：待产品负责人确认
- 更新时间：2026-07-23
- 来源：产品讨论与编号系统设计文档

## P0 需求

### R-001 Workspace 与资源

用户可以创建 Workspace、管理成员，并绑定多个 Git 代码仓库和至少一个 Git Knowledge 仓库。

验收标准：

- 仓库显示连接状态、默认分支、用途和访问策略。
- 用户可以连接远程 Git，也可以上传代码或 Knowledge 压缩包并转换为受管 Git Resource。
- Task 可以选择多个关联仓库，并区分只读、可写和仅提案权限。
- 不同 Workspace 的资源、凭据、Artifact 和运行日志不可互相读取。

### R-002 统一任务管理

需求和 Bug 位于同一任务入口，通过任务类型、字段、状态和 Workflow 区分。

验收标准：

- 用户可以创建需求或 Bug；原始描述成为主聊天的第一条消息。
- 列表可按类型、状态、负责人和风险筛选。
- Task 展示当前 Stage、等待对象、最近活动和自动化状态。

### R-003 Task Studio

一个 Task 默认创建并绑定一个 OD Project。Task 管理业务流程，Project 保留原有 Web 聊天、文件树、文件查看和 Artifact 预览；澄清、调试、进度和产物均在主聊天中可追踪。

验收标准：

- 创建需求或 Bug 时原子创建 Task、Project 和 Primary Conversation。
- 原始 Prompt 是 Project 主聊天的第一条不可变消息。
- 点击 Task 后能够继续使用 OD Project 的聊天和文件工作区。
- 原型、Spec、计划、测试报告、Diff 和 PR 以可打开 Artifact 卡片出现。
- 每个消息和 Artifact 可追溯到 Stage、Run、Skill Snapshot 和资源版本。
- 用户可以在同一界面回答问题、确认原型和查看开发进度。

### R-004 Skill 与 Workflow

产品保留标准、可移植的 `SKILL.md`，并用 Skill 连接 Workflow、代码仓库和 Knowledge。

验收标准：

- Workspace 可安装、启用、升级和授权 Skill。
- Workflow Stage 明确调用哪个 Skill 以及允许的能力。
- 历史 Run 始终保留执行时的 Skill 版本。

### R-005 自动触发与恢复

新 Task 先经过确定性 Policy Gate，再由 AI Triage 选择 Workflow、资源和风险；周期扫描负责漏单恢复。

验收标准：

- 重复事件不会生成重复 Job、重复消息或重复 PR。
- Job 支持 Lease、Checkpoint、重试、暂停和人工恢复。
- 高风险或信息不足的 Task 进入等待人工处理，而不是盲目执行。

### R-006 外部确认

系统优先通过企业微信请求确认，邮件作为兜底渠道。

验收标准：

- 每个外部问题都有独立 Interaction 标识，并绑定 Task、Stage、Run 和允许回答者。
- 多个 Task 同时等待时，回复仍能准确路由。
- Interaction 支持过期、重复回复和无权限回复处理。

### R-007 开发与交付

原型确认后，系统生成 Spec，并在 planning Stage 基于最新代码和 Knowledge 即时生成开发 Plan；Plan 确认后才在隔离 Worker 中修改代码、运行验证并创建 PR。

验收标准：

- 每个可写仓库使用独立任务分支和 PR。
- 测试结果、Commit 和 PR 回写主聊天。
- 首期不自动合并 PR，不自动部署生产环境。

### R-008 Knowledge 成长

关键 Stage 或 Task 完成后，knowledge Skill 基于证据生成知识变更提案，由人审核合并。

验收标准：

- 提案包含 Diff、来源 Task、相关 Artifact 和影响范围。
- 只有合并后的 Knowledge Commit 才进入检索索引。
- 检索结果返回文件路径与 Commit，索引可删除后重建。

## 首期非目标

- 自动合并 PR 或自动生产部署。
- 无人工审核的 Knowledge 自动写入。
- 为所有 AI 提供商重写统一 Agent Runtime。
- 在首个可点击原型中连接真实 Git、AI CLI、企业微信、邮件或后端数据库。

## 非功能要求

- 所有 Workspace 数据、对象、索引、队列、日志和凭据必须隔离。
- Worker 崩溃后可以从 Lease、Context Package 和 Checkpoint 恢复，不重复外部副作用。
- Web 与 `od` CLI 使用同一 API 和 Contract。
- Task、Message、Approval、Skill Snapshot、Resource Snapshot、Commit 和 PR 可审计。
- 详细实施 Plan 在任务开始时生成，确认后写入 Knowledge，不提前维护全局超长 Plan。
- 系统设计统一审核、原型确认和对应即时 Plan 均为编码 Gate。
