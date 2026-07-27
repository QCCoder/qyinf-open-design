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

| 范围 | 必须证明的行为 |
|---|---|
| 产品事项 | Requirement/Bug 的结构化详情、Task 拆分与聚合不替代 Task 状态 |
| Task 与 Project | 每个 AI Task 只有一个 Project 和一条专属 Conversation；Project 仍可独立使用 |
| 无代码操作 | Resource 可选；无 Git、部署权限或代码资源的 Workspace/Project 仍可工作 |
| Task Context | 只有获授权读取可见；Task commands 受 Schema、权限、幂等、前置条件和审计约束 |
| 租户与状态 | 跨 Workspace 与非法状态访问被拒绝，且不泄露对象存在性 |
| 执行恢复 | 失败后在同一 Task/Conversation 创建新 Run，并保留完整历史 |
| 外部效果 | PR、部署、通知和回滚使用意图与结果去重，不因重试重复执行 |
| 交付与验收 | 声明交付目标、外部结果和验收证据共同决定完成 |
| Knowledge | Citation 可追溯；Proposal 必经审核、合并和再索引 |
| Contract 与回归 | Web/CLI Contract 对等；OD Project Studio 与 Skill 核心链路不回归 |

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
