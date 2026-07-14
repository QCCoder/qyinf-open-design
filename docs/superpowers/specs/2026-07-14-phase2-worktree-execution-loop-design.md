# Phase 2 Worktree Execution Loop Design

Date: 2026-07-14
Status: approved design draft
Scope: Workspace Backlog Loop Agent Phase 2

## Purpose

Phase 2 turns an approved `DesignPlan` into a controlled code execution attempt. It adds a Loop-specific execution runtime that creates isolated worktrees, runs an implementation agent, validates changes, commits one change per affected repository, pushes execution branches, records delivery evidence, and cleans up successful worktrees.

The phase keeps the Review Gate as the hard boundary: no `ExecutionTask`, worktree, code modification, commit, or push may be created for an unapproved design plan.

## Decisions

- Implement the full Phase 2 shape, but deliver it in slices.
- Use a Loop-specific execution runner instead of exposing execution through `/api/runs`.
- Store execution worktrees under the daemon data root.
- Use repository binding settings for `baseBranch` and `pushRemote`; defaults are `master` and `origin`.
- Create execution branches from the configured base branch and push them to the configured remote.
- For multi-repository execution, each affected code repository gets the same execution branch name, its own worktree, one commit, and one push result.
- Run validation commands derived from the approved design plan and agent suggestions, subject to an allowlist and worktree-only cwd constraints.
- Commit and push each repository only after that repository run validation passes.
- On validation failure, do not commit or push; keep the worktree and record diff, command output, and failure evidence.
- On success, clean up the local execution worktree after the branch is pushed.
- Do not create PRs or MRs automatically. Humans handle PR/MR creation from the pushed branch.

## Architecture

Phase 2 adds a `Loop Execution Runtime` beside the existing Loop backlog, review, repository, and skill modules. It owns execution persistence, worktree orchestration, execution-agent lifecycle, validation, commit, push, cleanup, events, and delivery summaries.

The runtime may reuse existing low-level runtime discovery, prompt composition, and process-spawn helpers where appropriate, but it must not use `/api/runs` as its public state model. Execution state is persisted as `ExecutionTask` and related execution records.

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

## Data model

### `execution_tasks`

Tracks one attempt to execute an approved design plan.

Key fields:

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

Primary statuses:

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

### `execution_repository_runs`

Tracks per-repository execution state.

Key fields:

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

### `execution_validation_runs`

Tracks each validation command and result.

Key fields:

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

Stores append-only execution timeline events for SSE, audit, debugging, and UI timelines.

Examples:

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

## Repository selection

Execution targets code repositories only. Knowledge repositories can be used as context but cannot receive code changes.

Target resolution order:

1. Repositories explicitly identified by the approved design plan.
2. Repositories inferred from implementation scope and workspace bindings.
3. If there is exactly one workspace code repository, use it.
4. If multiple code repositories exist and the design plan does not identify targets, mark the execution task `blocked` and ask for an explicit repository selection in a later retry.

## Git strategy

### Binding configuration

Repository bindings gain execution-related configuration:

- `baseBranch`, default `master`
- `pushRemote`, default `origin`

The runner does not silently guess `main` when `master` is missing. If the configured base branch cannot be fetched, the repository run becomes `blocked` with a clear failure reason.

### Branch naming

Default branch format:

```text
loop/<workspaceSlug>/<requirementId>-<shortTitle>
```

Example:

```text
loop/demo/br_123-add-login
```

If the branch already exists or conflicts, append a short execution id:

```text
loop/demo/br_123-add-login-exe_ab12
```

All repositories in the same execution task use the same branch name when possible.

### Worktree location

Worktrees live under the daemon data root:

```text
OD_DATA_DIR/
  workspaces/<workspaceId>/
    executions/<executionTaskId>/
      worktrees/<repositoryId>/
```

The runner must derive this path from the daemon-resolved runtime data root, not from cwd or package-relative defaults.

### Worktree preparation

For each target repository:

1. Refresh or fetch the bound repository.
2. Resolve `<pushRemote>/<baseBranch>`.
3. Record `base_revision`.
4. Create a git worktree at the execution worktree path.
5. Create or check out the execution branch in that worktree.

### Commit and push

After validation passes for a repository run, the runner creates exactly one commit for that repository run. Multi-repository execution is tracked per repository: one repository may commit and push while another later fails or blocks. The overall execution task is `delivered` only when every target repository run has pushed successfully; otherwise it records the partial delivery state and the failing repository evidence.

Commit message format:

```text
<requirement title>

Loop execution: <executionTaskId>
Requirement: <requirementId>
Design plan: <designPlanId>
```

Then push:

```text
git push <pushRemote> <branchName>
```

Delivery includes remote branch, pushed ref, commit sha, diff summary, validation results, and execution summary. The system does not create PRs or MRs.

### Cleanup

- Successful repository runs: clean up local worktrees after push succeeds.
- Failed, blocked, or canceled repository runs: preserve worktrees, diff, validation logs, and failure reasons.

## Execution runner

The Loop execution runner owns the state machine.

High-level flow:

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

## Agent execution

### Prompt inputs

The execution prompt includes:

- Backlog requirement content.
- Approved design plan.
- Approval record.
- Target repository list.
- Worktree paths and branch names.
- Installed workspace skill/plugin context.
- Explicit execution constraints.

Constraints given to the agent:

- Modify only the provided worktree paths.
- Do not modify daemon data outside the execution worktree paths.
- Do not create PRs or MRs.
- Do not commit or push.
- Report summary, changed files, and suggested validation commands at the end.

