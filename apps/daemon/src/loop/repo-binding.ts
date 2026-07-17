import type Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import {
  countReposByKind,
  deleteRepo,
  getRepoForWorkspace,
  insertRepo,
  updateRepoSync,
  type RepoRow,
  type WorkspaceRow,
} from './persistence.js';
import { appendAuditEvent } from './audit.js';
import { cloneRepo, managedReposDir } from './git.js';

type SqliteDb = Database.Database;

/**
 * Shared Repository Binding logic for the Loop domain. Both the repo routes
 * (`POST/DELETE /api/workspaces/:id/repos`) and the unified resource routes
 * (`POST/DELETE /api/workspaces/:id/resources` for `code`/`knowledge`) funnel
 * through here so the managed-clone / local-path / knowledge-limit semantics
 * exist in exactly one place.
 */

export interface BindRepoInput {
  kind: unknown;
  sourceType: unknown;
  sourceRef: string;
  authScope?: string | null;
  /** Optional execution config captured at bind time (P2.1 execution core).
   *  Falls back to the repo defaults ('master'/'origin') when omitted. */
  baseBranch?: string;
  pushRemote?: string;
}

/** Validation/limit failures. Callers map these to HTTP 400. */
export class RepoBindingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RepoBindingError';
  }
}

export function isRepoBindingError(err: unknown): err is RepoBindingError {
  return err instanceof RepoBindingError;
}

/**
 * Bind a code/knowledge repository to a workspace.
 *
 * - local: the path must be an existing directory; no clone happens.
 * - git:   the URL is shallow-cloned into a daemon-managed directory. A clone
 *          failure does NOT throw — the repo row is left with a `syncError`
 *          (HTTP 201) so the caller can surface the failure and let the user
 *          retry or skip.
 */
export async function bindRepository(
  db: SqliteDb,
  dataDir: string,
  ws: WorkspaceRow,
  input: BindRepoInput,
): Promise<RepoRow> {
  if (input.kind !== 'code' && input.kind !== 'knowledge') {
    throw new RepoBindingError('kind must be code|knowledge');
  }
  if (input.sourceType !== 'git' && input.sourceType !== 'local') {
    throw new RepoBindingError('sourceType must be git|local');
  }
  if (!input.sourceRef) {
    throw new RepoBindingError('sourceRef required');
  }
  if (input.kind === 'knowledge' && countReposByKind(db, ws.id, 'knowledge') >= 1) {
    throw new RepoBindingError('a knowledge repository is already bound to this workspace');
  }

  const id = randomUUID();
  const authScope = input.authScope ?? null;

  if (input.sourceType === 'local') {
    const resolved = path.resolve(input.sourceRef);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(resolved);
    } catch {
      throw new RepoBindingError('local sourceRef does not exist');
    }
    if (!stat.isDirectory()) {
      throw new RepoBindingError('local sourceRef is not a directory');
    }
    insertRepo(db, {
      id,
      workspaceId: ws.id,
      kind: input.kind,
      sourceType: 'local',
      sourceRef: resolved,
      authScope,
      localRoot: resolved,
      ...(input.baseBranch !== undefined && { baseBranch: input.baseBranch }),
      ...(input.pushRemote !== undefined && { pushRemote: input.pushRemote }),
    });
    updateRepoSync(db, id, { status: 'ok' });
    const out = getRepoForWorkspace(db, ws.id, id)!;
    appendAuditEvent(db, {
      workspaceId: ws.id,
      actor: 'local',
      objectType: 'repo',
      objectId: id,
      eventType: 'repo_bound',
      afterState: out,
    });
    return out;
  }

  // git: clone into a managed dir beneath the daemon data root.
  const dest = path.join(managedReposDir(dataDir, ws.id), id);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  insertRepo(db, {
    id,
    workspaceId: ws.id,
    kind: input.kind,
    sourceType: 'git',
    sourceRef: input.sourceRef,
    authScope,
    localRoot: dest,
    ...(input.baseBranch !== undefined && { baseBranch: input.baseBranch }),
    ...(input.pushRemote !== undefined && { pushRemote: input.pushRemote }),
  });
  updateRepoSync(db, id, { status: 'syncing' });
  try {
    await cloneRepo(input.sourceRef, dest);
    updateRepoSync(db, id, { status: 'ok' });
  } catch (err) {
    updateRepoSync(db, id, { status: 'error', error: (err as Error).message });
  }
  const out = getRepoForWorkspace(db, ws.id, id)!;
  appendAuditEvent(db, {
    workspaceId: ws.id,
    actor: 'local',
    objectType: 'repo',
    objectId: id,
    eventType: 'repo_bound',
    afterState: out,
  });
  return out;
}

/**
 * Remove a repo binding. Only on-disk contents that live inside the daemon's
 * managed clone dir for the workspace are deleted — a user's own local path
 * is always left intact.
 */
export function removeRepository(db: SqliteDb, dataDir: string, repo: RepoRow): void {
  const managed = managedReposDir(dataDir, repo.workspaceId);
  if (
    repo.sourceType === 'git' &&
    (repo.localRoot === managed || repo.localRoot.startsWith(managed + path.sep))
  ) {
    try {
      fs.rmSync(repo.localRoot, { recursive: true, force: true });
    } catch {
      /* best effort */
    }
  }
  deleteRepo(db, repo.id);
  appendAuditEvent(db, {
    workspaceId: repo.workspaceId,
    actor: 'local',
    objectType: 'repo',
    objectId: repo.id,
    eventType: 'repo_removed',
    beforeState: repo,
  });
}
