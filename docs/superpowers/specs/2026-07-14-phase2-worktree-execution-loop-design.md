# Phase 2 Worktree Execution Loop 设计

日期：2026-07-14
状态：已确认的设计草案
范围：Workspace Backlog Loop Agent Phase 2

## 目标

Phase 2 的目标是把一个已经通过 Review Gate 的 `DesignPlan`，变成一次受控的代码执行尝试。

这一阶段会新增 Loop 专属执行运行时，用来：创建隔离 worktree、运行实施 agent、验证改动、给每个受影响仓库生成一个 commit、推送执行分支、记录交付证据，并在成功后清理本地 worktree。

Review Gate 仍然是硬边界：未批准的设计计划不能创建 `ExecutionTask`，不能创建 worktree，不能修改代码，不能 commit，也不能 push。

## 已确认决策

- Phase 2 按完整闭环设计，但分 slice 实施。
- 使用 Loop 专属 execution runner，不把 `/api/runs` 作为执行模型。
- execution worktree 存在 daemon data root 下面。
- repository binding 增加执行配置：`baseBranch` 和 `pushRemote`，默认分别是 `master` 和 `origin`。
- 执行分支从配置的 base branch 拉出，并推送到配置的 remote。
- 多仓库执行时，每个受影响 code repo 使用同一个执行分支名，各自有自己的 worktree、commit 和 push 结果。
- 验证命令来自已批准 Design Plan 的 acceptance/testing 字段，以及 agent 的建议命令；但所有命令必须经过 allowlist 和 cwd 限制。
- 每个 repo 只有在该 repo 的验证通过后，才允许 commit 和 push。
- 验证失败时，不 commit、不 push；保留 worktree，并记录 diff、命令输出和失败证据。
- 成功 push 后，清理本地 execution worktree。
- 不自动创建 PR/MR。系统只推送远端分支，PR/MR 后续由人手动处理。

## 总体架构

Phase 2 在现有 Loop backlog、review、repo、skill 模块旁边新增一个 **Loop Execution Runtime**。

它负责：

- execution 持久化
- worktree 编排
- execution agent 生命周期
- validation
- commit
- push
- cleanup
- events
- delivery summary

它可以复用已有 runtime detection、prompt 组装和进程启动工具，但不能把 `/api/runs` 暴露成执行状态模型。执行状态以 `ExecutionTask` 及其关联记录为准。

对象关系：

```text
DesignPlan(approved_for_execution)
  -> ExecutionTask
      -> ExecutionRepositoryRun[]
          -> Worktree
          -> ValidationRun[]
          -> CommitResult
          -> PushResult
      -> ExecutionEvent[]
      -> DeliverySummary
```

## 数据模型

### `execution_tasks`

表示一次对已批准设计计划的执行尝试。

关键字段：

- `id`
- `workspace_id`
- `requirement_id`
- `design_plan_id`
- `status`
- `branch_name`
- `agent_runtime`
- `summary`
- `failure_reason`
- `created_at`
- `started_at`
- `completed_at`

主要状态：

```text
queued
preparing_worktrees
running_agent
validating
committing
pushing
delivered
failed
blocked
canceled
```

含义：

- `queued`：已创建，等待开始。
- `preparing_worktrees`：正在准备 git worktree 和执行分支。
- `running_agent`：agent 正在实施代码改动。
- `validating`：正在运行验证命令。
- `committing`：正在创建 commit。
- `pushing`：正在推送远端分支。
- `delivered`：所有目标 repo 都已验证、commit、push 成功。
- `failed`：实施或验证失败。
- `blocked`：环境、权限、仓库配置、分支或目标 repo 不明确导致无法继续。
- `canceled`：用户取消。

### `execution_repository_runs`

表示一次 execution task 下，某个 repo 的执行状态。

关键字段：

- `id`
- `execution_task_id`
- `repository_id`
- `base_branch`
- `push_remote`
- `worktree_path`
- `branch_name`
- `base_revision`
- `head_revision`
- `status`
- `commit_sha`
- `pushed_ref`
- `failure_reason`
- `created_at`
- `completed_at`

多仓库执行时，一个 `ExecutionTask` 会有多条 `execution_repository_runs`。

### `execution_validation_runs`

记录每条验证命令及其结果。

关键字段：

- `id`
- `execution_task_id`
- `repository_run_id`
- `command`
- `argv_json`
- `cwd`
- `status`
- `exit_code`
- `stdout_excerpt`
- `stderr_excerpt`
- `started_at`
- `completed_at`

### `execution_events`

追加式事件表，用于 SSE、审计、调试和 Web 时间线。

事件示例：

- `execution_created`
- `worktree_preparing`
- `worktree_ready`
- `agent_started`
- `agent_completed`
- `validation_started`
- `validation_completed`
- `commit_created`
- `push_completed`
- `cleanup_completed`
- `execution_delivered`
- `execution_failed`
- `execution_blocked`
- `execution_canceled`

