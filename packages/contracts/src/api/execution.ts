// Workspace Backlog Loop Agent — Execution DTOs. Pure TypeScript.

export type ExecutionTaskStatus =
  | 'queued'
  | 'preparing_worktrees'
  | 'running_agent'
  | 'validating'
  | 'committing'
  | 'pushing'
  | 'delivered'
  | 'failed'
  | 'blocked'
  | 'canceled';

export type ExecutionRepositoryRunStatus =
  | 'pending'
  | 'preparing'
  | 'running'
  | 'validating'
  | 'committing'
  | 'pushing'
  | 'delivered'
  | 'failed'
  | 'blocked';

// pending = parsed but not yet decided; allowed = passed the allowlist and will run;
// rejected = blocked by the allowlist (still recorded as evidence);
// running/passed/failed describe the actual subprocess outcome.
export type ExecutionValidationStatus =
  | 'pending'
  | 'allowed'
  | 'rejected'
  | 'running'
  | 'passed'
  | 'failed';

export type ExecutionEventType =
  | 'execution_created'
  | 'worktree_preparing'
  | 'worktree_ready'
  | 'agent_started'
  | 'agent_completed'
  | 'validation_started'
  | 'validation_completed'
  | 'commit_created'
  | 'push_completed'
  | 'cleanup_completed'
  | 'execution_delivered'
  | 'execution_failed'
  | 'execution_blocked'
  | 'execution_canceled';

export interface ExecutionTask {
  id: string;
  workspaceId: string;
  requirementId: string;
  designPlanId: string;
  status: ExecutionTaskStatus;
  branchName: string | null;
  agentRuntime: string | null;
  summary: string | null;
  failureReason: string | null;
  createdAt: number;
  startedAt: number | null;
  completedAt: number | null;
}

export interface ExecutionRepositoryRun {
  id: string;
  executionTaskId: string;
  repositoryId: string;
  baseBranch: string;
  pushRemote: string;
  worktreePath: string | null;
  branchName: string | null;
  baseRevision: string | null;
  headRevision: string | null;
  status: ExecutionRepositoryRunStatus;
  commitSha: string | null;
  pushedRef: string | null;
  failureReason: string | null;
  createdAt: number;
  completedAt: number | null;
}

export interface ExecutionValidationRun {
  id: string;
  executionTaskId: string;
  repositoryRunId: string;
  command: string;
  argvJson: string;       // JSON-encoded string[]
  cwd: string;
  status: ExecutionValidationStatus;
  exitCode: number | null;
  stdoutExcerpt: string | null;
  stderrExcerpt: string | null;
  startedAt: number | null;
  completedAt: number | null;
}

export interface ExecutionEvent {
  id: string;
  executionTaskId: string;
  repositoryRunId: string | null;
  eventType: ExecutionEventType;
  payloadJson: string;    // JSON-encoded object
  createdAt: number;
}

// POST /api/workspaces/:ws/design-plans/:planId/executions
export interface CreateExecutionRequest {
  agentRuntime?: string;
  model?: string;
  // Extra validation commands to supplement plan-derived + agent-suggested ones.
  validationCommands?: string[];
}
export interface CreateExecutionResponse {
  executionTask: ExecutionTask;
  repositoryRuns: ExecutionRepositoryRun[];
}

// GET /api/workspaces/:ws/executions
export interface ListExecutionsResponse {
  executions: ExecutionTask[];
}

// GET /api/workspaces/:ws/executions/:executionTaskId
export interface GetExecutionResponse {
  executionTask: ExecutionTask;
  repositoryRuns: ExecutionRepositoryRun[];
  validationRuns: ExecutionValidationRun[];
  events: ExecutionEvent[];
}
