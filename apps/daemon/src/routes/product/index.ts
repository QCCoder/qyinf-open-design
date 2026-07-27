// Product routes — workspace, membership, label, product-item, and
// product-task endpoints.
//
// Registers `POST/GET /api/workspaces`, `GET /api/workspaces/:id`,
// `POST/GET /api/workspaces/:id/memberships`, `POST/GET /api/labels`,
// `PATCH /api/labels/:id`, the product-item lifecycle/owner/labels family
// under `/api/product-items`, and the product-task CRUD +
// task↔product-item link/unlink family under `/api/product-tasks` against an
// Express application.
//
// Errors flow through two helpers:
//   - `sendApiError(res, status, code, message)` for direct validation
//     (missing/blank body fields).
//   - `sendDomainError(res, err)` for thrown errors. It maps
//     `ProductContextError` (from `resolveProductContext`) and any other
//     thrown error carrying a `code` property to the proper HTTP status via
//     `ctxCodeStatus`. Better-sqlite3 UNIQUE violations are detected by
//     message and surfaced as `CONFLICT` (409).

import { randomUUID } from 'node:crypto';
import type { Application, Request, Response } from 'express';
import type { Database as SqliteDb } from 'better-sqlite3';
import type {
  DeliveryTargetKind,
  ProductItem,
  ProductItemKind,
  ProductItemLifecycleState,
  ProductTaskPriority,
  ProductTaskStatus,
} from '@open-design/product';
import {
  assertActivate,
  assertCanLink,
  assertClose,
  assertRestore,
  assignProductTaskReadableNumber,
  assignReadableNumber,
} from '@open-design/product';

import { sendApiError } from '../../http/api-errors.js';
import {
  ProductContextError,
  resolveProductContext,
} from '../../http/product-context.js';
import {
  getMembership,
  getWorkspace,
  getProductItemDetail,
  getProductItemSummary,
  getProductTask,
  insertBug,
  insertLabel,
  insertMembership,
  insertProductTask,
  insertRequirement,
  insertUser,
  insertWorkspace,
  linkBugRequirement,
  linkTaskProductItem,
  listLabels,
  listMemberships,
  listProductItemTasks,
  listProductItems,
  listProductTasks,
  listTaskProductItemLinks,
  listTaskProductItems,
  listWorkspaces,
  nextReadableNumber,
  setProductItemLabels,
  setProductItemOwner,
  unlinkTaskProductItem,
  updateBugDetail,
  updateLabel,
  updateProductItemLifecycle,
  updateProductTask,
  updateRequirementDetail,
} from '../../db-product.js';

export interface ProductRoutesDeps {
  db: SqliteDb;
}

/**
 * Map a domain error code (from `ProductContextError` or thrown errors that
 * carry a `code` property) to an HTTP status. The NOT_FOUND family maps to
 * 404; the lifecycle / ownership / association / cross-workspace conflicts
 * map to 409; everything else falls back to 400.
 */
function ctxCodeStatus(code: string): number {
  if (
    code === 'MEMBERSHIP_NOT_FOUND'
    || code === 'WORKSPACE_NOT_FOUND'
    || code === 'PRODUCT_ITEM_NOT_FOUND'
    || code === 'PRODUCT_TASK_NOT_FOUND'
    || code === 'LABEL_NOT_FOUND'
  ) {
    return 404;
  }
  if (
    code === 'CROSS_WORKSPACE_DENIED'
    || code === 'PRODUCT_ITEM_ASSOCIATION_CONFLICT'
    || code === 'PRODUCT_ITEM_LIFECYCLE_INVALID'
    || code === 'PRODUCT_ITEM_OWNER_REQUIRED'
  ) {
    return 409;
  }
  return 400;
}

/**
 * Translate a thrown error into a structured API error response. Order:
 *   1. `ProductContextError` — use its `code` directly.
 *   2. Any thrown error with a `code` property — assume the thrower picked a
 *      valid `ApiErrorCode` and surface it verbatim with `ctxCodeStatus`.
 *   3. Fallback — 500 INTERNAL_ERROR with the original message.
 */
function sendDomainError(res: Response, err: unknown): void {
  if (err instanceof ProductContextError) {
    sendApiError(res, ctxCodeStatus(err.code), err.code, err.message);
    return;
  }
  const anyErr = err as { code?: string; message?: string };
  if (anyErr.code) {
    sendApiError(
      res,
      ctxCodeStatus(anyErr.code),
      anyErr.code as never,
      anyErr.message ?? anyErr.code,
    );
    return;
  }
  sendApiError(res, 500, 'INTERNAL_ERROR', anyErr.message ?? 'internal error');
}