## 目标 repo 选择

execution 只能修改 code repo。knowledge repo 可以作为上下文，但不能作为代码修改目标。

目标 repo 解析顺序：

1. 优先使用 approved Design Plan 中明确指出的 repo。
2. 如果 Design Plan 的 implementation scope 能推断出 repo，则使用推断结果。
3. 如果 workspace 只有一个 code repo，则默认使用它。
4. 如果 workspace 有多个 code repo，但 Design Plan 没有明确目标 repo，则 execution task 进入 `blocked`，等待用户或后续 UI 明确选择 repo 后再 retry。

## Git 策略

### Repository Binding 执行配置

Repository Binding 新增两个执行相关配置：

- `baseBranch`，默认 `master`
- `pushRemote`，默认 `origin`

runner 不自动猜 `main`。如果配置的 base branch 拉不到，repo run 进入 `blocked`，并记录清楚原因。

### 执行分支命名

默认分支名：

```text
loop/<workspaceSlug>/<requirementId>-<shortTitle>
```

示例：

```text
loop/demo/br_123-add-login
```

如果分支名冲突，追加短 execution id：

```text
loop/demo/br_123-add-login-exe_ab12
```

同一个 execution task 下的多个 repo 尽量使用同一个分支名，方便后续人工创建 PR/MR。

### Worktree 路径

worktree 必须放在 daemon data root 下：

```text
OD_DATA_DIR/
  workspaces/<workspaceId>/
    executions/<executionTaskId>/
      worktrees/<repositoryId>/
```

runner 必须从 daemon 已解析的 runtime data root 推导路径，不能从 cwd 或包相对路径猜数据目录。

### Worktree 准备流程

每个目标 repo：

1. refresh/fetch 绑定仓库。
2. 解析 `<pushRemote>/<baseBranch>`。
3. 记录 `base_revision`。
4. 在 execution worktree path 创建 git worktree。
5. 在该 worktree 里创建或切换到 execution branch。

### Commit 和 push

每个 repo run 验证通过后，runner 给该 repo 创建一个 commit。

多仓库执行按 repo 分别跟踪：一个 repo 可以先 commit/push 成功，另一个 repo 后面失败或 blocked。只有所有目标 repo 都 push 成功，整体 execution task 才是 `delivered`；否则需要记录部分交付状态和失败 repo 的证据。

commit message 格式：

```text
<requirement title>

Loop execution: <executionTaskId>
Requirement: <requirementId>
Design plan: <designPlanId>
```

push 命令：

```text
git push <pushRemote> <branchName>
```

交付内容包括：远端分支、pushed ref、commit sha、diff summary、validation results 和 execution summary。

系统不自动创建 PR/MR。

### Cleanup

- 成功的 repo run：push 成功后清理本地 worktree。
- failed / blocked / canceled 的 repo run：保留 worktree、diff、validation 日志和失败原因。

## Execution Runner

Loop execution runner 负责执行状态机。

高层流程：

```text
create execution task
load workspace context
verify design plan approval
resolve target repositories
prepare worktrees and branches
compose execution prompt
spawn execution agent
collect changed files and diff
run validation commands
commit changes
push branches
cleanup successful worktrees
write delivery summary
```

## Agent 执行

### Prompt 输入

execution prompt 包含：

- Backlog requirement 内容。
- 已批准 Design Plan。
- Approval Record。
- 目标 repo 列表。
- worktree 路径和分支名。
- workspace 已安装 skill/plugin 上下文。
- 明确的执行约束。

给 agent 的硬约束：

- 只能修改提供的 worktree 路径。
- 不能修改 execution worktree 之外的 daemon data。
- 不能创建 PR/MR。
- 不能 commit。
- 不能 push。
- 结束时输出 summary、changed files 和 suggested validation commands。

### 信任边界

runner 不信任 agent 的口头结果。agent 输出只作为建议。

真实交付证据必须由 runner 自己计算：

- `git status`
- `git diff`
- `git diff --stat`
- validation command results
- commit sha
- push result

## Validation

### 命令来源

validation command 候选来源：

1. approved Design Plan 的 acceptance/testing 指令。
2. agent 建议的 validation commands。
3. 后续 slice 可加入 workspace 默认 validation commands。

所有实际执行的 validation command 都要落库，包含 argv、cwd、exit code、stdout/stderr 摘要、开始/结束时间和状态。

### 安全策略

validation 使用 allowlist + cwd 限制。

允许的命令族包括：

- `pnpm guard`
- `pnpm typecheck`
- `pnpm --filter <pkg> test`
- `pnpm --filter <pkg> typecheck`
- `pnpm --filter <pkg> build`
- `npm test`
- `npm run test`
- `node <repo-owned-script>`
- `git status`
- `git diff`
- `git diff --stat`

规则：

