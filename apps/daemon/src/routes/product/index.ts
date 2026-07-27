// Product routes — workspace, membership, and label endpoints.
//
// Registers `POST/GET /api/workspaces`, `GET /api/workspaces/:id`,
// `POST/GET /api/workspaces/:id/memberships`, `POST/GET /api/labels`, and
// `PATCH /api/labels/:id` against an Express application. Product item and
// product task endpoints (Tasks 13/14) append more `app.<method>(...)` calls
// to this same `registerProductRoutes` function — keep new handlers above the
// closing brace.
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

import { sendApiError } from '../../http/api-errors.js';
import {
  ProductContextError,
  resolveProductContext,
} from '../../http/product-context.js';
import {
  getWorkspace,
  insertLabel,
  insertMembership,
  insertUser,
  insertWorkspace,
  listLabels,
  listMemberships,
  listWorkspaces,
  updateLabel,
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
}
