import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { closeDatabase, openDatabase } from '../src/db.js';
import { insertWorkspace } from '../src/loop/persistence.js';
import {
  insertLibraryItem, getLibraryItem, listLibraryItems, updateLibraryItem, deleteLibraryItem,
  insertVersion, listVersions, latestVersionString,
  insertInstallation, listInstallations, getInstallationForWorkspace, updateInstallation, deleteInstallation,
  countInstallationsOfItem,
} from '../src/loop/persistence.js';

describe('loop skill store', () => {
  let tempDir: string;
  let db: ReturnType<typeof openDatabase>;
  let wsId: string;

  beforeEach(() => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-skill-store-'));
    db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
  });
  afterEach(() => { closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

  it('creates a library item + versions, tracks current version', () => {
    const item = insertLibraryItem(db, { id: 'sp1', name: 'Greeter', description: 'says hi', sourceKind: 'authored', sourceRef: 'inline' });
    expect(item.currentVersionId).toBeNull();
    const v1 = insertVersion(db, { id: 'v1', libraryItemId: 'sp1', version: '0.1.0', contentRef: 'inline', contentDigest: 'd1', definitionSnapshot: JSON.stringify({ name: 'Greeter', description: 'says hi' }), source: 'authored' });
    updateLibraryItem(db, 'sp1', { currentVersionId: 'v1' });
    expect(getLibraryItem(db, 'sp1')?.currentVersionId).toBe('v1');
    expect(listVersions(db, 'sp1').map((v) => v.version)).toEqual(['0.1.0']);
    expect(latestVersionString(db, 'sp1')).toBe('0.1.0');
    // second version, latest picks the max
    insertVersion(db, { id: 'v2', libraryItemId: 'sp1', version: '0.2.0', contentRef: 'inline', contentDigest: 'd2', definitionSnapshot: '{}', source: 'authored' });
    expect(latestVersionString(db, 'sp1')).toBe('0.2.0');
  });

  it('installs a version into a workspace (unique per item) and updates/uninstalls', () => {
    insertLibraryItem(db, { id: 'sp1', name: 'Greeter', description: '', sourceKind: 'authored', sourceRef: 'inline' });
    insertVersion(db, { id: 'v1', libraryItemId: 'sp1', version: '0.1.0', contentRef: 'inline', contentDigest: 'd', definitionSnapshot: '{}', source: 'authored' });
    const inst = insertInstallation(db, { id: 'i1', workspaceId: wsId, libraryItemId: 'sp1', installedVersionId: 'v1', enabled: 1 });
    expect(inst.enabled).toBe(1);
    expect(getInstallationForWorkspace(db, wsId, 'sp1')?.id).toBe('i1');
    updateInstallation(db, 'i1', { enabled: 0, runConfig: JSON.stringify({ model: 'x' }) });
    expect(getInstallationForWorkspace(db, wsId, 'sp1')?.enabled).toBe(0);
    expect(countInstallationsOfItem(db, 'sp1')).toBe(1);
    deleteInstallation(db, 'i1');
    expect(getInstallationForWorkspace(db, wsId, 'sp1')).toBeNull();
    expect(listInstallations(db, wsId)).toHaveLength(0);
  });
});
