// Workspace Backlog Loop Agent — backlog + design plan DTOs. Pure TS.
export type BacklogStatus =
  | 'draft' | 'queued_for_analysis' | 'analyzing' | 'design_ready'
  | 'approved_for_execution' | 'executing' | 'delivered' | 'closed' | 'blocked' | 'failed';
export type BacklogTriggerMode = 'auto' | 'manual';
export interface BacklogRequirement {
  id: string; workspaceId: string; content: string; source: string | null;
  priority: string | null; triggerMode: BacklogTriggerMode; status: BacklogStatus;
  idempotencyKey: string | null; closedAt: number | null; closedReason: string | null;
  createdAt: number; updatedAt: number;
}
export interface DesignPlanJsonShape { scope: unknown; dependencies: unknown; risks: unknown; acceptance: unknown; }
export interface DesignPlan {
  id: string; requirementId: string; version: number;
  scopeJson: string; dependenciesJson: string; risksJson: string; acceptanceJson: string;
  sourceRunId: string | null; planStatus: 'draft'|'superseded'|'approved'|'rejected'|'changes_requested';
  createdAt: number;
}
// POST /api/workspaces/:ws/backlog
export interface CreateRequirementRequest { content: string; source?: string; priority?: string; triggerMode?: BacklogTriggerMode; idempotencyKey?: string; }
export interface CreateRequirementResponse { requirement: BacklogRequirement; }
// GET /api/workspaces/:ws/backlog
export interface ListRequirementsResponse { requirements: BacklogRequirement[]; }
// GET /api/workspaces/:ws/backlog/:req
export interface GetRequirementResponse { requirement: BacklogRequirement; }
// PATCH /api/workspaces/:ws/backlog/:req  (status transitions allowed here for manual queue/close; content/priority/trigerMode edits)
export interface UpdateRequirementRequest { content?: string; priority?: string; triggerMode?: BacklogTriggerMode; status?: BacklogStatus; }
// POST /api/workspaces/:ws/backlog/:req/analyze   (Task 4)
export interface AnalyzeRequirementResponse { requirement: BacklogRequirement; designPlan: DesignPlan; }
// GET /api/workspaces/:ws/backlog/:req/design-plans
export interface ListDesignPlansResponse { designPlans: DesignPlan[]; }
// GET /api/workspaces/:ws/design-plans/:planId
export interface GetDesignPlanResponse { designPlan: DesignPlan; }
// POST /api/workspaces/:ws/backlog/:req/retry → re-queue, client then POSTs /analyze
export interface RetryRequirementResponse { requirement: BacklogRequirement; }