- `cwd` 必须在对应 repo worktree 内。
- 使用 `execFile` 或等价的非 shell 原语执行 argv。
- 拒绝 shell 字符串、管道、重定向、命令分隔符、命令替换和链式命令。
- 拒绝危险命令，例如 `rm`、`sudo`、包管理器 install 命令和网络安装模式。
- 强制 timeout 和输出截断。
- 被拦截的 validation command 也要作为证据记录，不能静默忽略。

### 失败处理

验证失败：

```text
status = failed
不 commit
不 push
保留 worktree
保存 diff、validation output、exit code、failure reason
```

环境、凭据、base branch、目标 repo 或权限问题：

```text
status = blocked
不 commit
不 push
保留 worktree
保存 blocking reason
```

## API

新增 execution API：

```text
POST /api/workspaces/:workspaceId/design-plans/:designPlanId/executions
GET  /api/workspaces/:workspaceId/executions
GET  /api/workspaces/:workspaceId/executions/:executionTaskId
GET  /api/workspaces/:workspaceId/executions/:executionTaskId/events
POST /api/workspaces/:workspaceId/executions/:executionTaskId/cancel
POST /api/workspaces/:workspaceId/executions/:executionTaskId/retry
POST /api/workspaces/:workspaceId/executions/:executionTaskId/cleanup
```

规则：

- `POST executions` 必须校验 design plan 已批准，且属于当前 workspace。
- `events` 通过 SSE 提供 execution events。
- `cancel` 尽力终止 active agent 和 validation 子进程，并记录结果。
- `retry` 创建新的 execution task，不覆盖旧 task。
- `cleanup` 只在 task 完成或明确安全时删除保留的 worktree。
- Phase 2 不提供自动 PR/MR API。

## CLI

CLI 与 API 对齐：

```text
od execution create --workspace <id> --design-plan <id> --json
od execution list --workspace <id> --json
od execution show --workspace <id> --execution <id> --json
od execution events --workspace <id> --execution <id>
od execution cancel --workspace <id> --execution <id> --json
od execution retry --workspace <id> --execution <id> --json
od execution cleanup --workspace <id> --execution <id> --json
```

CLI 必须调用 daemon HTTP API，并支持 `--json`，方便脚本和外部 agent 使用。

## Web UI

Web 放到 P2.3 实施，但 Phase 2 设计预留这些入口：

- backlog/review 页面在 design plan 为 `approved_for_execution` 时显示 `Start execution`。
- workspace 增加 `Executions` tab。
- execution detail 展示：repo run 状态、事件时间线、validation results、pushed branch、commit sha、失败时保留的 worktree path、cleanup action。

## Audit Log

execution 必须写审计记录：

- execution task 创建
- worktree 创建
- validation 完成
- commit 创建
- branch push
- cleanup
- failed / blocked / canceled 状态迁移

审计记录必须包含 workspace id、requirement id、design plan id、execution task id、必要时的 repository id、actor/system identity、event type 和简洁的 before/after metadata。

## Slice 计划

### P2.1 Execution Core

交付后端和 CLI 核心：

- DB schema 和 migration。
- contract types。
- approved Design Plan 创建 execution task。
- 目标 repo 解析。
- worktree branch 准备。
- Loop execution runner。
- validation allowlist。
- 每个 repo 验证通过后生成一个 commit。
- push 分支到配置 remote。
- 成功 worktree cleanup。
- failed / blocked 持久化。
- audit log。
- package-scoped tests。

### P2.2 Events and Control

新增：

- execution events SSE。
- cancel。
- retry。
- cleanup API 加固。
- stuck task recovery。
- 更完整的进程生命周期 bookkeeping。

### P2.3 Web Execution UI

新增：

- Start execution 入口。
- Executions tab。
- Execution detail view。
- Event timeline。
- validation 和 push 结果展示。
- retained worktree cleanup action。

### P2.4 Hardening

新增：

- 更完整的多仓库冲突处理。
- push conflict recovery。
- worktree garbage collection 或手动清理报告。
- validation policy 扩展。
- Design Plan 目标 repo 不明确时的 repo selection UI。

## 测试策略

P2.1 至少覆盖：

- 未批准 design plan 不能创建 execution。
- 已批准 design plan 可以创建 execution task。
- 多 code repo 且 plan 未指定目标 repo 时进入 blocked。
- worktree 创建在 daemon data root 下。
- 使用配置的 `baseBranch` 和 `pushRemote`，默认值为 `master` / `origin`。
- 拒绝不安全 validation commands。
- validation 失败时不 commit、不 push，并记录证据。
- validation 通过后才 commit 和 push。
- 成功 worktree 被清理，失败 worktree 被保留。
- 写入 audit records。

后续 slices 增加 SSE、cancel、retry、cleanup 和 Web tests。

## 不在本阶段范围内

- User/team membership 和 RBAC；Phase 2 继续沿用 Phase 1 的本地 actor 值。
- 自动 PR/MR 创建。
- Git credential vault。
- 任意 shell command 执行。
- 应用 Loop Proposal；这是 Phase 3。
- 替换现有 chat/run 模型。
