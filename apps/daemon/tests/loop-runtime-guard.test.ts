import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Response } from 'express';

import { closeDatabase, openDatabase } from '../src/db.js';
import { insertWorkspace } from '../src/loop/persistence.js';
import { requireWorkspace } from '../src/loop/runtime.js';

// Minimal mock of the Express Response surface the guard touches, typed so
// that `this` resolves inside the methods under strict `noImplicitThis`.
interface MockRes {
  statusCode: number;
  body: unknown;
  status(code: number): this;
  json(payload: unknown): this;
}

describe('loop runtime guard', () => {
  let tempDir: string;
  let db: ReturnType<typeof openDatabase>;

  beforeEach(() => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-guard-'));
    db = openDatabase(tempDir, { dataDir: tempDir });
  });
  afterEach(() => {
    closeDatabase();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('returns the workspace when it exists', () => {
    const ws = insertWorkspace(db, { name: 'A', storagePath: 'a' });
    const res = { statusCode: 200, body: null as unknown } as unknown as Response;
    const got = requireWorkspace(db, ws.id, res);
    expect(got?.id).toBe(ws.id);
    expect(res.statusCode).toBe(200); // untouched
  });

  it('writes 404 and returns null when missing', () => {
    const res: MockRes = {
      statusCode: 200,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(payload) { this.body = payload; return this; },
    };
    const got = requireWorkspace(db, 'missing', res as unknown as Response);
    expect(got).toBeNull();
    expect(res.statusCode).toBe(404);
  });
});
