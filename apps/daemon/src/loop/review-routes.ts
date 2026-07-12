import type Database from 'better-sqlite3';
import type { Express } from 'express';
import { randomUUID } from 'node:crypto';
import { appendAuditEvent } from './audit.js';
import { requireWorkspace } from './runtime.js';
import {
  getDesignPlan,
  getRequirement,
  insertApprovalRecord,
  listApprovalRecords,
  setDesignPlanStatus,
  transitionRequirement,
  type ApprovalRecordRow,
} from './persistence.js';
import type {
  ListApprovalsResponse,
  ReviewDecision,
  ReviewDesignPlanResponse,
} from '@open-design/contracts';

type SqliteDb = Database.Database;

export interface ReviewRouteDeps {
  db: SqliteDb;
}

const REVIEW_DECISIONS: readonly ReviewDecision[] = ['approve', 'changes_requested', 'reject'];

function isReviewDecision(v: unknown): v is ReviewDecision {
  return typeof v === 'string' && (REVIEW_DECISIONS as readonly string[]).includes(v);
}

/** approve→approved, changes_requested→changes_requested, reject→rejected */
function mapDecisionToPlanStatus(d: ReviewDecision): 'approved' | 'changes_requested' | 'rejected' {
  if (d === 'approve') return 'approved';
  if (d === 'changes_requested') return 'changes_requested';
  return 'rejected';
}

/** approve→approved_for_execution, changes_requested→queued_for_analysis, reject→closed */
function mapDecisionToRequirementStatus(
  d: ReviewDecision,
): 'approved_for_execution' | 'queued_for_analysis' | 'closed' {
  if (d === 'approve') return 'approved_for_execution';
  if (d === 'changes_requested') return 'queued_for_analysis';
  return 'closed';
}

/**
 * Review Gate routes.
 *
 * POST /api/workspaces/:ws/design-plans/:planId/review {decision, opinion?} —
 * atomically records an immutable approval decision, flips the design plan
 * status, transitions the requirement out of design_ready, and audits the
 * outcome. The three mutations run inside one sqlite transaction so a partial
 * failure can never leave a half-reviewed plan. Review is only permitted when
 * the requirement is design_ready AND the plan is still draft; approve is the
 * ONLY path that reaches approved_for_execution.
 *
 * GET /api/workspaces/:ws/design-plans/:planId/approvals — lists the immutable
 * approval history for the plan (workspace-scoped ownership check).
 */
export function registerReviewRoutes(app: Express, deps: ReviewRouteDeps): void {
  app.post(
    '/api/workspaces/:workspaceId/design-plans/:planId/review',
    (req, res) => {
      const ws = requireWorkspace(deps.db, req.params.workspaceId, res);
      if (!ws) return;

      const plan = getDesignPlan(deps.db, req.params.planId);
      if (!plan) {
        res.status(404).json({ error: 'design plan not found' });
        return;
      }
      const requirement = getRequirement(deps.db, plan.requirementId);
      // cross-workspace plan: report 404 so the route never leaks that a plan
      // exists in another workspace.
      if (!requirement || requirement.workspaceId !== ws.id) {
        res.status(404).json({ error: 'design plan not found' });
        return;
      }

      const body = req.body ?? {};
      if (!isReviewDecision(body.decision)) {
        res.status(400).json({ error: 'decision must be approve | changes_requested | reject' });
        return;
      }
      const decision: ReviewDecision = body.decision;
      const opinion = typeof body.opinion === 'string' ? body.opinion : null;

      if (requirement.status !== 'design_ready') {
        res.status(409).json({ error: 'requirement not design_ready' });
        return;
      }
      if (plan.planStatus !== 'draft') {
        res.status(409).json({ error: 'plan already reviewed or superseded' });
        return;
      }

      const planStatus = mapDecisionToPlanStatus(decision);
      const reqStatus = mapDecisionToRequirementStatus(decision);

      let approval: ApprovalRecordRow;
      try {
        approval = deps.db.transaction(() => {
          const rec = insertApprovalRecord(deps.db, {
            id: randomUUID(),
            designPlanId: plan.id,
            decision,
            decider: 'local',
            opinion,
            reviewedVersion: plan.version,
          });
          setDesignPlanStatus(deps.db, plan.id, planStatus);
          // from:'design_ready' guards against a concurrent transition racing
          // us between the read above and the write inside the tx.
          transitionRequirement(deps.db, requirement.id, reqStatus, { from: 'design_ready' });
          // Audit inside the tx so review_decided commits atomically with the
          // approval record, plan flip, and requirement transition. A partial
          // failure rolls the audit back too — no orphaned decision marker.
          appendAuditEvent(deps.db, {
            workspaceId: ws.id,
            actor: 'local',
            objectType: 'design_plan',
            objectId: plan.id,
            eventType: 'review_decided',
            afterState: { decision, requirementStatus: reqStatus },
          });
          return rec;
        })();
      } catch (err) {
        res.status(500).json({ error: (err as Error).message });
        return;
      }

      const refreshedReq = getRequirement(deps.db, requirement.id);
      const refreshedPlan = getDesignPlan(deps.db, plan.id);
      if (!refreshedReq || !refreshedPlan) {
        res.status(500).json({ error: 'reviewed requirement or plan disappeared' });
        return;
      }
      const responseBody: ReviewDesignPlanResponse = {
        requirement: refreshedReq,
        designPlan: refreshedPlan,
        approval,
      };
      res.status(200).json(responseBody);
    },
  );

  app.get(
    '/api/workspaces/:workspaceId/design-plans/:planId/approvals',
    (req, res) => {
      const ws = requireWorkspace(deps.db, req.params.workspaceId, res);
      if (!ws) return;
      const plan = getDesignPlan(deps.db, req.params.planId);
      if (!plan) {
        res.status(404).json({ error: 'design plan not found' });
        return;
      }
      const requirement = getRequirement(deps.db, plan.requirementId);
      if (!requirement || requirement.workspaceId !== ws.id) {
        res.status(404).json({ error: 'design plan not found' });
        return;
      }
      const rows = listApprovalRecords(deps.db, plan.id);
      const body: ListApprovalsResponse = { approvals: rows };
      res.json(body);
    },
  );
}
