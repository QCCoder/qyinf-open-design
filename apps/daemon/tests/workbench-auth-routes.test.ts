import type http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from '../src/server.js';

interface StartedServer {
  url: string;
  server: http.Server;
  shutdown?: () => Promise<void> | void;
}

describe('workbench auth routes', () => {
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

  it('returns { user: null } without a session on GET /api/auth/me', async () => {
    const res = await fetch(`${baseUrl}/api/auth/me`);
    expect(res.status).toBe(200);
    const body = await res.json() as { user: unknown };
    expect(body.user).toBeNull();
  });

  it('logs in via POST /api/auth/login and remembers the session', async () => {
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'owner@example.com', password: 'devpass123' }),
    });
    expect(login.status).toBe(200);
    const cookie = login.headers.get('set-cookie');
    expect(cookie).toBeTruthy();
    const loginBody = await login.json() as { user: { email: string } };
    expect(loginBody.user.email).toBe('owner@example.com');

    const me = await fetch(`${baseUrl}/api/auth/me`, { headers: { cookie: cookie! } });
    expect(me.status).toBe(200);
    const meBody = await me.json() as { user: { email: string } | null };
    expect(meBody.user?.email).toBe('owner@example.com');
  });

  it('rejects invalid credentials with 401 invalid_credentials', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'owner@example.com', password: 'wrong' }),
    });
    expect(res.status).toBe(401);
    const body = await res.json() as { error?: string };
    expect(body.error).toBe('invalid_credentials');
  });

  it('clears the session on POST /api/auth/logout', async () => {
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'owner@example.com', password: 'devpass123' }),
    });
    const cookie = login.headers.get('set-cookie')!;

    const logout = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { cookie },
    });
    expect(logout.status).toBe(200);

    const me = await fetch(`${baseUrl}/api/auth/me`, { headers: { cookie } });
    const meBody = await me.json() as { user: unknown };
    expect(meBody.user).toBeNull();
  });
});
