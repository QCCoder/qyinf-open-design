// Workspace Loop Agent — Review Gate DTOs. Pure TypeScript.
import type { BacklogRequirement, DesignPlan } from './backlog.js';

export type ReviewDecision = 'approve' | 'changes_requested' | 'reject';

export interface ApprovalRecord {
  id: string;
  designPlanId: string;
  decision: ReviewDecision;
  decider: string;
  deciderUserId: string | null;
  opinion: string | null;
  reviewedVersion: number;
  createdAt: number;
}

// POST /api/workspaces/:ws/design-plans/:planId/review
export interface ReviewDesignPlanRequest {
  decision: ReviewDecision;
  opinion?: string;
}
export interface ReviewDesignPlanResponse {
  requirement: BacklogRequirement;
  designPlan: DesignPlan;
  approval: ApprovalRecord;
}

// GET /api/workspaces/:ws/design-plans/:planId/approvals
export interface ListApprovalsResponse {
  approvals: ApprovalRecord[];
}
