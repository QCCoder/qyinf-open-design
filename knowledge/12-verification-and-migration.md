# 验证、迁移与交付门禁

- 状态：已批准的设计基线，待实施验证
- 更新时间：2026-07-27
- 来源：`docs/superpowers/specs/2026-07-26-product-management-and-od-boundary-design.md`
- 依赖：`01-product-design.md` 至 `11-ui-and-prototype.md`

## 1. 验证原则与追踪链

每个可观察的 Bugfix 先建立 Red Spec；功能以最轻但能观察真实症状的测试层验证。完成声明必须附带当前运行的验收证据，Web 与 `od` CLI 必须消费同一 Contract。

```text
Product Goal → Requirement/Bug → Task → Acceptance Criteria
→ Project Studio Run → Artifact/External Result → Evidence → Completion
```

## 2. 必须覆盖的验证矩阵

| Requirement | 范围 | 必须证明的行为 | 验证方法 |
|---|---|---|---|
| R-001 | Workspace 管理与隔离 | 管理员权限受 Workspace 限制；跨 Workspace 访问和 Worker 残留访问被拒绝且不泄露对象存在性 | 权限单元测试、跨租户 API/下载/检索 Contract 测试和 Worker 清理集成测试 |
| R-002、R-003 | 产品事项与 Task | Requirement/Bug 具有独立结构化详情与 `draft|active|closed|archived` 非执行生命周期、Owner、Labels；每个 Task 最多关联一个 Requirement 和一个 Bug；聚合及 ProductItem 状态不替代/改变 Task 状态 | 领域约束与 ProductItem API Contract 测试覆盖生命周期合法/非法转换、激活无 Owner、跨 Workspace Owner/Label 拒绝、关闭/恢复不级联 Task、关联第二个同类型事项拒绝；拆分/聚合 UI/CLI 双入口 E2E 验证正常行为 |
| R-004 | Project 独立性与资源可选性 | Project 可独立使用；无 Git、Knowledge、部署权限或代码资源的 Workspace/Project 仍可工作 | 独立 Project、无代码 Project 和未授权代码 Skill 的端到端测试 |
| R-005 | Task、Project、专属 Conversation 与内容隔离 | 每个 AI Task 只有一个 Project/专属 Conversation；File/Artifact 区分 Project 全局、Task 私有和逐版本明确共享；默认私有、共享/提升受权且新版本不继承；`reference` 仅限元数据和引用关系，`read` 才可读取内容 | 绑定约束、普通 Conversation Fork、内容 Owner/Visibility/Share Grant 存储约束测试；同 Project 两 Task 的列表/搜索/详情/预览/下载/Task Context/引用/验收跨 Task 拒绝 Contract/E2E；对 reference-only 授权分别断言元数据/引用成功，而预览、下载、Task Context 内容注入均被拒绝且不泄露内容；显式 read 共享、撤销、提升、新版本重新授权的正反测试 |
| R-006 | Task Studio 与 Project Studio | Task Studio 复用 Project Studio 的 Conversation、文件与 Artifact 数据，并展示 Task 管理与验收外壳 | 持久化引用集成测试、组件回归测试和 Task Studio 端到端测试 |
| R-007 | Task 状态、等待和验收权威 | 等待条件解决后可受权恢复；请求者/决策者/前置条件完整；接受完成，拒绝/返工回到进行中或有效等待；证据失效可审计返工；Skill/Worker 不能决策；自动验收受风险限制 | 状态机/Acceptance 单元测试；等待-回答-恢复、拒绝/返工、并发决定、失效重开 Contract 测试；低风险客观自动接受正例及生产/迁移/权限/不可逆自动接受拒绝 E2E |
| R-008 | 证据化软件交付 | 测试、Commit、PR、合并、部署、生产验证和回滚均可追溯；外部效果不因重试重复；生产失败只影响范围包含生产或被其失效证据的 Task | Result Reference、目标/证据关系单元测试；Inbox/Outbox 与外部效果去重集成测试；“生产验证目标被失败阻止”和“PR 目标不因后续生产失败重开”成对 E2E，以及证据失效返工测试 |
| R-009 | Task Context 与 Skill 命令 | 只有获授权上下文可见；Task commands 受 Schema、权限、内容 Visibility/Share Grant、幂等、前置条件和审计约束；reference-only 不能把内容注入 Context | Context/命令单元测试、同 Project 跨 Task 内容拒绝 API Contract 测试、reference-only Context 内容注入拒绝且仅保留元数据/引用的负向测试、Mock CLI 与 Worker 隔离/恢复集成测试 |
| R-010 | Knowledge 审核与 Citation | Citation 可追溯；Proposal 必经审核、合并和再索引后才成为可信 Knowledge | Citation 权限测试、Proposal 合并/索引集成测试和 Knowledge 审核端到端测试 |
| R-011 | Web 与 `od` CLI 对等 | ProductItem、Task、Project、Task Context commands、Interaction、Knowledge、Skill、Acceptance、External Result 的每项业务操作均有双入口并使用同一 Contract/授权/状态/幂等/审计路径 | 按下述逐能力清单运行端点/DTO Contract、`od --json`/`--prompt-file`、Web/CLI 同 fixture 双入口 E2E；任一业务动作只有单入口即失败 |

