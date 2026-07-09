import type http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from '../src/server.js';

interface StartedServer {
  url: string;
  server: http.Server;
  shutdown?: () => Promise<void> | void;
}

describe('cxin home route', () => {
  let started: StartedServer;
  let baseUrl: string;

  beforeAll(async () => {
    started = (await startServer({ port: 0, returnServer: true })) as StartedServer;
    baseUrl = started.url;
  });

  afterAll(async () => {
    if (started.shutdown) await started.shutdown();
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  });

  it('returns mine and teams buckets for a logged-in user', async () => {
    const login = await fetch(`${baseUrl}/api/cxin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'owner@example.com',
        password: 'devpass123',
      }),
    });
    const cookie = login.headers.get('set-cookie');

    const res = await fetch(`${baseUrl}/api/cxin/home`, {
      headers: { cookie: cookie! },
    });
    expect(res.status).toBe(200);
    const body = await res.json() as {
      mine: unknown[];
      teams: unknown[];
    };
    expect(Array.isArray(body.mine)).toBe(true);
    expect(Array.isArray(body.teams)).toBe(true);
  });
});
