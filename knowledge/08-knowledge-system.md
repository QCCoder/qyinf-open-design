# Knowledge 系统设计

- 状态：已批准的设计基线，待实施验证
- 更新时间：2026-07-27
- 来源：`docs/superpowers/specs/2026-07-26-product-management-and-od-boundary-design.md`
- 依赖：`01-product-design.md`、`04-data-storage.md`、`07-skills-and-workflows.md`

## 1. 定位与真相源

Knowledge 是经过审核的、Git 版本化的长期事实库，不是聊天数据库，也不是另一个聊天工作区。每个 Workspace 可以通过 Resource Binding 连接一个或多个 Knowledge Resource；可信内容始终由确定的 Git Commit 定义。

Knowledge 保存产品规则、决策、规范、复盘和可复用 Runbook。Task Conversation、运行中草稿和未经审核的 AI 文本仍属于 Project Studio 或 Artifact，不能直接成为可信 Knowledge。

## 2. Resource、版本与索引

Knowledge Resource 保存 Git 服务商、仓库、分支、路径前缀、内容范围、负责人、评审人、读取权限、Proposal Policy、可信 Commit、索引状态和索引版本。上传内容必须先导入为受管 Git 仓库和初始 Commit，不建立第二种非 Git 真相源。

索引过程固定到可信 Commit，提取路径、标题、链接、内容 Hash 和权限标签，建立全文与向量索引。索引失败不替换现有可信 Commit 的可用索引。每个 Citation 至少包含 Resource、路径、Commit、行或 Chunk、内容 Hash 和检索理由；缺少 Citation 的回答必须标记为推断。

## 3. 授权检索与 Task Context

Knowledge 读取先过滤 Workspace、Resource Binding、路径 ACL 和内容敏感级别，再执行检索与重排。Task Context 只包含本次 Task 获授权的最小必要 Citation、已确认决定和版本引用；完整文件仅在权限允许时按需读取。

Task、Project 或无代码 Workspace 都不必绑定 Knowledge Resource。没有 Knowledge 的 Project 仍可使用 Conversation、上传文件、Skill 和 Artifact 完成工作。

## 4. Proposal 触发与内容

Knowledge Proposal 由明确的 Task 事实或人工请求触发，而不是由隐藏的流程阶段触发：

- 已接受的 Requirement 决策。
- 已接受的 Artifact。
- 已验证的 Bug 解决。
- 已完成交付的验收证据。
- 明确提出的 Proposal 请求。

Proposal 必须包含目标 Resource、目录、基线 Commit、Markdown/Git Diff、来源 Task/Conversation/Artifact/外部结果、变更理由、影响范围、敏感级别、建议评审人、冲突状态和验证结果。Proposal 是待审变更，不改变 Task 的已记录事实或完成状态。

## 5. 审核、合并与重建

1. Reviewer 在 Knowledge 管理界面打开 Diff 和来源证据。
2. Reviewer 批准、拒绝或要求修改具体 Proposal Version。
3. 获批 Proposal 创建 Git 分支与 Commit，并依 Policy 创建 PR 或合并到受保护分支。
4. 合并更新可信 Commit，触发再索引；后续读取显式绑定新 Commit 才能使用新知识。

AI 不能绕过 Proposal 直接把聊天写入可信主分支。基线变化时系统尝试三方合并；不能安全合并的 Proposal 保持冲突状态。删除索引后，系统必须能仅从 Resource 配置、Git Commit、Indexer Version 和 Embedding Model Version 重建相同逻辑索引。

## 6. Knowledge 管理界面边界

Knowledge UI 负责管理 Resource、版本、索引、Citation、Proposal 审核、合并和再索引，并展示权限、可信 Commit 与错误。它不承担 Project Studio 的聊天、文件工作区或 AI 执行；相关来源通过受鉴权链接回到 Task Studio 或 Project Studio。

## 7. 安全与质量

- 索引、预览和导出前执行密钥、个人信息和禁止路径检查。
- Embedding 服务只能接收 Policy 允许的内容。
- Proposal 校验坏链接、重复标题、来源缺失、目录规范和敏感级别。
- 索引、Proposal、审核、合并和再索引全部追加 Audit Event。
