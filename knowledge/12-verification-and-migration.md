# 验证、迁移与交付门禁

- 状态：已按产品模型重整，待实施验证
- 更新时间：2026-07-27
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
| R-002、R-003 | 产品事项与 Task | Requirement/Bug 具有独立结构化详情；每个 Task 最多关联一个 Requirement 和一个 Bug，第二个同类型关联必须被拒绝；每个产品事项可关联多个 Tasks；聚合不替代 Task 状态 | 领域约束单元测试与 ProductItem/Task API Contract 测试分别尝试关联第二个 Requirement 和第二个 Bug 并断言拒绝；另以拆分/聚合端到端测试验证正常关联 |
| R-004 | Project 独立性与资源可选性 | Project 可独立使用；无 Git、Knowledge、部署权限或代码资源的 Workspace/Project 仍可工作 | 独立 Project、无代码 Project 和未授权代码 Skill 的端到端测试 |
| R-005 | Task、Project 与专属 Conversation | 每个 AI Task 只有一个 Project 和一条专属 Conversation；普通 Conversation 和其他 Task 上下文不被修改或串用 | 绑定约束集成测试、普通 Conversation Fork 测试和多 Task 隔离端到端测试 |
| R-006 | Task Studio 与 Project Studio | Task Studio 复用 Project Studio 的 Conversation、文件与 Artifact 数据，并展示 Task 管理与验收外壳 | 持久化引用集成测试、组件回归测试和 Task Studio 端到端测试 |
| R-007 | Task 状态、等待和交付目标 | 状态与等待原因遵守唯一状态模型；只有声明目标满足且验收证据通过时才能完成 | 状态机/Acceptance 单元测试、非法转换 Contract 测试和完成门禁端到端测试 |
| R-008 | 证据化软件交付 | 测试、Commit、PR、合并、部署、生产验证和回滚均可追溯；外部效果不因重试重复执行 | Result Reference 单元测试、Inbox/Outbox 与外部效果去重集成测试、生产失败/回滚端到端测试 |
| R-009 | Task Context 与 Skill 命令 | 只有获授权上下文可见；Task commands 受 Schema、权限、幂等、前置条件和审计约束 | Context/命令单元测试、API Contract 测试、Mock CLI 与 Worker 集成测试 |
| R-010 | Knowledge 审核与 Citation | Citation 可追溯；Proposal 必经审核、合并和再索引后才成为可信 Knowledge | Citation 权限测试、Proposal 合并/索引集成测试和 Knowledge 审核端到端测试 |
| R-011 | Web 与 `od` CLI 对等 | Web 与 CLI 使用相同 Contract、授权、状态校验、幂等和审计路径 | DTO/端点 Contract 测试、`od --json`/`--prompt-file` 测试和双入口端到端测试 |

## 3. 测试层级

- 单元测试覆盖 ProductItem/Task 聚合、Task 状态、Acceptance、Task Context 命令、权限、Result Reference、幂等键和 Knowledge Proposal。
- Contract 测试覆盖 `/api/*` DTO、SSE 向前兼容、`od --json`、`--prompt-file`、Task/Project/Conversation 绑定以及跨 Workspace 拒绝。
- 集成测试覆盖 PostgreSQL 事务、Outbox/Inbox、对象与 Artifact 原子性、Worker Lease、短期凭据、Mock CLI、Resource 版本、Proposal 合并与外部效果去重。
- 端到端测试覆盖 Requirement 和 Bug 拆分、独立 Project、无代码 Project、Task Studio 复用、Interaction 身份/版本绑定、接受交付目标、生产验证失败与回滚阻止完成。
- 回归测试覆盖 OD Project Studio、Conversation、文件、Artifact、Question Form、标准 `SKILL.md` 与 AI CLI Adapter。

## 4. 迁移与发布门禁

迁移按受控瘦身进行：先使旧入口不可达，再替换数据与执行 Contract，最后在回退窗口后物理删除。历史 Project、Conversation、Message、File 和 Artifact 可以导入，但不得伪造 Requirement、Bug 或 Task；导入按 Project 隔离并验证聊天顺序、文件 Hash、Artifact、链接和 Workspace 范围。

每次发布先做向前兼容 Schema 扩展，再切换读写，最后清理旧路径。任何生产发布均需安全、恢复、审计和交付目标门禁；数据迁移、权限变更和不可逆操作必须人工批准。生产验证失败或回滚发生时，禁止将相关 Task 标为完成。

## 5. 原型验收

可点击原型必须证明 Requirement/Bug 详情、Task 拆分、Task Studio/Project Studio 复用、专属 Conversation、无代码 Project、Skill 的 Task Context 读取与结果回报、交付目标验收和 Knowledge Proposal 审核；同时验证 noindex、无真实 API 请求、中文、键盘操作和 720px 响应式。原型只能验证信息架构，不能证明生产安全或执行能力。