### Trust boundary

The runner treats agent output as advisory. Actual delivery evidence comes from runner-owned commands:

- `git status`
- `git diff`
- `git diff --stat`
- validation command results
- commit sha
- push result

## Validation

### Command sources

Validation command candidates come from:

1. Approved design plan acceptance/testing instructions.
2. Agent-suggested validation commands.
3. Workspace default validation commands in a later slice.

All executed validation commands are persisted with argv, cwd, exit code, stdout/stderr excerpts, timings, and status.

### Safety policy

Validation uses an allowlist and cwd enforcement.

Allowed command families include:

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

Rules:

- `cwd` must be inside the relevant repository worktree.
- Execute commands as argv with `execFile` or an equivalent non-shell primitive.
- Reject shell strings, pipes, redirection, command separators, command substitution, and chained commands.
- Reject dangerous commands such as `rm`, `sudo`, package-manager install commands, and network-install patterns.
- Enforce timeout and output truncation.
- Persist blocked validation commands as evidence rather than ignoring them.

### Failure handling

If validation fails:

```text
status = failed
no commit
no push
preserve worktree
persist diff, validation output, exit code, and failure reason
```

If the issue is environment, credentials, missing base branch, missing repository target, or permission-related:

```text
status = blocked
no commit
no push
preserve worktree
persist blocking reason
```

## API

Execution API:

```text
POST /api/workspaces/:workspaceId/design-plans/:designPlanId/executions
GET  /api/workspaces/:workspaceId/executions
GET  /api/workspaces/:workspaceId/executions/:executionTaskId
GET  /api/workspaces/:workspaceId/executions/:executionTaskId/events
POST /api/workspaces/:workspaceId/executions/:executionTaskId/cancel
POST /api/workspaces/:workspaceId/executions/:executionTaskId/retry
POST /api/workspaces/:workspaceId/executions/:executionTaskId/cleanup
```

Rules:

- `POST executions` verifies the design plan is approved and belongs to the workspace.
- `events` serves execution events through SSE.
- `cancel` attempts to terminate active agent and validation child processes and records the result.
- `retry` creates a new execution task; it does not mutate the previous task into a new attempt.
- `cleanup` removes preserved worktrees only when the task is complete or explicitly safe to clean.
- No automatic PR/MR API is included in Phase 2.

## CLI

CLI mirrors the API:

```text
od execution create --workspace <id> --design-plan <id> --json
od execution list --workspace <id> --json
od execution show --workspace <id> --execution <id> --json
od execution events --workspace <id> --execution <id>
od execution cancel --workspace <id> --execution <id> --json
od execution retry --workspace <id> --execution <id> --json
od execution cleanup --workspace <id> --execution <id> --json
```

The CLI must call the daemon HTTP API and support `--json` for machine-readable workflows.

## Web UI

Web implementation is deferred until P2.3, but the design reserves these surfaces:

- Backlog/review views show `Start execution` when a design plan is `approved_for_execution`.
- Workspace gains an `Executions` tab.
- Execution detail shows repository run statuses, event timeline, validation results, pushed branch, commit sha, preserved worktree path for failures, and cleanup actions.

## Audit log

Execution must write audit records for:

- execution task creation
- worktree creation
- validation completion
- commit creation
- branch push
- cleanup
- failure, blocked, or cancel transitions

Audit records must include workspace id, requirement id, design plan id, execution task id, repository id when applicable, actor/system identity, event type, and compact before/after metadata.

## Slice plan

### P2.1 Execution Core

Deliver backend and CLI core:

- DB schema and migrations.
- Contract types.
- Approved design plan to execution task creation.
- Target repo resolution.
- Worktree branch preparation.
- Loop execution runner.
- Validation allowlist.
- One commit per repo after validation passes.
- Push branch to configured remote.
- Successful worktree cleanup.
- Failure and blocked persistence.
- Audit log.
- Package-scoped tests.

### P2.2 Events and Control

Add:

- Execution events SSE.
- Cancel.
- Retry.
- Cleanup API hardening.
- Stuck task recovery.
- Better process lifecycle bookkeeping.

### P2.3 Web Execution UI

Add:

- Start execution entry.
- Executions tab.
- Execution detail view.
- Event timeline.
- Validation and push result presentation.
- Cleanup action for retained worktrees.

### P2.4 Hardening

Add:

- Richer multi-repository conflict handling.
- Push conflict recovery.
- Worktree garbage collection or manual cleanup reports.
- Validation policy expansion.
- Explicit repo selection UI when design plans are ambiguous.

## Testing strategy

P2.1 should include focused daemon tests for:

- Rejecting execution creation for unapproved design plans.
- Creating execution tasks for approved design plans.
- Blocking ambiguous multi-repo executions when the plan does not identify a repo.
- Creating worktrees under the daemon data root.
- Using configured `baseBranch` and `pushRemote` with defaults.
- Rejecting unsafe validation commands.
- Recording failed validation without commit or push.
- Committing and pushing each repository only after that repository run validation passes.
- Recording partial multi-repository delivery when some repositories push and others fail or block.
- Cleaning successful worktrees and preserving failed worktrees.
- Writing audit records.

Later slices add SSE, cancel, retry, cleanup, and web tests.

## Out of scope

- User/team membership and RBAC beyond the existing local actor value used by Phase 1.
- Automatic PR/MR creation.
- Git credential vaulting.
- Arbitrary shell command execution.
- Applying Loop Proposals; that remains Phase 3.
- Replacing the existing chat/run model.
