import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve as pathResolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';

const execFileP = promisify(execFile);
const __dirname = dirname(fileURLToPath(import.meta.url));
const DAEMON_ROOT = pathResolve(__dirname, '..');
const REPO_ROOT = pathResolve(__dirname, '../../..');
const CLI_SRC = pathResolve(__dirname, '../src/cli.ts');
const TSX_CLI = pathResolve(REPO_ROOT, 'node_modules/tsx/dist/cli.mjs');

interface CapturedRequest {
  method: string;
  url: string;
  body: string;
  headers: Record<string, string | string[] | undefined>;
}

interface StubServer {
  baseUrl: string;
  requests: CapturedRequest[];
  close: () => Promise<void>;
}

let stub: StubServer | null = null;
let tempRoot = '';

afterEach(async () => {
  if (stub) await stub.close();
  stub = null;
  if (tempRoot) rmSync(tempRoot, { recursive: true, force: true });
  tempRoot = '';
});

// Stub server for product routes. Returns canned JSON for the endpoints the
// CLI test cases drive; everything else 404s so an unexpected request fails
// the test loudly. Mirrors the `startProjectStubServer` pattern.
async function startProductStubServer(): Promise<StubServer> {
  const requests: CapturedRequest[] = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      const captured: CapturedRequest = {
        method: req.method ?? '',
        url: req.url ?? '',
        body: raw,
        headers: req.headers as Record<string, string | string[] | undefined>,
      };
      requests.push(captured);

      res.setHeader('content-type', 'application/json');

      // ---------- workspace ----------
      if (captured.method === 'POST' && captured.url === '/api/workspaces') {
        res.statusCode = 201;
        res.end(JSON.stringify({
          workspace: { id: 'ws_demo', name: 'Demo', slug: 'demo' },
        }));
        return;
      }
      if (captured.method === 'GET' && captured.url === '/api/workspaces') {
        res.statusCode = 200;
        res.end(JSON.stringify({
          workspaces: [{ id: 'ws_demo', name: 'Demo', slug: 'demo' }],
        }));
        return;
      }
      if (
        captured.method === 'POST'
        && captured.url === '/api/workspaces/ws_demo/memberships'
      ) {
        res.statusCode = 201;
        res.end(JSON.stringify({
          membership: {
            id: 'mem_owner',
            workspaceId: 'ws_demo',
            userId: 'user_alice',
            role: 'developer',
          },
        }));
        return;
      }
      if (
        captured.method === 'GET'
        && captured.url === '/api/workspaces/ws_demo/memberships'
      ) {
        res.statusCode = 200;
        res.end(JSON.stringify({
          memberships: [
            {
              id: 'mem_owner',
              workspaceId: 'ws_demo',
              userId: 'user_alice',
              role: 'developer',
            },
          ],
        }));
        return;
      }

      // ---------- product-items ----------
      if (captured.method === 'POST' && captured.url === '/api/product-items') {
        res.statusCode = 201;
        res.end(JSON.stringify({
          productItem: {
            id: 'pi_demo',
            readableNumber: 'R-1',
            kind: 'requirement',
            lifecycleState: 'draft',
            goal: 'ship it',
          },
        }));
        return;
      }
      if (
        captured.method === 'GET'
        && captured.url === '/api/product-items/pi_demo'
      ) {
        res.statusCode = 200;
        res.end(JSON.stringify({
          productItem: {
            id: 'pi_demo',
            readableNumber: 'R-1',
            kind: 'requirement',
            lifecycleState: 'active',
            goal: 'ship it',
          },
        }));
        return;
      }
      if (captured.method === 'GET' && captured.url === '/api/product-items') {
        res.statusCode = 200;
        res.end(JSON.stringify({
          productItems: [
            {
              id: 'pi_demo',
              readableNumber: 'R-1',
              kind: 'requirement',
              lifecycleState: 'draft',
            },
          ],
        }));
        return;
      }
      if (
        captured.method === 'POST'
        && captured.url === '/api/product-items/pi_demo/activate'
      ) {
        res.statusCode = 200;
        res.end(JSON.stringify({
          productItem: {
            id: 'pi_demo',
            readableNumber: 'R-1',
            kind: 'requirement',
            lifecycleState: 'active',
          },
        }));
        return;
      }
      if (
        captured.method === 'POST'
        && captured.url === '/api/product-items/pi_demo/close'
      ) {
        res.statusCode = 200;
        res.end(JSON.stringify({
          productItem: {
            id: 'pi_demo',
            readableNumber: 'R-1',
            kind: 'requirement',
            lifecycleState: 'closed',
          },
        }));
        return;
      }
      // SPLIT route: POST /api/product-items/:id/tasks creates a fresh
      // ProductTask and links it. The response shape below deliberately
      // omits `readableNumber` and `id` on one variant (splitTaskMinimal)
      // to exercise the non-`--json` fallback path that previously held a
      // `taskId` ReferenceError.
      if (
        captured.method === 'POST'
        && captured.url === '/api/product-items/pi_demo/tasks'
      ) {
        res.statusCode = 201;
        res.end(JSON.stringify({
          task: {
            id: 'pt_split',
            readableNumber: 'T-9',
            title: 'Wire the thing',
          },
          productItem: { id: 'pi_demo', readableNumber: 'R-1' },
          link: { taskId: 'pt_split', productItemId: 'pi_demo', kind: 'requirement' },
        }));
        return;
      }
      if (
        captured.method === 'POST'
        && captured.url === '/api/product-items/pi_minimal/tasks'
      ) {
        // No task.readableNumber, no task.id — drives the `?? '-'` fallback
        // in the non-`--json` branch of `link-task`.
        res.statusCode = 201;
        res.end(JSON.stringify({
          productItem: { id: 'pi_minimal' },
          link: { productItemId: 'pi_minimal', kind: 'requirement' },
        }));
        return;
      }

      // ---------- product-tasks ----------
      if (captured.method === 'POST' && captured.url === '/api/product-tasks') {
        res.statusCode = 201;
        res.end(JSON.stringify({
          productTask: {
            id: 'pt_demo',
            readableNumber: 'T-1',
            title: 'Wire it up',
            status: 'pending',
            priority: 'medium',
          },
        }));
        return;
      }
      if (
        captured.method === 'GET'
        && captured.url === '/api/product-tasks/pt_demo'
      ) {
        res.statusCode = 200;
        res.end(JSON.stringify({
          productTask: {
            id: 'pt_demo',
            readableNumber: 'T-1',
            title: 'Wire it up',
            status: 'pending',
            priority: 'medium',
          },
        }));
        return;
      }
      if (captured.method === 'GET' && captured.url === '/api/product-tasks') {
        res.statusCode = 200;
        res.end(JSON.stringify({
          productTasks: [
            {
              id: 'pt_demo',
              readableNumber: 'T-1',
              title: 'Wire it up',
              status: 'pending',
              priority: 'medium',
            },
          ],
        }));
        return;
      }
      if (
        captured.method === 'POST'
        && captured.url === '/api/product-tasks/pt_demo/product-items'
      ) {
        res.statusCode = 201;
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      res.statusCode = 404;
      res.end(JSON.stringify({ error: { code: 'unexpected-request', message: captured.url } }));
    });
  });

  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('stub server has no address');
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    requests,
    close: () =>
      new Promise<void>((resolveClose, rejectClose) => {
        server.close((err) => (err ? rejectClose(err) : resolveClose()));
      }),
  };
}

