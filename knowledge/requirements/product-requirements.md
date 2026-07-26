# 产品需求

- 状态：书面规格审核稿
- 更新时间：2026-07-26
- 来源：`knowledge/01-product-design.md` 与产品管理边界设计

本文件定义可观察的产品行为。每项需求引用负责的设计章节；实现、原型和验证必须保持这些需求的完整范围。

## R-001 Workspace 管理与隔离

**负责设计：** `01-product-design.md` 第 4、10 节。

平台管理员能够创建 Workspace 并指定首个 Workspace 管理员；Workspace 管理员只能管理本 Workspace 的成员、资源、权限和配置。

验收标准：

- 所有 Project、产品事项、Task、Conversation、Artifact、资源、Skill Installation、凭据、索引、日志和审计记录都带有 Workspace 范围。
- 任何跨 Workspace 的读取、写入、搜索、下载或 Worker 残留访问均被拒绝并记入审计。
- Workspace 管理员不能创建平台管理员，也不能管理其他 Workspace。

## R-002 Product Item：Requirement 与 Bug

**负责设计：** `01-product-design.md` 第 4、5.1、5.2 节。

用户能够在“产品事项”入口创建、查看和筛选 Requirement 与 Bug。它们是不同字段和视图的产品事项，不是执行任务。

验收标准：

- Requirement 保存目标、背景、验收标准、决策和关联 Tasks。
- Bug 保存现象、环境、复现信息、期望行为和关联 Tasks，并可关联 Requirement。
- Requirement 或 Bug 可以在没有任何 Task 时独立存在；产品界面和 API 不把它们表示为执行任务。

## R-003 Task 拆分与聚合

**负责设计：** `01-product-design.md` 第 5.3、11 节。

用户能够把一个 Requirement、一个 Bug 或两者拆分为多个 Tasks，并从产品事项查看关联 Task 的状态、结果和验收汇总。

验收标准：

- 一个产品事项可以关联多个 Tasks，且每个 Task 保留其来源产品事项引用。
- Task 保存负责人、优先级、状态、交付目标、验收标准、进度、问题、结果和审计引用。
- 产品事项汇总不改变任何关联 Task 的独立状态、交付目标或验收证据。

## R-004 Project 独立性与资源可选性

**负责设计：** `01-product-design.md` 第 5.4、9 节。

Project 是独立的通用 AI 工作空间，不要求关联 Task、代码仓库、Knowledge 仓库或部署能力。

验收标准：

- 用户可以创建、聊天和运行一个不关联 Task 的 Project。
- 一个 Project 可以关联零到多个 Tasks，并保留普通 Conversation。
- 无代码 Project 可以只使用 Conversation、上传文件、Skill 和 Artifact；代码 Skill 在未授权代码资源时不能启动。

## R-005 Task 与专属 Conversation

**负责设计：** `01-product-design.md` 第 5.3–5.5、6 节。

每个 AI Task 只绑定一个 Project 和一条 Task 专属 Conversation；Task Studio 使用该 Conversation 作为任务时间线。

验收标准：

- AI 启动前，Task 必须绑定 Project；纯人工管理 Task 可以不绑定。
- 新 Task 不修改 Project 中已有的普通 Conversation 或其他 Task Conversation。
- 从普通 Conversation 创建 Task 时创建 Fork 或快照；原 Conversation 不被原地转换。
- 同一 Project 的多个 Tasks 不能串用消息、文件、Artifact、结果或验收证据。

## R-006 Task Studio 包装 Project Studio

**负责设计：** `01-product-design.md` 第 6 节。

Task Studio 提供产品事项上下文、任务管理和验收能力，并复用 Project Studio 的 Conversation、文件、Artifact、Skill 和 AI CLI 执行能力。

验收标准：

