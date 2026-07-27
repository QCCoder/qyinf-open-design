# Skills 与 Task Integration

- 状态：已批准的设计基线，待实施验证
- 更新时间：2026-07-27
- 来源：`docs/superpowers/specs/2026-07-26-product-management-and-od-boundary-design.md`
- 依赖：`03-domain-model.md`、`06-worker-and-ai-cli.md`

文件名作为 Knowledge 索引中的稳定引用保留；本文件的责任是“Skills and Task Integration”，不定义面向用户的通用编排平台。

## 1. 职责边界

```text
Task Service：拥有 Task 状态、交付目标、验收与审计
Project Studio：拥有 Conversation、Files、Artifacts 与 Run 历史
Skill：描述如何完成获授权的工作并报告事实
Policy：决定本次可批准的权限
Worker：落实目录、网络、凭据与进程限制
```

Standard `SKILL.md` remains portable and versioned. Skill 声明可需要的 Capability，但只接收本次获批的最小权限。它读取 Task Context，通过 Task commands 报告进度、问题、Artifact、验证和外部结果；它不拥有 Task state，也不能批准或完成 Task。

系统操作、集成操作和人工操作仍是原生产品操作，不把它们伪装为 Skill。

## 2. Skill 格式与版本

继续兼容标准目录：

```text
skill/
├── SKILL.md
├── scripts/
├── assets/
└── references/
```

`SKILL.md` 可使用可选 `od:` Frontmatter 声明输入、输出、资源角色和 Capability，但未知该扩展的 Agent 仍可读取标准正文。声明不等于授权。

```yaml
od:
  kind: action
  inputs: [task_context, repository_snapshot]
  outputs: [artifact, verification_result]
  resource_roles: [primary_code, knowledge]
  capabilities_required:
    - repo_read
    - knowledge_read
    - artifact_write
```

Skill Package 表示稳定身份与来源；Skill Version 表示不可变发布内容、Hash、签名和许可证；Workspace Installation 表示当前启停、配置、信任与获批 Capability；Run Snapshot 记录一次实际执行使用的版本、解析结果和获批 Capability 子集。

## 3. 安装、授权与使用

1. Workspace 管理员创建、导入或安装 Skill，并在发布时生成不可变 Version。
2. Installation 固定 Version；升级需要显式选择新 Version 并重新检查 Capability，不能静默漂移。
3. 用户或系统为具体 Task/Project Studio Run 选择已启用的 Installation。
4. Task Service 和 Policy 校验成员权限、Task Context、Resource Binding 与可批准 Capability。
5. Project Studio 为 Run 生成 Snapshot，Worker 仅收到 Snapshot 和已批准上下文。
6. Skill 通过受控 Task commands 提交结果；Task Service 验证并记录 Timeline/Audit。

编辑系统内置或外部 Skill 时创建 Workspace 私有 Draft，不修改来源 Version。已被历史 Run 引用的 Version 不能因卸载 Installation 而删除。

## 4. Task Context 与命令

运行中的 Skill 获得只读 Task Context：Task、关联 Requirement/Bug、交付目标、验收标准、Project、专属 Conversation、获授权资源、已确认回答/审批和已有结果。File/Artifact 仅在 Project 全局、当前 Task 所有或逐版本显式共享给当前 Task 时可见。它只能发起：

```text
append_progress
ask_user
attach_artifact
report_verification
report_external_result
report_blocked
request_acceptance
suggest_field_change
```

每个命令由 Task Service 执行 Workspace/Task authorization、schema validation、idempotency、state preconditions、timeline output 和 audit output；File/Artifact 引用额外校验 Owner Task、Visibility、Version 与 Share Grant。`suggest_field_change` 只是建议；字段、状态、权限、审批和完成必须由有权的原生产品操作或 Task Service 决定。Skill 不能共享/提升内容、恢复等待 Task、接受/拒绝验收或使 Task 完成；它只能报告事实或请求相应动作。

## 5. Run Snapshot 与可追溯性

Run 启动前创建不可变 Snapshot，至少保存：

- Installation ID、Skill Version 与解析版本。
- `SKILL.md`、实际引用文件、scripts 与 assets 的 Hash。
- 声明 Capability 与获批 Capability 子集。
- 注入策略、目标 AI CLI、Task Context/Resource 版本引用和 Resolver Version。

Skill 升级只影响后续 Run。历史 Run 必须能够说明当时采用的 Skill、权限和输入版本；Snapshot 不能授予超出 Task Context 的权限。

## 6. 基础 Skill 责任

| Skill | 责任 |
|---|---|
| `triage` | 对产品事项和 Task 提出拆分、风险与资源建议 |
| `knowledge` | 检索、引用并提出 Knowledge Proposal |
| `prototype` | 生成可审阅原型或设计 Artifact |
| `specification` | 把已确认信息整理为 Specification Artifact |
| `planning` | 生成针对当前 Task 的实施计划 Artifact |
| `coding` | 开发、重构和 Bug 修复 |
| `testing` | 选择、执行并报告验证证据 |
| `delivery` | 准备 Commit、PR、部署或通知结果 |

这些 Skill 可以组合在一次或多次 Run 中，但不定义业务状态机、通用图或可配置重试。Project Studio 和 Task Service 根据用户操作、授权和已有事实启动所需 Run。

## 7. 测试与治理

- Skill tests use isolated fixtures and cannot advance production Tasks.
- Skill 自验证使用 Mock CLI、临时 Workspace、假资源和隔离 Task Context；不得连接生产 Task、凭据或外部效果。
- Capability 升级是安全变更，需要重新授权；未签名或来源不可信的 Skill 默认最小权限。
- Draft、发布、安装、升级、禁用、授权和每次 Snapshot 都写入 Audit Event。
- 已发布 Version 的内容 Hash 变化必须被拒绝；Workspace 不得读取无权访问的私有 Package。