async function runCli(args: string[]): Promise<{ stdout: string; stderr: string; code: number | null }> {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.NODE_OPTIONS;
  try {
    const { stdout, stderr } = await execFileP(process.execPath, [TSX_CLI, CLI_SRC, ...args], {
      cwd: DAEMON_ROOT,
      env,
      timeout: 15_000,
      maxBuffer: 4 * 1024 * 1024,
    });
    return { stdout, stderr, code: 0 };
  } catch (err) {
    const failed = err as { stdout?: string; stderr?: string; code?: number | null };
    return {
      stdout: failed.stdout ?? '',
      stderr: failed.stderr ?? '',
      code: failed.code ?? 1,
    };
  }
}

describe('od product CLI', () => {
  it('creates a product item and emits JSON', async () => {
    stub = await startProductStubServer();

    const result = await runCli([
      'product-item',
      'create',
      '--kind',
      'requirement',
      '--goal',
      'ship it',
      '--owner',
      'mem_owner',
      '--json',
      '--daemon-url',
      stub.baseUrl,
      '--as-membership',
      'mem_owner',
    ]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      productItem: {
        id: 'pi_demo',
        readableNumber: 'R-1',
        kind: 'requirement',
        lifecycleState: 'draft',
        goal: 'ship it',
      },
    });
    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0]).toMatchObject({
      method: 'POST',
      url: '/api/product-items',
    });
    expect(stub.requests[0]!.headers['x-od-membership-id']).toBe('mem_owner');
    expect(JSON.parse(stub.requests[0]!.body)).toEqual({
      kind: 'requirement',
      goal: 'ship it',
      ownerMembershipId: 'mem_owner',
    });
  });

  it('activates a product item with x-od-membership-id header', async () => {
    stub = await startProductStubServer();

    const result = await runCli([
      'product-item',
      'activate',
      'pi_demo',
      '--owner',
      'mem_owner',
      '--json',
      '--daemon-url',
      stub.baseUrl,
      '--as-membership',
      'mem_owner',
    ]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toMatchObject({
      productItem: { id: 'pi_demo', lifecycleState: 'active' },
    });
    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0]).toMatchObject({
      method: 'POST',
      url: '/api/product-items/pi_demo/activate',
    });
    expect(stub.requests[0]!.headers['x-od-membership-id']).toBe('mem_owner');
    expect(JSON.parse(stub.requests[0]!.body)).toEqual({
      ownerMembershipId: 'mem_owner',
    });
  });

  it('creates a product task', async () => {
    stub = await startProductStubServer();

    const result = await runCli([
      'product-task',
      'create',
      '--title',
      'Wire it up',
      '--priority',
      'medium',
      '--json',
      '--daemon-url',
      stub.baseUrl,
      '--as-membership',
      'mem_owner',
    ]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      productTask: {
        id: 'pt_demo',
        readableNumber: 'T-1',
        title: 'Wire it up',
        status: 'pending',
        priority: 'medium',
      },
    });
    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0]).toMatchObject({
      method: 'POST',
      url: '/api/product-tasks',
    });
    expect(stub.requests[0]!.headers['x-od-membership-id']).toBe('mem_owner');
    expect(JSON.parse(stub.requests[0]!.body)).toEqual({
      title: 'Wire it up',
      priority: 'medium',
    });
  });

  it('links a product task to a product item', async () => {
    stub = await startProductStubServer();

    const result = await runCli([
      'product-task',
      'link-product-item',
      'pt_demo',
      '--product-item',
      'pi_demo',
      '--kind',
      'requirement',
      '--json',
      '--daemon-url',
      stub.baseUrl,
      '--as-membership',
      'mem_owner',
    ]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({ ok: true });
    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0]).toMatchObject({
      method: 'POST',
      url: '/api/product-tasks/pt_demo/product-items',
    });
    expect(stub.requests[0]!.headers['x-od-membership-id']).toBe('mem_owner');
    expect(JSON.parse(stub.requests[0]!.body)).toEqual({
      productItemId: 'pi_demo',
      kind: 'requirement',
    });
  });

  it('closes a product item reading resolution from --resolution-file -', async () => {
    stub = await startProductStubServer();
    tempRoot = mkdtempSync(join(tmpdir(), 'od-product-cli-'));
    const resolutionPath = join(tempRoot, 'resolution.md');
    writeFileSync(resolutionPath, 'Shipped in v1.2.3.\n', 'utf8');

    const result = await runCli([
      'product-item',
      'close',
      'pi_demo',
      '--version',
      '3',
      '--resolution-file',
      resolutionPath,
      '--json',
      '--daemon-url',
      stub.baseUrl,
      '--as-membership',
      'mem_owner',
    ]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toMatchObject({
      productItem: { id: 'pi_demo', lifecycleState: 'closed' },
    });
    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0]).toMatchObject({
      method: 'POST',
      url: '/api/product-items/pi_demo/close',
    });
    expect(stub.requests[0]!.headers['x-od-membership-id']).toBe('mem_owner');
    expect(JSON.parse(stub.requests[0]!.body)).toEqual({
      version: 3,
      resolution: 'Shipped in v1.2.3.\n',
    });
  });

  it('lists workspaces with x-od-workspace-id header (no membership)', async () => {
    stub = await startProductStubServer();

    const result = await runCli([
      'workspace',
      'list',
      '--json',
      '--daemon-url',
      stub.baseUrl,
      '--workspace',
      'ws_demo',
    ]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      workspaces: [{ id: 'ws_demo', name: 'Demo', slug: 'demo' }],
    });
    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0]).toMatchObject({
      method: 'GET',
      url: '/api/workspaces',
    });
    expect(stub.requests[0]!.headers['x-od-workspace-id']).toBe('ws_demo');
    expect(stub.requests[0]!.headers['x-od-membership-id']).toBeUndefined();
  });

  // Regression: previously the non-`--json` branch of `link-task` referenced
  // an undeclared `taskId` and would have thrown `ReferenceError` if the
  // response lacked `task.readableNumber`/`task.id`. This case drives the
  // SPLIT route with `--json` to assert the raw response passthrough.
  it('splits a task off a product item via link-task (--json)', async () => {
    stub = await startProductStubServer();

    const result = await runCli([
      'product-item',
      'link-task',
      'pi_demo',
      '--title',
      'Wire the thing',
      '--priority',
      'high',
      '--json',
      '--daemon-url',
      stub.baseUrl,
      '--as-membership',
      'mem_owner',
    ]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toMatchObject({
      task: { id: 'pt_split', readableNumber: 'T-9' },
      productItem: { id: 'pi_demo' },
    });
    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0]).toMatchObject({
      method: 'POST',
      url: '/api/product-items/pi_demo/tasks',
    });
    expect(stub.requests[0]!.headers['x-od-membership-id']).toBe('mem_owner');
    expect(JSON.parse(stub.requests[0]!.body)).toEqual({
      title: 'Wire the thing',
      priority: 'high',
    });
  });

  // Regression for the Critical bug: non-`--json` branch must not throw even
  // when the response omits `task.readableNumber`/`task.id`. Before the fix
  // this would ReferenceError on `taskId`.
  it('link-task non-json branch prints success without throwing (regression)', async () => {
    stub = await startProductStubServer();

    const result = await runCli([
      'product-item',
      'link-task',
      'pi_minimal',
      '--title',
      'Wire the thing',
      '--daemon-url',
      stub.baseUrl,
      '--as-membership',
      'mem_owner',
    ]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    // The fallback reads `data.task?.readableNumber ?? data.task?.id ?? '-'`,
    // and the stub's `pi_minimal/tasks` response supplies neither, so the
    // success line ends with the literal `-`.
    expect(result.stdout).toContain('[product-item] pi_minimal split task -');
    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0]).toMatchObject({
      method: 'POST',
      url: '/api/product-items/pi_minimal/tasks',
    });
    expect(stub.requests[0]!.headers['x-od-membership-id']).toBe('mem_owner');
    expect(JSON.parse(stub.requests[0]!.body)).toEqual({
      title: 'Wire the thing',
    });
  });

  it('gets a single product item (--json)', async () => {
    stub = await startProductStubServer();

    const result = await runCli([
      'product-item',
      'get',
      'pi_demo',
      '--json',
      '--daemon-url',
      stub.baseUrl,
      '--as-membership',
      'mem_owner',
    ]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      productItem: {
        id: 'pi_demo',
        readableNumber: 'R-1',
        kind: 'requirement',
        lifecycleState: 'active',
        goal: 'ship it',
      },
    });
    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0]).toMatchObject({
      method: 'GET',
      url: '/api/product-items/pi_demo',
    });
    expect(stub.requests[0]!.headers['x-od-membership-id']).toBe('mem_owner');
  });

  it('lists product items (--json)', async () => {
    stub = await startProductStubServer();

    const result = await runCli([
      'product-item',
      'list',
      '--json',
      '--daemon-url',
      stub.baseUrl,
      '--as-membership',
      'mem_owner',
    ]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      productItems: [
        {
          id: 'pi_demo',
          readableNumber: 'R-1',
          kind: 'requirement',
          lifecycleState: 'draft',
        },
      ],
    });
    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0]).toMatchObject({
      method: 'GET',
      url: '/api/product-items',
    });
    expect(stub.requests[0]!.headers['x-od-membership-id']).toBe('mem_owner');
  });

  it('gets a single product task (--json)', async () => {
    stub = await startProductStubServer();

    const result = await runCli([
      'product-task',
      'get',
      'pt_demo',
      '--json',
      '--daemon-url',
      stub.baseUrl,
      '--as-membership',
      'mem_owner',
    ]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      productTask: {
        id: 'pt_demo',
        readableNumber: 'T-1',
        title: 'Wire it up',
        status: 'pending',
        priority: 'medium',
      },
    });
    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0]).toMatchObject({
      method: 'GET',
      url: '/api/product-tasks/pt_demo',
    });
    expect(stub.requests[0]!.headers['x-od-membership-id']).toBe('mem_owner');
  });

  it('lists product tasks (--json)', async () => {
    stub = await startProductStubServer();

    const result = await runCli([
      'product-task',
      'list',
      '--json',
      '--daemon-url',
      stub.baseUrl,
      '--as-membership',
      'mem_owner',
    ]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      productTasks: [
        {
          id: 'pt_demo',
          readableNumber: 'T-1',
          title: 'Wire it up',
          status: 'pending',
          priority: 'medium',
        },
      ],
    });
    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0]).toMatchObject({
      method: 'GET',
      url: '/api/product-tasks',
    });
    expect(stub.requests[0]!.headers['x-od-membership-id']).toBe('mem_owner');
  });

  it('creates a workspace with name+slug only (--json)', async () => {
    stub = await startProductStubServer();

    const result = await runCli([
      'workspace',
      'create',
      '--name',
      'A',
      '--slug',
      'a',
      '--json',
      '--daemon-url',
      stub.baseUrl,
      '--as-membership',
      'mem_owner',
    ]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      workspace: { id: 'ws_demo', name: 'Demo', slug: 'demo' },
    });
    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0]).toMatchObject({
      method: 'POST',
      url: '/api/workspaces',
    });
    expect(stub.requests[0]!.headers['x-od-membership-id']).toBe('mem_owner');
    const body = JSON.parse(stub.requests[0]!.body);
    expect(body).toEqual({ name: 'A', slug: 'a' });
    expect(body.id).toBeUndefined();
  });
});
