# Knowledge 系统设计

- 状态：完整草案，等待统一审核
- 更新时间：2026-07-23
- 依赖：`04-data-storage.md`、`07-skills-and-workflows.md`

## 1. 定位

Knowledge 是普通 Git 仓库或 Git 仓库中的明确目录，不是聊天数据库的别名。它只保存经过确认、以后仍应该被 AI 和人复用的长期知识。

当前产品仓库根 `knowledge/` 是本产品开发的 Knowledge。未来 SaaS 中每个 Workspace 通过 Resource 绑定自己的一个或多个 Knowledge 仓库，两者使用相同治理原则。

## 2. 标准目录

```text
knowledge/
├── README.md
├── design/
│   ├── 00-index.md
│   └── decisions/
├── requirements/
├── bugs/
├── prototypes/
└── progress/
    ├── tasks.md
    └── plans/
```

Workspace 可以扩展目录，但必须在 README 中说明用途和维护者。

## 3. Knowledge Resource

Knowledge Resource 保存：

- Git 服务商、仓库、默认分支和路径前缀。
- 内容范围、负责人和评审人。
- 默认读取权限和 Proposal Policy。
- 当前可信 Commit。
- 索引状态、索引版本和最近错误。
- 文档语言、敏感级别和保留策略。

一个 Workspace 可以绑定多个 Knowledge Resource，例如产品、支付、运维和设计系统知识。Task 只读取 Resource Binding 允许的集合。

## 4. 导入与同步

Knowledge 可以连接远程 Git，也可以上传目录压缩包。上传内容通过 Import Service 转换为私有受管 Git 仓库和初始 Commit，不建立第二种非 Git Knowledge 真相源。

1. 验证仓库身份、上传内容和凭据。
2. 读取默认分支固定 Commit。
3. 扫描允许的 Markdown、文本和结构化文档。
4. 提取路径、标题、链接、来源元数据和内容 Hash。
5. 建立全文索引和向量索引。
6. 发布 `knowledge.index_ready`。

Webhook 或周期同步检测新 Commit。索引构建失败不会改变当前可信 Commit 的可用索引。

## 5. 检索

Knowledge Skill 根据 Task、Stage、Resource Role 和查询目的生成检索请求。检索顺序：

1. Workspace 与 Resource 权限过滤。
2. 路径、标签和文档类型过滤。
3. 全文与向量召回。
4. 去重和相关性重排。
5. 返回最小必要片段。

每个 Citation 包含 Resource、路径、Commit、行或 Chunk、内容 Hash 和相关性理由。回答无法提供 Citation 时，必须明确标记为推断。

## 6. Context Assembly

- 已确认决策、验收标准和当前 Stage 输入优先级最高。
- 同一事实的多个版本优先选择 Task Binding 固定的 Commit。
- Citation 进入 Run Context Package，完整文件按需读取。
- 检索 Token 预算由 Stage 和 Workspace Policy 限制。
- Context Assembly 结果保存 Query、过滤器、Citation 和选择理由，便于调试。

## 7. Knowledge Proposal

触发来源：

- 需求、原型或 Plan 获得确认。
- Bug 根因和验证完成。
- PR 创建或合并。
- 架构决策被批准。
- 运维复盘或规则更新。

Proposal 必须包含：

- 目标 Resource、目录和基线 Commit。
- Markdown/Git Diff Artifact。
- 来源 Task、Message、Artifact、Commit 和 PR。
- 新增、修改或废弃理由。
- 影响范围、敏感级别和建议评审人。
- 冲突状态和验证结果。

## 8. 审核与合并

1. Reviewer 在 Task Studio 打开 Diff。
2. Reviewer 可以批准、拒绝或要求修改。
3. 批准绑定 Proposal Version 和基线 Commit。
4. Knowledge Skill 创建分支和 Commit。
5. 根据 Policy 创建 PR 或直接合并受保护的 Knowledge 分支。
6. 合并事件更新可信 Commit并触发新索引。
7. 后续 Run 只有在绑定新 Commit 后才能使用新知识。

AI 不能绕过 Proposal 把聊天直接写入可信主分支。

## 9. 即时 Plan 与进度

- `progress/tasks.md` 保存稳定任务和 Gate，不保存实时数据库状态的唯一副本。
- 详细 Plan 只在任务真正进入 planning 时生成。
- 已批准 Plan 通过 Proposal 进入 `progress/plans/`。
- Implementation 使用已经批准且固定版本的 Plan Artifact；Knowledge Proposal 默认异步审核，不改变该批准事实。
- Planning Stage 的 Plan Proposal 与 Task 完成后的总结 Proposal 是不同变更，可以由 Policy 合并评审，但不能相互覆盖来源。
- Plan 完成后补充实际结果、验证证据和偏差。
- Task 实时进度仍以 PostgreSQL 为真相源，Knowledge 只保存可读快照。

## 10. 冲突和过期

- 基线 Commit 变化时自动尝试三方合并。
- 无法安全合并的 Proposal 进入 conflict，不能自动批准。
- 引用已删除路径的 Citation 标记 stale，但保留历史 Commit 可追溯。
- 需求或代码变化导致 Plan 过期时，旧 Plan 保留并标记 superseded。
- Knowledge 文档可以通过新 ADR 或废弃标记替代，不能无痕改写历史结论。

## 11. 安全与质量

- 索引前执行密钥、个人信息和禁止路径扫描。
- 敏感文档通过 Resource 和路径 ACL 过滤。
- Embedding 服务只能接收 Policy 允许的内容。
- Proposal 检查坏链接、重复标题、来源缺失和目录规范。
- 所有索引和 Proposal 操作记录 Audit Event。

## 12. 可重建性

删除数据库中的搜索索引后，系统必须能够仅根据：

- Knowledge Resource 配置
- Git Commit
- Indexer Version
- Embedding Model Version

完整重建相同逻辑索引。索引中不得存在 Git 和元数据中都无法恢复的唯一知识。
