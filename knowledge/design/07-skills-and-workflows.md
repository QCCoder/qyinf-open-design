# Skill 与 Workflow 设计

- 状态：完整草案，等待统一审核
- 更新时间：2026-07-23
- 依赖：`03-domain-model.md`、`06-worker-and-ai-cli.md`

## 1. 职责边界

```text
Workflow：什么时候做、先后顺序、等待什么确认
Skill：具体怎么做、需要哪些能力
Resource Binding：允许对哪些代码和 Knowledge 做什么
Policy：这次是否批准这些能力
Worker：落实文件、网络、凭据和进程限制
```

Skill 可以声明能力，不能自行授予能力。Workflow 可以请求执行，不能绕过 Policy。

## 2. Skill 格式

继续兼容标准 Skill 目录：

```text
skill/
├── SKILL.md
├── scripts/
├── assets/
└── references/
```

`SKILL.md` 基础格式保持可移植。产品使用可选 `od:` Frontmatter 扩展：

```yaml
od:
  kind: action
  stages: [prototype]
  inputs: [task_context, repository_snapshot]
  outputs: [prototype_artifact]
  resource_roles: [primary_code, knowledge]
  capabilities_required:
    - repo_read
    - knowledge_read
    - artifact_write
  approval:
    before: []
    after: [prototype]
```

不认识 `od:` 的 Agent 仍能读取标准 Skill 正文。

## 3. 首期 Skill

| Skill | 责任 |
|---|---|
| `triage` | 判断类型、风险、Workflow 和资源建议 |
| `repo` | Git 检出、分支、Diff、Commit 和 PR 准备 |
| `knowledge` | 检索、引用、Proposal 和索引刷新 |
| `prototype` | 基于代码和 Knowledge 生成可确认原型 |
| `specification` | 把已确认原型和需求形成 Spec |
| `planning` | 基于最新代码和 Knowledge 生成即时 Plan |
| `coding` | 开发、重构和 Bugfix |
| `testing` | 测试选择、执行、结果解释和证据 |
| `delivery` | Commit、PR 和通知 |
| `auto-development` | 顶层 Workflow Skill 和阶段说明 |

Skill 应保持单一责任；`auto-development` 不复制各原子 Skill 的实现说明。

## 4. 安装与解析

Workspace 可以从内置源、Registry、Git 或上传目录安装 Skill。解析结果包含：

- 名称、版本、来源和内容 Hash。
- 主体、references、scripts 和 assets 的 Hash。
- 输入输出 Schema。
- Capability 和 Agent Compatibility。
- 签名、许可证和信任状态。

同名冲突按 Workspace 显式选择解决，不允许生产环境依赖隐式本地目录优先级。

## 5. Skill Snapshot

Run 启动前生成不可变 Snapshot：

- Installation ID 与解析版本。
- `SKILL.md` 和所有实际引用文件内容 Hash。
- 解析后的 Capability。
- 批准的 Capability 子集。
- 注入策略和目标 CLI。
- Script/Asset 版本。
- Resolver Version。

Skill 升级只影响后续 Run。历史 Run 必须能够解释当时使用了什么。

## 6. Workflow Package

Workflow 作为可版本化包管理：

```text
workflow/
├── SKILL.md
└── workflow.yaml
```

`SKILL.md` 描述目标和人类可读流程；`workflow.yaml` 保存机器可执行 Stage 图。Stage 字段包括：

- ID、Type 和显示名称。
- 前置 Stage 和条件。
- 输入、输出和 Checkpoint Contract。
- Skill Requirement。
- Capability 与 Resource Role。
- Retry、Timeout 和 Budget。
- Before/After Approval。
- Failure Policy。

控制面不执行 Workflow 包中的任意脚本；脚本只能作为 Skill 在 Worker 中受限执行。

## 7. Stage 类型

- `agent`：调用 AI CLI 与 Skill。
- `system`：执行确定性控制面操作。
- `interaction`：向用户收集结构化回答。
- `approval`：确认 Artifact、Plan、权限或风险。
- `fanout`：按代码 Resource 创建并行 Job。
- `join`：汇总并行结果。

首期不支持任意循环。修订通过创建新的 Run 或回到声明的 Revision Stage 实现，并限制最大次数。

## 8. 默认 Workflow

### 需求

```text
triage
→ clarification
→ prototype
→ prototype_approval
→ specification
→ planning
→ plan_approval
→ implementation
→ verification
→ delivery
→ knowledge_proposal
→ completed
```

### Bug

```text
triage
→ reproduction
→ failing_test
→ diagnosis
→ fix
→ verification
→ delivery
→ knowledge_proposal
→ completed
```

影响 UI 或目标行为不明确的 Bug 可以条件插入 prototype 与 approval。

## 9. 即时实施 Plan

进入 `planning` Stage 时：

1. Planning Skill 读取最新 Task 决策、代码 Commit、Knowledge 和仓库约束。
2. 生成版本化 Implementation Plan Artifact。
3. Plan 以可打开卡片进入主聊天。
4. Approval 绑定 Plan Artifact Version。
5. 批准后由 Knowledge Skill 创建 `progress/plans/<task-id>-<slug>.md` Proposal。
6. Workflow 固定已批准 Plan Artifact Version 并进入 implementation。
7. Knowledge Proposal 独立审核和合并；默认不阻塞编码，但 Workspace Policy 可以要求先合并。

需求、代码基线或关键约束变化会使 Plan 过期；Workflow 必须回到 planning，不得继续执行旧版本。

## 10. Workflow 版本与升级

- Task 在 Triage 后固定 Workflow Version。
- 运行中升级需要显式 Migration Decision。
- Migration 必须映射当前 Stage、已完成输出和新的 Gate。
- 无法安全映射时继续旧版本或创建新 Task。
- Workflow Definition 删除采用停用，不物理删除历史版本。

## 11. 测试与治理

- Skill 必须提供 Fixture 或 Mock CLI 自验证方式。
- Workflow 必须验证图无环、输入输出闭合和 Gate 完整。
- Capability 升级视为安全变更，需要重新授权。
- 未签名或来源不可信 Skill 默认最小权限。
- 安装、升级、禁用、授权和每次 Snapshot 都进入 Audit Event。