- Task Studio 显示负责人、优先级、状态、交付目标、验收标准、问题、审批和 Task Result References。
- Task Studio 不创建第二套聊天、文件或 Artifact 存储；时间线和产物可追溯到 Project Studio。
- 用户可在同一 Task Studio 中查看任务上下文、继续专属 Conversation、处理问题并审阅结果。

## R-007 Task 状态、等待和交付目标

**负责设计：** `01-product-design.md` 第 7 节。

产品对用户只呈现一套 Task 状态，并根据每个 Task 的声明交付目标和证据决定完成。

验收标准：

- 状态只能是“待处理、进行中、等待处理、待验收、已完成、已取消”，并遵循已定义的状态图。
- 等待处理必须记录 `user_input`、`approval`、`external_system` 或 `blocked_execution` 中的一个 `waiting_reason`。
- 每个 Task 声明 Artifact 获批、PR 创建、合并、部署、生产验证或其他可验证结果作为交付目标。
- 只有目标满足、Task Result References 已关联并通过验收后，Task 才能完成。

## R-008 证据化软件交付

**负责设计：** `01-product-design.md` 第 5.9、7、10 节。

软件 Task 能够在其声明的范围内追踪实现、验证、PR、合并、部署、生产验证和回滚记录，而不把任何单一环节默认为完成。

验收标准：

- Task Result Reference 能引用测试、Commit、PR、合并、部署、生产验证、回滚和其他外部结果，并保存来源、时间、状态和证据。
- 若 Task 声明合并、部署或生产验证为目标，PR 创建本身不能使 Task 完成。
- 若 Task 声明回滚责任，回滚结果和证据必须可审计并可从 Task 查看。
- 创建 PR、部署、通知或回滚前检查已有结果引用，避免重复外部副作用。

## R-009 Task Context 与 Skill 命令 API

**负责设计：** `01-product-design.md` 第 7、8、10 节。

Skill 在 Task 专属执行中读取受控 Task Context，并仅通过受控 Task API 报告进度和结果。

验收标准：

- Task Context 包含 Task、关联产品事项、验收标准、交付目标、Project、Conversation、授权资源、回答、审批和已有结果。
- Skill 可以追加进度、提问、提交 Artifact、报告结果、报告阻塞、请求验收和提出字段修改建议。
- 每个写命令执行 Workspace/Task 鉴权、Schema 校验、幂等检查、状态前置条件、时间线记录和审计记录。
- Skill 不能直接写 Task 数据库、改变状态、批准操作、完成 Task 或扩张资源权限。

## R-010 Knowledge 审核与 Citation

**负责设计：** `01-product-design.md` 第 5.8、9 节。

Knowledge Resource 是受授权的版本化长期知识；只有经过审核并合并的 Proposal 才能成为可信 Knowledge。

验收标准：

- 检索结果返回 Citation，至少包含文件路径和版本引用，并遵守 Workspace 和资源权限。
- Skill 提交的 Knowledge Proposal 包含 Diff、来源、关联 Task 和影响范围。
- 未审核 Proposal 和聊天内容不能进入可信索引；审核人合并后才触发索引更新。
- 已合并知识条目能追溯到来源 Task、消息、Artifact 或代码版本。

## R-011 Web 与 `od` CLI 对等

**负责设计：** `01-product-design.md` 第 8、11 节。

用户可通过 Web 和 `od` CLI 完成相同的 Task 管理、受控执行、结果报告和验收操作。

验收标准：

- Web 与 `od` CLI 使用同一 API 和 Contract，不存在仅供其中一方使用的业务状态路径。
- 两个界面都能读取 Task 状态、等待原因、交付目标、验收证据和 Task Result References。
- 两个界面都遵守相同的 Workspace 鉴权、状态校验、幂等和审计规则。

## 需求追踪要求

每项实现、原型和验证记录必须引用一个或多个 R-ID，并说明使用的验收证据。若设计细节与本文件冲突，应按 `knowledge/README.md` 的权威性规则修复冲突，而不是缩减需求范围。
