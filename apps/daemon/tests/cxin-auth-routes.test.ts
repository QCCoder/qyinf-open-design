import type http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from '../src/server.js';

interface StartedServer {
  url: string;
  server: http.Server;
  shutdown?: () => Promise<void> | void;
}

describe('cxin auth routes', () => {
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

  it('logs in and returns current user', async () => {
    const login = await fetch(`${baseUrl}/api/cxin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'owner@example.com',
        password: 'devpass123',
      }),
    });
    expect(login.status).toBe(200);
    const cookie = login.headers.get('set-cookie');
    expect(cookie).toBeTruthy();
    const loginBody = await login.json() as { user: { email: string } };
    expect(loginBody.user.email).toBe('owner@example.com');

    const me = await fetch(`${baseUrl}/api/cxin/auth/me`, {
      headers: { cookie: cookie! },
    });
    expect(me.status).toBe(200);
    const meBody = await me.json() as { user: { email: string } | null };
    expect(meBody.user?.email).toBe('owner@example.com');
  });
});
