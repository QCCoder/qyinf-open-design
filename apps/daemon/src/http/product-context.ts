// HTTP request context resolver for product routes.
//
// Reads `X-OD-Membership-Id` / `X-OD-Workspace-Id` headers and resolves them to
// a `{ workspaceId, membershipId }` product context. The membership path
// cross-references the membership id across workspaces (membership ids are
// globally unique) and then validates via `getMembership`. The workspace path
// validates via `getWorkspace` and returns `membershipId: null`.
//
// Throw shapes:
//   - `ProductContextError` with `code: 'MEMBERSHIP_NOT_FOUND'` covers a
//     missing/unknown `X-OD-Membership-Id` AND the "neither header supplied"
//     case — both surface as a 401/403 at the route layer.
//   - `ProductContextError` with `code: 'WORKSPACE_NOT_FOUND'` covers an
//     unknown `X-OD-Workspace-Id`.
//
// This is a pure helper: it does not register any Express route. Callers pass
// the request and an open better-sqlite3 handle.

import type { Request } from 'express';
import type { Database as SqliteDb } from 'better-sqlite3';
import { getMembership, getWorkspace } from '../db-product.js';

export class ProductContextError extends Error {
  constructor(
    readonly code: 'MEMBERSHIP_NOT_FOUND' | 'WORKSPACE_NOT_FOUND',
    message: string,
  ) {
    super(message);
    this.name = 'ProductContextError';
  }
}

export type ProductContext =
  | { workspaceId: string; membershipId: string }
  | { workspaceId: string; membershipId: null };

export function resolveProductContext(
  req: Request,
  db: SqliteDb,
): ProductContext {
  const membershipId = req.header('x-od-membership-id');
  if (membershipId && membershipId.length > 0) {
    for (const wsRow of db
      .prepare(`SELECT workspace_id AS workspaceId FROM memberships WHERE id = ?`)
      .all(membershipId) as Array<{ workspaceId: string }>) {
      const m = getMembership(db, wsRow.workspaceId, membershipId);
      if (m) return { workspaceId: m.workspaceId, membershipId: m.id };
    }
    throw new ProductContextError(
      'MEMBERSHIP_NOT_FOUND',
      `membership ${membershipId} not found`,
    );
  }
  const workspaceId = req.header('x-od-workspace-id');
  if (workspaceId && workspaceId.length > 0) {
    if (!getWorkspace(db, workspaceId)) {
      throw new ProductContextError(
        'WORKSPACE_NOT_FOUND',
        `workspace ${workspaceId} not found`,
      );
    }
    return { workspaceId, membershipId: null };
  }
  throw new ProductContextError(
    'MEMBERSHIP_NOT_FOUND',
    'X-OD-Membership-Id or X-OD-Workspace-Id header is required',
  );
}
