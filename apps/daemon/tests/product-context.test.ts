import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach } from 'vitest';
import { closeDatabase, openDatabase } from '../src/db.js';
import {
  migrateProductTables,
  insertWorkspace,
  insertUser,
  insertMembership,
} from '../src/db-product.js';
import {
  resolveProductContext,
  ProductContextError,
} from '../src/http/product-context.js';

// Express's `req.header(name)` does a case-insensitive lookup over
// `req.headers`. The resolver is typed against `Request`, so the test stub
// must mimic that method instead of only exposing the raw `headers` map.
function req(headers: Record<string, string>) {
  return {
    headers,
    header(name: string) {
      const lower = name.toLowerCase();
      for (const [k, v] of Object.entries(headers)) {
        if (k.toLowerCase() === lower) return v;
      }
      return undefined;
    },
  } as any;
}

describe('product context resolution', () => {
  let tmp: string;
  let db: ReturnType<typeof openDatabase>;

  beforeEach(() => {
    tmp = mkdtempSync(path.join(os.tmpdir(), 'od-ctx-'));
    db = openDatabase(path.join(tmp, 'projects'), {
      dataDir: path.join(tmp, '.od'),
    });
    migrateProductTables(db);
    insertWorkspace(db, { id: 'ws_a', name: 'A', slug: 'a' });
    insertUser(db, { id: 'usr_1', identityLabel: 'a' });
    insertMembership(db, {
      id: 'mem_1',
      workspaceId: 'ws_a',
      userId: 'usr_1',
      role: 'developer',
    });
  });

  afterEach(() => {
    closeDatabase();
    rmSync(tmp, { recursive: true, force: true });
  });

  it('resolves membership + workspace from header', () => {
    const ctx = resolveProductContext(req({ 'x-od-membership-id': 'mem_1' }), db);
    expect(ctx).toEqual({ workspaceId: 'ws_a', membershipId: 'mem_1' });
  });

  it('resolves workspace-only from header', () => {
    const ctx = resolveProductContext(req({ 'x-od-workspace-id': 'ws_a' }), db);
    expect(ctx).toEqual({ workspaceId: 'ws_a', membershipId: null });
  });

  it('throws MEMBERSHIP_NOT_FOUND on unknown membership', () => {
    expect(() =>
      resolveProductContext(req({ 'x-od-membership-id': 'mem_x' }), db),
    ).toThrow(ProductContextError);
  });
});
