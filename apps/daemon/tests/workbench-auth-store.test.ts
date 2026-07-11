import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createWorkbenchAuthStore } from '../src/workbench-auth-store.js';

function tempDataDir() {
  return mkdtempSync(join(tmpdir(), 'wb-auth-'));
}

describe('workbench auth store', () => {
  it('authenticates the seeded owner with neutral user shape', () => {
    const store = createWorkbenchAuthStore({ dataDir: tempDataDir() });
    expect(store.authenticate('owner@example.com', 'devpass123')).toEqual({
      id: 'user-owner',
      email: 'owner@example.com',
      displayName: 'Owner',
      avatarUrl: null,
    });
  });

  it('rejects invalid credentials', () => {
    const store = createWorkbenchAuthStore({ dataDir: tempDataDir() });
    expect(store.authenticate('owner@example.com', 'wrong')).toBeNull();
  });
});
