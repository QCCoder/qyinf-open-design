// apps/daemon/src/loop/execution-routes.ts
import type Database from 'better-sqlite3';
import type { Express } from 'express';
import { randomUUID } from 'node:crypto';
import { requireWorkspace } from './runtime.js';
import { appendAuditEvent } from './audit.js';
import {
  getDesignPlan, getRequirement, insertExecutionTask,
  getExecutionTask, listExecutionTasks, listRepositoryRuns, listValidationRuns, listExecutionEvents,
} from './persistence.js';
import { runExecution as defaultRunExecution, type RunExecutionInput } from './execution-runner.js';
import { extractPlanValidationCandidates } from './validation-policy.js';
import type {
  CreateExecutionResponse, GetExecutionResponse, ListExecutionsResponse,
} from '@open-design/contracts';

type SqliteDb = Database.Database;

export interface ExecutionRouteDeps {
  db: SqliteDb;
  dataDir: string;
  /** Test seam; production wiring omits this and uses the real runner. */
  runExecution?: (input: RunExecutionInput) => Promise<unknown>;
}

export function registerExecutionRoutes(app: Express, deps: ExecutionRouteDeps): void {
  // POST /api/workspaces/:ws/design-plans/:planId/executions  (create + run synchronously in P2.1)
  app.post('/api/workspaces/:workspaceId/design-plans/:planId/executions', async (req, res) => {
    const ws = requireWorkspace(deps.db, req.params.workspaceId, res);
    if (!ws) return;
    const plan = getDesignPlan(deps.db, req.params.planId);
    if (!plan) { res.status(404).json({ error: 'design plan not found' }); return; }
    const requirement = getRequirement(deps.db, plan.requirementId);
    if (!requirement || requirement.workspaceId !== ws.id) { res.status(404).json({ error: 'design plan not found' }); return; }

    // Review Gate hard boundary: only an approved plan on an approved requirement may execute.
    if (plan.planStatus !== 'approved' || requirement.status !== 'approved_for_execution') {
      res.status(409).json({ error: 'design plan is not approved for execution' });
      return;
    }

    const id = randomUUID();
    const body = req.body ?? {};
    const agentRuntime = typeof body.agentRuntime === 'string' ? body.agentRuntime : null;
    insertExecutionTask(deps.db, {
      id, workspaceId: ws.id, requirementId: requirement.id, designPlanId: plan.id, agentRuntime,
    });
    appendAuditEvent(deps.db, { workspaceId: ws.id, actor: 'local', objectType: 'execution_task', objectId: id, eventType: 'execution_created', afterState: { designPlanId: plan.id } });

    const planCandidates = extractPlanValidationCandidates(plan.acceptanceJson);
    const extraCommands = Array.isArray(body.validationCommands)
      ? (body.validationCommands as unknown[]).filter((x): x is string => typeof x === 'string')
      : [];

    const run = deps.runExecution ?? defaultRunExecution;
    try {
      const input: RunExecutionInput = {
        db: deps.db, dataDir: deps.dataDir, workspaceId: ws.id, executionTaskId: id,
        requirementId: requirement.id, designPlanId: plan.id,
        agentId: agentRuntime ?? undefined,
        model: typeof body.model === 'string' ? body.model : undefined,
        planValidationCandidates: [...planCandidates, ...extraCommands],
      };
      await run(input);
    } catch (err) {
      // The runner records failed/blocked itself; a thrown error here is an
      // unexpected crash — surface it without clobbering the recorded state.
      res.status(500).json({ error: (err as Error).message });
      return;
    }

    const executionTask = getExecutionTask(deps.db, id)!;
    const responseBody: CreateExecutionResponse = {
      executionTask,
      repositoryRuns: listRepositoryRuns(deps.db, id),
    };
    res.status(200).json(responseBody);
  });

  // GET /api/workspaces/:ws/executions
  app.get('/api/workspaces/:workspaceId/executions', (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    const body: ListExecutionsResponse = { executions: listExecutionTasks(deps.db, req.params.workspaceId) };
    res.json(body);
  });

  // GET /api/workspaces/:ws/executions/:id
  app.get('/api/workspaces/:workspaceId/executions/:executionTaskId', (req, res) => {
    if (!requireWorkspace(deps.db, req.params.workspaceId, res)) return;
    const task = getExecutionTask(deps.db, req.params.executionTaskId);
    if (!task || task.workspaceId !== req.params.workspaceId) { res.status(404).json({ error: 'execution not found' }); return; }
    const body: GetExecutionResponse = {
      executionTask: task,
      repositoryRuns: listRepositoryRuns(deps.db, task.id),
      validationRuns: listValidationRuns(deps.db, task.id),
      events: listExecutionEvents(deps.db, task.id),
    };
    res.json(body);
  });
}
