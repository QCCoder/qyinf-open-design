import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';

import { closeDatabase, openDatabase } from '../src/db.js';
import { registerBacklogRoutes, type AgentRunner } from '../src/loop/backlog-routes.js';
import { runBacklogCli } from '../src/cli.js';
import { insertWorkspace } from '../src/loop/persistence.js';
import type {
  AnalyzeRequirementResponse,
  CreateRequirementResponse,
  ListDesignPlansResponse,
  ListRequirementsResponse,
} from '@open-design/contracts';

/** Fake agentRunner returning valid Design Plan JSON so `od backlog analyze`
 *  works without a real agent. */
const fakeOkRunner: AgentRunner = async () =>
  JSON.stringify({ scope: { goal: 'g' }, dependencies: [], risks: [], acceptance: {} });

describe('loop backlog cli', () => {
  let tempDir: string;
  let db: Database.Database;
  let port = 0;
  let server: ReturnType<express.Express['listen']> | undefined;
  let wsId: string;

  async function listen(a: express.Express) {
    const s = a.listen(0, '127.0.0.1');
    await new Promise<void>((res, rej) => {
      s.once('listening', res);
      s.once('error', rej);
    });
    const ad = s.address();
    if (!ad || typeof ad === 'string') throw new Error('no port');
    return { server: s, port: ad.port };
  }

  beforeEach(async () => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'od-loop-bl-cli-'));
    db = openDatabase(tempDir, { dataDir: tempDir });
    wsId = insertWorkspace(db, { name: 'W', storagePath: 'w' }).id;
    const app = express();
    app.use(express.json());
    // Per task brief: build the test app with registerBacklogRoutes directly
    // (avoid widening LoopRouteDeps), threading a fake agentRunner so
    // `od backlog analyze` works without a real agent.
    registerBacklogRoutes(app, {
      db,
      dataDir: tempDir,
      agentRunner: fakeOkRunner,
      agentId: 'claude',
    });
    const r = await listen(app);
    server = r.server;
    port = r.port;
  });
  afterEach(() => {
    server?.close();
    closeDatabase();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('od backlog create + list --json round-trips a requirement', async () => {
    const url = `http://127.0.0.1:${port}`;
    const created = await runBacklogCli(
      ['create', '--workspace', wsId, '--content', 'do X', '--json'],
      { daemonUrl: url },
    );
    if (!('requirement' in created)) throw new Error('expected create response');
    expect((created as CreateRequirementResponse).requirement.content).toBe('do X');
    expect((created as CreateRequirementResponse).requirement.workspaceId).toBe(wsId);

    const list = await runBacklogCli(['list', '--workspace', wsId, '--json'], {
      daemonUrl: url,
    });
    if (!('requirements' in list)) throw new Error('expected list response');
    expect((list as ListRequirementsResponse).requirements).toHaveLength(1);
    expect((list as ListRequirementsResponse).requirements[0]?.id).toBe(
      (created as CreateRequirementResponse).requirement.id,
    );
  });

  it('od backlog create accepts optional flags (--priority/--source)', async () => {
    const url = `http://127.0.0.1:${port}`;
    const created = await runBacklogCli(
      [
        'create',
        '--workspace',
        wsId,
        '--content',
        'do Y',
        '--priority',
        'high',
        '--source',
        'chat',
        '--json',
      ],
      { daemonUrl: url },
    );
    const c = created as CreateRequirementResponse;
    expect(c.requirement.priority).toBe('high');
    expect(c.requirement.source).toBe('chat');
  });

  it('od backlog info --json fetches a single requirement', async () => {
    const url = `http://127.0.0.1:${port}`;
    const created = (await runBacklogCli(
      ['create', '--workspace', wsId, '--content', 'inspect me', '--json'],
      { daemonUrl: url },
    )) as CreateRequirementResponse;
    const info = await runBacklogCli(
      ['info', '--workspace', wsId, '--requirement', created.requirement.id, '--json'],
      { daemonUrl: url },
    );
    if (!('requirement' in info)) throw new Error('expected get response');
    expect((info as CreateRequirementResponse).requirement.id).toBe(created.requirement.id);
  });

  it('od backlog analyze --json runs analysis and returns a design plan', async () => {
    const url = `http://127.0.0.1:${port}`;
    const created = (await runBacklogCli(
      ['create', '--workspace', wsId, '--content', 'analyze me', '--json'],
      { daemonUrl: url },
    )) as CreateRequirementResponse;

    const analyzed = await runBacklogCli(
      ['analyze', '--workspace', wsId, '--requirement', created.requirement.id, '--json'],
      { daemonUrl: url },
    );
    if (!('designPlan' in analyzed)) throw new Error('expected analyze response');
    const a = analyzed as AnalyzeRequirementResponse;
    expect(a.requirement.status).toBe('design_ready');
    expect(a.designPlan.requirementId).toBe(created.requirement.id);
    expect(a.designPlan.version).toBe(1);
  });

  it('od backlog plans --json lists design plans for a requirement', async () => {
    const url = `http://127.0.0.1:${port}`;
    const created = (await runBacklogCli(
      ['create', '--workspace', wsId, '--content', 'plan me', '--json'],
      { daemonUrl: url },
    )) as CreateRequirementResponse;
    // Run analysis so a design plan exists.
    await runBacklogCli(
      ['analyze', '--workspace', wsId, '--requirement', created.requirement.id, '--json'],
      { daemonUrl: url },
    );

    const plans = await runBacklogCli(
      ['plans', '--workspace', wsId, '--requirement', created.requirement.id, '--json'],
      { daemonUrl: url },
    );
    if (!('designPlans' in plans)) throw new Error('expected plans response');
    const p = plans as ListDesignPlansResponse;
    expect(p.designPlans).toHaveLength(1);
    expect(p.designPlans[0]?.requirementId).toBe(created.requirement.id);
  });

  it('surfaces a daemon error (res.ok guard) on unknown workspace', async () => {
    const url = `http://127.0.0.1:${port}`;
    await expect(
      runBacklogCli(
        ['create', '--workspace', 'nope', '--content', 'fail me', '--json'],
        { daemonUrl: url },
      ),
    ).rejects.toThrow();
  });

  it('od backlog create requires --workspace + --content', async () => {
    const url = `http://127.0.0.1:${port}`;
    await expect(
      runBacklogCli(['create', '--content', 'no ws', '--json'], { daemonUrl: url }),
    ).rejects.toThrow(/workspace/);
    await expect(
      runBacklogCli(['create', '--workspace', wsId, '--json'], { daemonUrl: url }),
    ).rejects.toThrow(/content/);
  });
});

describe('loop backlog cli error surfacing', () => {
  // Builds an express app whose backlog endpoints return a 500 with
  // `{ error }`, simulating a daemon error. The CLI branches must surface
  // `payload.error`, not crash opaquely on undefined payload fields.
  let port = 0;
  let server: ReturnType<express.Express['listen']> | undefined;

  async function listen(a: express.Express) {
    const s = a.listen(0, '127.0.0.1');
    await new Promise<void>((res, rej) => {
      s.once('listening', res);
      s.once('error', rej);
    });
    const ad = s.address();
    if (!ad || typeof ad === 'string') throw new Error('no port');
    return { server: s, port: ad.port };
  }

  beforeEach(async () => {
    const app = express();
    app.use(express.json());
    app.get('/api/workspaces/:ws/backlog', (_req, res) =>
      res.status(500).json({ error: 'simulated daemon error' }),
    );
    const r = await listen(app);
    server = r.server;
    port = r.port;
  });
  afterEach(() => server?.close());

  it('od backlog list surfaces daemon error', async () => {
    await expect(
      runBacklogCli(['list', '--workspace', 'any', '--json'], {
        daemonUrl: `http://127.0.0.1:${port}`,
      }),
    ).rejects.toThrow(/simulated daemon error/);
  });
});