export function registerProductRoutes(app: Application, deps: ProductRoutesDeps): void {
  const { db } = deps;

  app.post('/api/workspaces', (req: Request, res: Response) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      const slug = String(req.body?.slug ?? '').trim();
      if (!name || !slug) {
        sendApiError(res, 400, 'BAD_REQUEST', 'name and slug are required');
        return;
      }
      const ws = insertWorkspace(db, { id: `ws_${randomUUID()}`, name, slug });
      res.status(201).json({ workspace: ws });
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.get('/api/workspaces', (_req: Request, res: Response) => {
    res.json({ workspaces: listWorkspaces(db) });
  });

  app.get('/api/workspaces/:id', (req: Request, res: Response) => {
    const ws = getWorkspace(db, String(req.params.id));
    if (!ws) {
      sendApiError(res, 404, 'WORKSPACE_NOT_FOUND', 'workspace not found');
      return;
    }
    res.json({ workspace: ws });
  });

  app.post('/api/workspaces/:id/memberships', (req: Request, res: Response) => {
    try {
      const ws = getWorkspace(db, String(req.params.id));
      if (!ws) {
        sendApiError(res, 404, 'WORKSPACE_NOT_FOUND', 'workspace not found');
        return;
      }
      const userId = String(req.body?.userId ?? '');
      if (!userId) {
        sendApiError(res, 400, 'BAD_REQUEST', 'userId is required');
        return;
      }
      insertUser(db, {
        id: userId,
        identityLabel: String(req.body?.identityLabel ?? userId),
      });
      const membership = insertMembership(db, {
        id: `mem_${randomUUID()}`,
        workspaceId: ws.id,
        userId,
        role: req.body?.role ?? 'developer',
      });
      res.status(201).json({ membership });
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.get('/api/workspaces/:id/memberships', (req: Request, res: Response) => {
    res.json({ memberships: listMemberships(db, String(req.params.id)) });
  });

  app.post('/api/labels', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      const name = String(req.body?.name ?? '').trim();
      if (!name) {
        sendApiError(res, 400, 'BAD_REQUEST', 'name is required');
        return;
      }
      const label = insertLabel(db, {
        id: `lbl_${randomUUID()}`,
        workspaceId: ctx.workspaceId,
        name,
        color: typeof req.body?.color === 'string' ? req.body.color : null,
      });
      res.status(201).json({ label });
    } catch (err) {
      // Per Task 12 brief correction: label name duplication uses the GENERIC
      // `CONFLICT` code, NOT `PRODUCT_ITEM_ASSOCIATION_CONFLICT` (that code is
      // reserved for task↔product-item link conflicts in Task 14). The
      // better-sqlite3 UNIQUE violation on `workspace_labels(workspace_id,
      // name)` surfaces with "UNIQUE" in the message.
      const anyErr = err as { message?: string };
      if (/unique/i.test(anyErr.message ?? '')) {
        sendApiError(
          res,
          409,
          'CONFLICT',
          'label name already exists in workspace',
        );
        return;
      }
      sendDomainError(res, err);
    }
  });

  app.get('/api/labels', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      res.json({ labels: listLabels(db, ctx.workspaceId) });
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.patch('/api/labels/:id', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      const patch: {
        name?: string;
        color?: string | null;
        disabled?: boolean;
      } = {};
      if (typeof req.body?.name === 'string') patch.name = req.body.name;
      if (req.body?.color !== undefined) {
        patch.color =
          typeof req.body.color === 'string' ? req.body.color : null;
      }
      if (typeof req.body?.disabled === 'boolean') {
        patch.disabled = req.body.disabled;
      }
      const updated = updateLabel(db, ctx.workspaceId, String(req.params.id), patch);
      if (!updated) {
        sendApiError(res, 404, 'LABEL_NOT_FOUND', 'label not found');
        return;
      }
      res.json({ label: updated });
    } catch (err) {
      const anyErr = err as { message?: string };
      if (/unique/i.test(anyErr.message ?? '')) {
        sendApiError(
          res,
          409,
          'CONFLICT',
          'label name already exists in workspace',
        );
        return;
      }
      sendDomainError(res, err);
    }
  });

  // ---------- product-items ----------
  //
  // Lifecycle/owner/labels write paths use optimistic versioning: the client
  // sends `version` in the body, the storage layer matches it in the
  // `WHERE version = ?` clause, and a `changes === 0` result throws a generic
  // `Error('PRODUCT_ITEM_NOT_FOUND or version conflict')`. The route layer
  // disambiguates by re-reading `getProductItemSummary`: if the item exists in
  // this workspace the throw was a stale version → 409 CONFLICT; otherwise
  // cross-workspace / missing → 404 PRODUCT_ITEM_NOT_FOUND.

  function mapStorageConflict(
    res: Response,
    ctx: { workspaceId: string },
    id: string,
    err: unknown,
  ): void {
    const stillExists = getProductItemSummary(db, ctx.workspaceId, id);
    if (stillExists) {
      sendApiError(
        res,
        409,
        'CONFLICT',
        'product item version conflict',
        { details: { currentVersion: stillExists.version } },
      );
      return;
    }
    sendApiError(res, 404, 'PRODUCT_ITEM_NOT_FOUND', 'product item not found');
    // Swallow the original error message — `err` is informational only.
    void err;
  }

  app.post('/api/product-items', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      if (!ctx.membershipId) {
        sendApiError(
          res,
          400,
          'MEMBERSHIP_NOT_FOUND',
          'membership required to create a product item',
        );
        return;
      }
      const kind = req.body?.kind as ProductItemKind | undefined;
      const ownerMembershipIdRaw = req.body?.ownerMembershipId;
      const ownerMembershipId =
        typeof ownerMembershipIdRaw === 'string' ? ownerMembershipIdRaw : null;
      if (
        ownerMembershipId
        && !getMembership(db, ctx.workspaceId, ownerMembershipId)
      ) {
        sendApiError(
          res,
          409,
          'CROSS_WORKSPACE_DENIED',
          'owner membership is not in this workspace',
        );
        return;
      }
      if (kind === 'requirement') {
        const readableNumber = assignReadableNumber(
          'requirement',
          nextReadableNumber(db, ctx.workspaceId, 'requirement'),
        );
        const { id } = insertRequirement(db, {
          workspaceId: ctx.workspaceId,
          creatorMembershipId: ctx.membershipId,
          goal: String(req.body?.goal ?? ''),
          readableNumber,
          ownerMembershipId,
          background:
            typeof req.body?.background === 'string'
              ? req.body.background
              : null,
          acceptanceCriteria:
            typeof req.body?.acceptanceCriteria === 'string'
              ? req.body.acceptanceCriteria
              : null,
        });
        const labels =
          Array.isArray(req.body?.labelIds) && req.body.labelIds.length > 0
            ? setProductItemLabels(
                db,
                ctx.workspaceId,
                id,
                req.body.labelIds as string[],
                1,
              )
            : [];
        void labels;
        res.status(201).json({
          productItem: getProductItemDetail(db, ctx.workspaceId, id),
        });
        return;
      }
      if (kind === 'bug') {
        const readableNumber = assignReadableNumber(
          'bug',
          nextReadableNumber(db, ctx.workspaceId, 'bug'),
        );
        const { id } = insertBug(db, {
          workspaceId: ctx.workspaceId,
          creatorMembershipId: ctx.membershipId,
          symptom: String(req.body?.symptom ?? ''),
          readableNumber,
          ownerMembershipId,
          environment:
            typeof req.body?.environment === 'string'
              ? req.body.environment
              : null,
          reproduction:
            typeof req.body?.reproduction === 'string'
              ? req.body.reproduction
              : null,
          expectedBehavior:
            typeof req.body?.expectedBehavior === 'string'
              ? req.body.expectedBehavior
              : null,
          verification:
            typeof req.body?.verification === 'string'
              ? req.body.verification
              : null,
        });
        if (Array.isArray(req.body?.linkedRequirementIds)) {
          for (const reqId of req.body.linkedRequirementIds as string[]) {
            linkBugRequirement(db, {
              workspaceId: ctx.workspaceId,
              bugId: id,
              requirementId: reqId,
              creatorMembershipId: ctx.membershipId,
            });
          }
        }
        if (Array.isArray(req.body?.labelIds) && req.body.labelIds.length > 0) {
          setProductItemLabels(
            db,
            ctx.workspaceId,
            id,
            req.body.labelIds as string[],
            1,
          );
        }
        res.status(201).json({
          productItem: getProductItemDetail(db, ctx.workspaceId, id),
        });
        return;
      }
      sendApiError(res, 400, 'BAD_REQUEST', 'kind must be requirement or bug');
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.get('/api/product-items', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      const filter: {
        kind?: ProductItemKind;
        lifecycle?: ProductItemLifecycleState;
        ownerMembershipId?: string;
      } = {};
      if (typeof req.query.kind === 'string') {
        filter.kind = req.query.kind as ProductItemKind;
      }
      if (typeof req.query.lifecycle === 'string') {
        filter.lifecycle = req.query.lifecycle as ProductItemLifecycleState;
      }
      if (typeof req.query.owner === 'string') {
        filter.ownerMembershipId = req.query.owner;
      }
      res.json({
        productItems: listProductItems(db, ctx.workspaceId, filter),
      });
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.get('/api/product-items/:id', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      const detail = getProductItemDetail(db, ctx.workspaceId, String(req.params.id));
      if (!detail) {
        sendApiError(res, 404, 'PRODUCT_ITEM_NOT_FOUND', 'product item not found');
        return;
      }
      res.json({ productItem: detail });
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.patch('/api/product-items/:id', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      const id = String(req.params.id);
      const version = Number(req.body?.version);
      if (!Number.isFinite(version) || version < 1) {
        sendApiError(res, 400, 'BAD_REQUEST', 'version is required');
        return;
      }
      const base = getProductItemSummary(db, ctx.workspaceId, id);
      if (!base) {
        sendApiError(res, 404, 'PRODUCT_ITEM_NOT_FOUND', 'product item not found');
        return;
      }
      try {
        if (base.kind === 'requirement') {
          const reqPatch = req.body?.requirement ?? {};
          updateRequirementDetail(
            db,
            ctx.workspaceId,
            id,
            {
              goal: typeof reqPatch.goal === 'string' ? reqPatch.goal : undefined,
              background:
                reqPatch.background === undefined
                  ? undefined
                  : typeof reqPatch.background === 'string'
                    ? reqPatch.background
                    : null,
              acceptanceCriteria:
                reqPatch.acceptanceCriteria === undefined
                  ? undefined
                  : typeof reqPatch.acceptanceCriteria === 'string'
                    ? reqPatch.acceptanceCriteria
                    : null,
            },
            version,
          );
        } else if (base.kind === 'bug') {
          const bugPatch = req.body?.bug ?? {};
          updateBugDetail(
            db,
            ctx.workspaceId,
            id,
            {
              symptom:
                typeof bugPatch.symptom === 'string' ? bugPatch.symptom : undefined,
              environment:
                bugPatch.environment === undefined
                  ? undefined
                  : typeof bugPatch.environment === 'string'
                    ? bugPatch.environment
                    : null,
              reproduction:
                bugPatch.reproduction === undefined
                  ? undefined
                  : typeof bugPatch.reproduction === 'string'
                    ? bugPatch.reproduction
                    : null,
              expectedBehavior:
                bugPatch.expectedBehavior === undefined
                  ? undefined
                  : typeof bugPatch.expectedBehavior === 'string'
                    ? bugPatch.expectedBehavior
                    : null,
              verification:
                bugPatch.verification === undefined
                  ? undefined
                  : typeof bugPatch.verification === 'string'
                    ? bugPatch.verification
                    : null,
            },
            version,
          );
        } else {
          sendApiError(res, 400, 'BAD_REQUEST', 'unsupported kind');
          return;
        }
      } catch (err) {
        const anyErr = err as { message?: string };
        // updateRequirementDetail / updateBugDetail throw two shapes:
        //   - 'PRODUCT_ITEM_NOT_FOUND or version conflict' (stale version or missing/cross-workspace)
        //   - 'PRODUCT_ITEM_NOT_FOUND or not a requirement' / 'not a bug' (wrong kind)
        // Both are surfaced via mapStorageConflict; since we already confirmed
        // the summary exists above, this maps to 409 CONFLICT in practice.
        if (
          /PRODUCT_ITEM_NOT_FOUND/.test(anyErr.message ?? '')
          || /version conflict/.test(anyErr.message ?? '')
          || /not a (requirement|bug)/.test(anyErr.message ?? '')
        ) {
          mapStorageConflict(res, ctx, id, err);
          return;
        }
        throw err;
      }
      res.json({ productItem: getProductItemDetail(db, ctx.workspaceId, id) });
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.put('/api/product-items/:id/owner', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      const id = String(req.params.id);
      const version = Number(req.body?.version);
      if (!Number.isFinite(version) || version < 1) {
        sendApiError(res, 400, 'BAD_REQUEST', 'version is required');
        return;
      }
      const base = getProductItemSummary(db, ctx.workspaceId, id);
      if (!base) {
        sendApiError(res, 404, 'PRODUCT_ITEM_NOT_FOUND', 'product item not found');
        return;
      }
      const ownerMembershipId =
        typeof req.body?.ownerMembershipId === 'string'
          ? req.body.ownerMembershipId
          : null;
      // Active items must keep an owner. Clearing the owner on an active item
      // violates the lifecycle ownership invariant — reject before storage.
      if (
        base.lifecycleState === 'active'
        && ownerMembershipId === null
      ) {
        sendApiError(
          res,
          409,
          'PRODUCT_ITEM_OWNER_REQUIRED',
          'active product item requires an owner',
        );
        return;
      }
      if (
        ownerMembershipId
        && !getMembership(db, ctx.workspaceId, ownerMembershipId)
      ) {
        sendApiError(
          res,
          409,
          'CROSS_WORKSPACE_DENIED',
          'owner membership is not in this workspace',
        );
        return;
      }
      try {
        setProductItemOwner(db, ctx.workspaceId, id, ownerMembershipId, version);
      } catch (err) {
        mapStorageConflict(res, ctx, id, err);
        return;
      }
      res.json({ productItem: getProductItemDetail(db, ctx.workspaceId, id) });
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.put('/api/product-items/:id/labels', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      const id = String(req.params.id);
      const version = Number(req.body?.version);
      if (!Number.isFinite(version) || version < 1) {
        sendApiError(res, 400, 'BAD_REQUEST', 'version is required');
        return;
      }
      const base = getProductItemSummary(db, ctx.workspaceId, id);
      if (!base) {
        sendApiError(res, 404, 'PRODUCT_ITEM_NOT_FOUND', 'product item not found');
        return;
      }
      const labelIds = Array.isArray(req.body?.labelIds)
        ? (req.body.labelIds as string[])
        : [];
      try {
        const labels = setProductItemLabels(
          db,
          ctx.workspaceId,
          id,
          labelIds,
          version,
        );
        res.json({
          productItem: getProductItemDetail(db, ctx.workspaceId, id),
          labels,
        });
      } catch (err) {
        const anyErr = err as { message?: string };
        if (/LABEL_NOT_FOUND/.test(anyErr.message ?? '')) {
          sendApiError(res, 404, 'LABEL_NOT_FOUND', 'label not found in workspace');
          return;
        }
        mapStorageConflict(res, ctx, id, err);
        return;
      }
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.post('/api/product-items/:id/activate', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      const id = String(req.params.id);
      const base = getProductItemSummary(db, ctx.workspaceId, id);
      if (!base) {
        sendApiError(res, 404, 'PRODUCT_ITEM_NOT_FOUND', 'product item not found');
        return;
      }
      const ownerMembershipId =
        typeof req.body?.ownerMembershipId === 'string'
          ? req.body.ownerMembershipId
          : null;
      const owner = ownerMembershipId
        ? getMembership(db, ctx.workspaceId, ownerMembershipId)
        : null;
      // assertActivate enforces same-workspace owner (the membership lookup is
      // workspace-scoped; a foreign-workspace membership id returns undefined
      // and surfaces as a missing owner → 409 PRODUCT_ITEM_OWNER_REQUIRED).
      try {
        assertActivate(
          base as unknown as ProductItem,
          owner
            ? {
                membershipId: owner.id,
                workspaceId: owner.workspaceId,
              }
            : null,
        );
      } catch (e) {
        sendDomainError(res, e);
        return;
      }
      // Transition draft → active. The activate endpoint is specifically the
      // draft→active path; closed/archived items go through the restore
      // endpoint. Re-activating an already-active item with a new owner is
      // allowed and just changes the owner (no transition needed).
      if (base.lifecycleState === 'draft') {
        try {
          updateProductItemLifecycle(db, ctx.workspaceId, id, {
            from: 'draft',
            to: 'active',
            version: base.version,
          });
        } catch (err) {
          mapStorageConflict(res, ctx, id, err);
          return;
        }
      }
      // Set owner AFTER the lifecycle transition so the version bump from the
      // transition doesn't race the owner write. Both are workspace-scoped.
      try {
        setProductItemOwner(
          db,
          ctx.workspaceId,
          id,
          ownerMembershipId,
          base.lifecycleState === 'draft' ? base.version + 1 : base.version,
        );
      } catch (err) {
        mapStorageConflict(res, ctx, id, err);
        return;
      }
      res.json({ productItem: getProductItemDetail(db, ctx.workspaceId, id) });
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.post('/api/product-items/:id/close', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      const id = String(req.params.id);
      const version = Number(req.body?.version);
      if (!Number.isFinite(version) || version < 1) {
        sendApiError(res, 400, 'BAD_REQUEST', 'version is required');
        return;
      }
      const base = getProductItemSummary(db, ctx.workspaceId, id);
      if (!base) {
        sendApiError(res, 404, 'PRODUCT_ITEM_NOT_FOUND', 'product item not found');
        return;
      }
      const resolution =
        typeof req.body?.resolution === 'string' ? req.body.resolution : null;
      try {
        assertClose(base as unknown as ProductItem, resolution);
      } catch (e) {
        sendDomainError(res, e);
        return;
      }
      try {
        updateProductItemLifecycle(db, ctx.workspaceId, id, {
          from: base.lifecycleState,
          to: 'closed',
          version,
          resolution,
        });
      } catch (err) {
        const anyErr = err as { code?: string; message?: string };
        // ProductItemLifecycleError carries `code: PRODUCT_ITEM_LIFECYCLE_INVALID`.
        if (anyErr.code === 'PRODUCT_ITEM_LIFECYCLE_INVALID') {
          sendDomainError(res, err);
          return;
        }
        mapStorageConflict(res, ctx, id, err);
        return;
      }
      res.json({ productItem: getProductItemDetail(db, ctx.workspaceId, id) });
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.post('/api/product-items/:id/archive', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      const id = String(req.params.id);
      const version = Number(req.body?.version);
      if (!Number.isFinite(version) || version < 1) {
        sendApiError(res, 400, 'BAD_REQUEST', 'version is required');
        return;
      }
      const base = getProductItemSummary(db, ctx.workspaceId, id);
      if (!base) {
        sendApiError(res, 404, 'PRODUCT_ITEM_NOT_FOUND', 'product item not found');
        return;
      }
      try {
        updateProductItemLifecycle(db, ctx.workspaceId, id, {
          from: base.lifecycleState,
          to: 'archived',
          version,
        });
      } catch (err) {
        const anyErr = err as { code?: string };
        if (anyErr.code === 'PRODUCT_ITEM_LIFECYCLE_INVALID') {
          sendDomainError(res, err);
          return;
        }
        mapStorageConflict(res, ctx, id, err);
        return;
      }
      res.json({ productItem: getProductItemDetail(db, ctx.workspaceId, id) });
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.post('/api/product-items/:id/restore', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      const id = String(req.params.id);
      const version = Number(req.body?.version);
      if (!Number.isFinite(version) || version < 1) {
        sendApiError(res, 400, 'BAD_REQUEST', 'version is required');
        return;
      }
      const base = getProductItemSummary(db, ctx.workspaceId, id);
      if (!base) {
        sendApiError(res, 404, 'PRODUCT_ITEM_NOT_FOUND', 'product item not found');
        return;
      }
      const ownerMembershipId =
        typeof req.body?.ownerMembershipId === 'string'
          ? req.body.ownerMembershipId
          : null;
      const owner = ownerMembershipId
        ? getMembership(db, ctx.workspaceId, ownerMembershipId)
        : null;
      try {
        assertRestore(
          base as unknown as ProductItem,
          owner
            ? { membershipId: owner.id, workspaceId: owner.workspaceId }
            : { membershipId: ownerMembershipId ?? '', workspaceId: base.workspaceId },
        );
      } catch (e) {
        sendDomainError(res, e);
        return;
      }
      try {
        updateProductItemLifecycle(db, ctx.workspaceId, id, {
          from: base.lifecycleState,
          to: 'active',
          version,
        });
      } catch (err) {
        const anyErr = err as { code?: string };
        if (anyErr.code === 'PRODUCT_ITEM_LIFECYCLE_INVALID') {
          sendDomainError(res, err);
          return;
        }
        mapStorageConflict(res, ctx, id, err);
        return;
      }
      // Set owner after the restore transition succeeds.
      try {
        setProductItemOwner(db, ctx.workspaceId, id, ownerMembershipId, version + 1);
      } catch (err) {
        mapStorageConflict(res, ctx, id, err);
        return;
      }
      res.json({ productItem: getProductItemDetail(db, ctx.workspaceId, id) });
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.get('/api/product-items/:id/tasks', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      const id = String(req.params.id);
      const base = getProductItemSummary(db, ctx.workspaceId, id);
      if (!base) {
        sendApiError(res, 404, 'PRODUCT_ITEM_NOT_FOUND', 'product item not found');
        return;
      }
      res.json({ tasks: listProductItemTasks(db, ctx.workspaceId, id) });
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  // POST /api/product-items/:id/tasks — SPLIT. Creates a fresh ProductTask and
  // links it to this product item in one transaction. The task is its own
  // readable number; the link is the task's FIRST link of this kind, so
  // `assertCanLink`/UNIQUE(task_id, kind) cannot fire here — different
  // product items each split their own task.
  app.post('/api/product-items/:id/tasks', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      if (!ctx.membershipId) {
        sendApiError(
          res,
          400,
          'MEMBERSHIP_NOT_FOUND',
          'membership required to split a task',
        );
        return;
      }
      const id = String(req.params.id);
      const base = getProductItemSummary(db, ctx.workspaceId, id);
      if (!base) {
        sendApiError(res, 404, 'PRODUCT_ITEM_NOT_FOUND', 'product item not found');
        return;
      }
      const title = String(req.body?.title ?? '').trim();
      if (!title) {
        sendApiError(res, 400, 'BAD_REQUEST', 'title is required');
        return;
      }
      const priority =
        typeof req.body?.priority === 'string'
          ? (req.body.priority as ProductTaskPriority)
          : undefined;
      const readableNumber = assignProductTaskReadableNumber(
        nextReadableNumber(db, ctx.workspaceId, 'task'),
      );
      // Insert + link in one tx so a partial failure cannot leave an orphan task.
      const tx = db.transaction(() => {
        const taskInput: {
          workspaceId: string;
          creatorMembershipId: string;
          title: string;
          readableNumber: string;
          priority?: ProductTaskPriority;
        } = {
          workspaceId: ctx.workspaceId,
          creatorMembershipId: ctx.membershipId!,
          title,
          readableNumber,
        };
        if (priority) taskInput.priority = priority;
        const { id: taskId } = insertProductTask(db, taskInput);
        linkTaskProductItem(db, {
          workspaceId: ctx.workspaceId,
          taskId,
          productItemId: id,
          kind: base.kind,
          creatorMembershipId: ctx.membershipId!,
        });
        return taskId;
      });
      const taskId = tx();
      res.status(201).json({
        task: {
          id: taskId,
          workspaceId: ctx.workspaceId,
          readableNumber,
          title,
          status: 'pending',
          priority: priority ?? 'medium',
        },
      });
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.get(
    '/api/product-items/:id/linked-requirements',
    (req: Request, res: Response) => {
      try {
        const ctx = resolveProductContext(req, db);
        const id = String(req.params.id);
        const base = getProductItemSummary(db, ctx.workspaceId, id);
        if (!base) {
          sendApiError(res, 404, 'PRODUCT_ITEM_NOT_FOUND', 'product item not found');
          return;
        }
        // Only bugs carry linked-requirements; requirement items return [].
        if (base.kind !== 'bug') {
          res.json({ requirements: [] });
          return;
        }
        const rows = db
          .prepare(
            `SELECT r.requirement_id AS id, p.readable_number AS readableNumber
               FROM bug_requirement_associations r
               JOIN product_items p ON p.id = r.requirement_id
              WHERE r.workspace_id = ? AND r.bug_id = ?`,
          )
          .all(ctx.workspaceId, id) as Array<{ id: string; readableNumber: string }>;
        res.json({ requirements: rows });
      } catch (err) {
        sendDomainError(res, err);
      }
    },
  );

  app.post(
    '/api/product-items/:id/linked-requirements',
    (req: Request, res: Response) => {
      try {
        const ctx = resolveProductContext(req, db);
        if (!ctx.membershipId) {
          sendApiError(
            res,
            400,
            'MEMBERSHIP_NOT_FOUND',
            'membership required to link a requirement',
          );
          return;
        }
        const id = String(req.params.id);
        const base = getProductItemSummary(db, ctx.workspaceId, id);
        if (!base) {
          sendApiError(res, 404, 'PRODUCT_ITEM_NOT_FOUND', 'product item not found');
          return;
        }
        if (base.kind !== 'bug') {
          sendApiError(
            res,
            409,
            'PRODUCT_ITEM_ASSOCIATION_CONFLICT',
            'linked requirements are only valid on bugs',
          );
          return;
        }
        const requirementId =
          typeof req.body?.requirementId === 'string' ? req.body.requirementId : '';
        if (!requirementId) {
          sendApiError(res, 400, 'BAD_REQUEST', 'requirementId is required');
          return;
        }
        const reqSummary = getProductItemSummary(db, ctx.workspaceId, requirementId);
        if (!reqSummary || reqSummary.kind !== 'requirement') {
          sendApiError(
            res,
            404,
            'PRODUCT_ITEM_NOT_FOUND',
            'requirement not found in this workspace',
          );
          return;
        }
        try {
          linkBugRequirement(db, {
            workspaceId: ctx.workspaceId,
            bugId: id,
            requirementId,
            creatorMembershipId: ctx.membershipId,
          });
        } catch (err) {
          const anyErr = err as { message?: string };
          if (/unique/i.test(anyErr.message ?? '')) {
            sendApiError(
              res,
              409,
              'CONFLICT',
              'bug is already linked to this requirement',
            );
            return;
          }
          throw err;
        }
        res.status(201).json({
          requirement: { id: requirementId, readableNumber: reqSummary.readableNumber },
        });
      } catch (err) {
        sendDomainError(res, err);
      }
    },
  );

  // ---------- product-tasks ----------
  //
  // Task CRUD + task↔product-item link/unlink/list. The link endpoint runs
  // `assertCanLink` (at most one requirement + one bug per task) BEFORE
  // touching storage; the storage-layer `UNIQUE(task_id, kind)` constraint is
  // a backstop that surfaces as a 409 PRODUCT_ITEM_ASSOCIATION_CONFLICT if a
  // race slips past the pre-check. Cross-workspace product items are not
  // visible to the workspace-scoped lookup, so they surface as 404
  // PRODUCT_ITEM_NOT_FOUND — cleanest mapping for "foreign id".

  app.post('/api/product-tasks', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      if (!ctx.membershipId) {
        sendApiError(
          res,
          400,
          'MEMBERSHIP_NOT_FOUND',
          'membership required to create a task',
        );
        return;
      }
      const title = String(req.body?.title ?? '').trim();
      if (!title) {
        sendApiError(res, 400, 'BAD_REQUEST', 'title is required');
        return;
      }
      const priority =
        typeof req.body?.priority === 'string'
          ? (req.body.priority as ProductTaskPriority)
          : undefined;
      const ownerMembershipIdRaw = req.body?.ownerMembershipId;
      const ownerMembershipId =
        typeof ownerMembershipIdRaw === 'string' ? ownerMembershipIdRaw : null;
      if (
        ownerMembershipId
        && !getMembership(db, ctx.workspaceId, ownerMembershipId)
      ) {
        sendApiError(
          res,
          409,
          'CROSS_WORKSPACE_DENIED',
          'owner membership is not in this workspace',
        );
        return;
      }
      const deliveryTargetKindRaw = req.body?.deliveryTargetKind;
      const deliveryTargetKind =
        typeof deliveryTargetKindRaw === 'string'
          ? (deliveryTargetKindRaw as DeliveryTargetKind)
          : null;
      const input: {
        workspaceId: string;
        creatorMembershipId: string;
        title: string;
        readableNumber: string;
        priority?: ProductTaskPriority;
        ownerMembershipId?: string | null;
        deliveryTargetKind?: DeliveryTargetKind | null;
        deliveryTarget?: string;
        acceptanceCriteria?: string;
      } = {
        workspaceId: ctx.workspaceId,
        creatorMembershipId: ctx.membershipId,
        title,
        readableNumber: assignProductTaskReadableNumber(
          nextReadableNumber(db, ctx.workspaceId, 'task'),
        ),
      };
      if (priority) input.priority = priority;
      if (ownerMembershipId !== null) input.ownerMembershipId = ownerMembershipId;
      if (deliveryTargetKind !== null) input.deliveryTargetKind = deliveryTargetKind;
      if (typeof req.body?.deliveryTarget === 'string') {
        input.deliveryTarget = req.body.deliveryTarget;
      }
      if (typeof req.body?.acceptanceCriteria === 'string') {
        input.acceptanceCriteria = req.body.acceptanceCriteria;
      }
      const { id } = insertProductTask(db, input);
      res.status(201).json({ productTask: getProductTask(db, ctx.workspaceId, id) });
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.get('/api/product-tasks', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      res.json({ productTasks: listProductTasks(db, ctx.workspaceId) });
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.get('/api/product-tasks/:id', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      const task = getProductTask(db, ctx.workspaceId, String(req.params.id));
      if (!task) {
        sendApiError(res, 404, 'PRODUCT_TASK_NOT_FOUND', 'task not found');
        return;
      }
      // Contract `ProductTaskDetail extends ProductTask { productItems }`:
      // the DETAIL response must embed `productItems: TaskProductItemLink[]`
      // so the web can render linked items without a second round-trip.
      res.json({
        productTask: {
          ...task,
          productItems: listTaskProductItemLinks(db, ctx.workspaceId, task.id),
        },
      });
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.patch('/api/product-tasks/:id', (req: Request, res: Response) => {
    try {
      const ctx = resolveProductContext(req, db);
      const id = String(req.params.id);
      const version = Number(req.body?.version);
      if (!Number.isFinite(version) || version < 1) {
        sendApiError(res, 400, 'BAD_REQUEST', 'version is required');
        return;
      }
      // Verify the task exists in this workspace BEFORE attempting the
      // optimistic update so we can disambiguate 404 vs 409 after the throw.
      const existing = getProductTask(db, ctx.workspaceId, id);
      if (!existing) {
        sendApiError(res, 404, 'PRODUCT_TASK_NOT_FOUND', 'task not found');
        return;
      }
      const ownerMembershipIdRaw = req.body?.ownerMembershipId;
      const patch: {
        version: number;
        title?: string;
        status?: ProductTaskStatus;
        priority?: ProductTaskPriority;
        ownerMembershipId?: string | null;
        deliveryTargetKind?: DeliveryTargetKind | null;
        deliveryTarget?: string;
        acceptanceCriteria?: string;
      } = { version };
      if (typeof req.body?.title === 'string') patch.title = req.body.title;
      if (typeof req.body?.status === 'string') {
        patch.status = req.body.status as ProductTaskStatus;
      }
      if (typeof req.body?.priority === 'string') {
        patch.priority = req.body.priority as ProductTaskPriority;
      }
      if (req.body?.ownerMembershipId !== undefined) {
        patch.ownerMembershipId =
          typeof req.body.ownerMembershipId === 'string'
            ? req.body.ownerMembershipId
            : null;
      }
      if (req.body?.deliveryTargetKind !== undefined) {
        patch.deliveryTargetKind =
          typeof req.body.deliveryTargetKind === 'string'
            ? (req.body.deliveryTargetKind as DeliveryTargetKind)
            : null;
      }
      if (typeof req.body?.deliveryTarget === 'string') {
        patch.deliveryTarget = req.body.deliveryTarget;
      }
      if (typeof req.body?.acceptanceCriteria === 'string') {
        patch.acceptanceCriteria = req.body.acceptanceCriteria;
      }
      if (
        patch.ownerMembershipId
        && !getMembership(db, ctx.workspaceId, patch.ownerMembershipId)
      ) {
        sendApiError(
          res,
          409,
          'CROSS_WORKSPACE_DENIED',
          'owner membership is not in this workspace',
        );
        return;
      }
      try {
        updateProductTask(db, ctx.workspaceId, id, patch);
      } catch {
        // updateProductTask throws when the version/workspace/id triple
        // matches 0 rows. We already confirmed the task exists in this
        // workspace, so a 0-row match must be a stale version.
        sendApiError(
          res,
          409,
          'CONFLICT',
          'product task version conflict',
          { details: { currentVersion: existing.version } },
        );
        return;
      }
      res.json({ productTask: getProductTask(db, ctx.workspaceId, id) });
    } catch (err) {
      sendDomainError(res, err);
    }
  });

  app.post(
    '/api/product-tasks/:id/product-items',
    (req: Request, res: Response) => {
      try {
        const ctx = resolveProductContext(req, db);
        if (!ctx.membershipId) {
          sendApiError(
            res,
            400,
            'MEMBERSHIP_NOT_FOUND',
            'membership required to link a product item',
          );
          return;
        }
        const task = getProductTask(db, ctx.workspaceId, String(req.params.id));
        if (!task) {
          sendApiError(res, 404, 'PRODUCT_TASK_NOT_FOUND', 'task not found');
          return;
        }
        const productItemId =
          typeof req.body?.productItemId === 'string' ? req.body.productItemId : '';
        if (!productItemId) {
          sendApiError(res, 400, 'BAD_REQUEST', 'productItemId is required');
          return;
        }
        const kind =
          typeof req.body?.kind === 'string'
            ? (req.body.kind as ProductItemKind)
            : undefined;
        if (kind !== 'requirement' && kind !== 'bug') {
          sendApiError(res, 400, 'BAD_REQUEST', 'kind must be requirement or bug');
          return;
        }
        // Workspace-scoped lookup — foreign-workspace ids simply miss → 404.
        const target = getProductItemSummary(db, ctx.workspaceId, productItemId);
        if (!target) {
          sendApiError(
            res,
            404,
            'PRODUCT_ITEM_NOT_FOUND',
            'product item not found in this workspace',
          );
          return;
        }
        // Pre-check the at-most-one-per-kind invariant. assertCanLink throws
        // ProductItemAssociationConflictError (second same-kind) or
        // CrossWorkspaceDeniedError (workspace mismatch) — both surface via
        // sendDomainError. The workspace match is structurally true here
        // (both lookups were workspace-scoped), but assertCanLink is the
        // canonical gate, so we call it for parity with the spec.
        const existing = listTaskProductItems(db, ctx.workspaceId, task.id).map(
          (l) => ({
            kind: l.kind,
            productItemId: l.productItemId,
            productItemWorkspaceId: ctx.workspaceId,
          }),
        );
        try {
          assertCanLink(
            { workspaceId: ctx.workspaceId, id: task.id },
            existing,
            kind,
            { workspaceId: ctx.workspaceId, productItemId: target.id },
          );
        } catch (e) {
          sendDomainError(res, e);
          return;
        }
        try {
          linkTaskProductItem(db, {
            workspaceId: ctx.workspaceId,
            taskId: task.id,
            productItemId: target.id,
            kind,
            creatorMembershipId: ctx.membershipId,
          });
        } catch (err) {
          // UNIQUE(task_id, kind) backstop — a concurrent same-kind link won
          // the race between our pre-check and the INSERT.
          const anyErr = err as { message?: string };
          if (/unique/i.test(anyErr.message ?? '')) {
            sendApiError(
              res,
              409,
              'PRODUCT_ITEM_ASSOCIATION_CONFLICT',
              `task already references a ${kind}`,
            );
            return;
          }
          throw err;
        }
        res.status(201).json({ ok: true });
      } catch (err) {
        sendDomainError(res, err);
      }
    },
  );

  app.get(
    '/api/product-tasks/:id/product-items',
    (req: Request, res: Response) => {
      try {
        const ctx = resolveProductContext(req, db);
        const task = getProductTask(db, ctx.workspaceId, String(req.params.id));
        if (!task) {
          sendApiError(res, 404, 'PRODUCT_TASK_NOT_FOUND', 'task not found');
          return;
        }
        res.json({
          productItems: listTaskProductItems(db, ctx.workspaceId, task.id),
        });
      } catch (err) {
        sendDomainError(res, err);
      }
    },
  );

  app.delete(
    '/api/product-tasks/:id/product-items/:productItemId',
    (req: Request, res: Response) => {
      try {
        const ctx = resolveProductContext(req, db);
        const task = getProductTask(db, ctx.workspaceId, String(req.params.id));
        if (!task) {
          sendApiError(res, 404, 'PRODUCT_TASK_NOT_FOUND', 'task not found');
          return;
        }
        // `unlinkTaskProductItem` is a no-op if the link does not exist; the
        // route returns 200 either way since DELETE is idempotent on the
        // absent case.
        unlinkTaskProductItem(
          db,
          ctx.workspaceId,
          task.id,
          String(req.params.productItemId),
        );
        res.json({ ok: true });
      } catch (err) {
        sendDomainError(res, err);
      }
    },
  );
}
