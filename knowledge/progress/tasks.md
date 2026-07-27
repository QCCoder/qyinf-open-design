# 任务规划

- 更新时间：2026-07-27
- 规则：按依赖顺序推进；每个 Task 在开始时生成即时实施 Plan，并以验收证据关闭。

## 已完成的设计基线

| ID | 任务 | 状态 | 完成条件 |
|---|---|---|---|
| D-001 | 重整产品事项、Task、Project Studio 与 Knowledge 书面模型 | 已完成 | 编号设计、原型范围和进度资料一致，不再以旧的流程中心模型定义产品 |

## 下一步实施任务（依赖顺序）

| 顺序 | ID | 任务 | 依赖 | 完成条件 |
|---|---|---|---|---|
| 1 | I-001 | 产品事项与 Task 信息架构 | D-001 | Requirement/Bug 结构化详情、Task 关联和聚合 Contract 已验证 |
| 2 | I-002 | Task Studio / Project Studio 组合证明 | I-001 | Task Studio 复用 Project Studio 数据；专属 Conversation 与独立 Project 均已验证 |
| 3 | I-003 | Task Context 与 command Contract | I-002 | 获授权读取、命令校验、幂等、Timeline、审计及 Web/CLI 对等已验证 |
| 4 | I-004 | 持久化与授权 | I-003 | Workspace 隔离、Result Reference、Resource 可选、短期凭据和恢复路径已验证 |
| 5 | I-005 | 完整验收流程 | I-004 | 交付目标、验收证据、生产批准、验证失败、回滚和 Knowledge Proposal 闭环已验证 |

## 实施纪律

- 每项实施 Task 必须先写当前仓库状态下的即时 Plan，再修改应用代码。
- 每个 AI Task 使用一个 Project 和一条专属 Conversation；纯人工 Task 与独立 Project 可不绑定。
- 无代码 Workspace 不要求 Git 或部署权限。
- 任何外部效果必须通过授权、幂等与审计；生产默认人工批准，数据迁移、权限变更和不可逆操作始终人工批准。
- 旧的流程中心、缩减范围或“以后再做”的表述不构成当前计划或验收依据。