### R-011 双入口逐能力清单

| 能力 | Web 与 CLI 都必须验证 |
|---|---|
| ProductItem | list/get/create/update、Owner/Labels、activate/close/archive/restore、link/aggregate Tasks |
| Task | list/get/create/update、bind Project、start/wait/resume/cancel、读取 Timeline/交付目标 |
| Project | list/get/create/update、普通/Task Conversation、File/Artifact；CLI 预览可返回路径/URL/JSON |
| Task Context commands | 读取 Context；`append_progress`、`ask_user`、`attach_artifact`、`report_verification`、`report_external_result`、`report_blocked`、`request_acceptance`、`suggest_field_change` |
| Interaction | list/get、answer、approve/reject versioned request |
| Knowledge | Resource、search/Citation、Proposal create/get/review/merge、index status/rebuild |
| Skill | Package/Version/Installation list/get、install/configure/authorize/run |
| Acceptance | request/show/accept/reject/rework，包括自动验收拒绝边界 |
| External Result | list/get/report test/Commit/PR/merge/deployment/production verification/rollback |

## 3. 测试层级

- 单元测试覆盖 ProductItem/Task 聚合、Task 状态、Acceptance、Task Context 命令、权限、Result Reference、幂等键和 Knowledge Proposal。
- Contract 测试覆盖 `/api/*` DTO、SSE 向前兼容、`od --json`、`--prompt-file`、ProductItem 生命周期、Task/Project/Conversation 绑定、同 Project 跨 Task File/Artifact 拒绝以及跨 Workspace 拒绝；reference-only 对元数据/引用允许、对预览/下载/Task Context 内容注入拒绝，并验证拒绝响应不含内容、片段或可下载 URL。
- 集成测试覆盖 PostgreSQL 事务、Outbox/Inbox、对象与 Artifact 原子性、Owner/Visibility/Share Grant、Worker Lease、短期凭据、Mock CLI、Resource 版本、Proposal 合并与外部效果去重。
- 端到端测试覆盖 Requirement 和 Bug 拆分、ProductItem Owner/Labels/关闭不级联、独立 Project、无代码 Project、Task Studio 复用、同 Project 两 Task 私有内容拒绝与显式共享、reference-only 的元数据/引用可用与预览/下载/Task Context 内容访问拒绝、Interaction 身份/版本绑定和等待恢复、验收接受/拒绝/返工、生产目标失败阻止与 PR 目标不受后续失败影响。
- 回归测试覆盖 OD Project Studio、Conversation、文件、Artifact、Question Form、标准 `SKILL.md` 与 AI CLI Adapter。

## 4. 迁移与发布门禁

迁移按受控瘦身进行：先使旧入口不可达，再替换数据与执行 Contract，最后在回退窗口后物理删除。历史 Project、Conversation、Message、File 和 Artifact 可以导入，但不得伪造 Requirement、Bug 或 Task；导入按 Project 隔离并验证聊天顺序、文件 Hash、Artifact、链接和 Workspace 范围。

每次发布先做向前兼容 Schema 扩展，再切换读写，最后清理旧路径。任何生产发布均需安全、恢复、审计和交付目标门禁；数据迁移、权限变更和不可逆操作必须人工批准。生产验证失败或回滚只禁止交付目标/验收标准包含该生产证据、或目标证据被其明确失效的 Task 完成；较早范围 Task 记录结果并创建/关联后续 Task，不被隐式重开。

## 5. 原型验收

可点击原型必须证明 Requirement/Bug 详情、Task 拆分、Task Studio/Project Studio 复用、专属 Conversation、无代码 Project、Skill 的 Task Context 读取与结果回报、交付目标验收和 Knowledge Proposal 审核；同时验证 noindex、无真实 API 请求、中文、键盘操作和 720px 响应式。原型只能验证信息架构，不能证明生产安全或执行能力。
