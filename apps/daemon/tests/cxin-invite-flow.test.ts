import type http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from '../src/server.js';

interface StartedServer {
  url: string;
  server: http.Server;
  shutdown?: () => Promise<void> | void;
}

describe('cxin invite flow', () => {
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

  it('creates and accepts a team invite', async () => {
    const ownerLogin = await fetch(`${baseUrl}/api/cxin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'owner@example.com',
        password: 'devpass123',
      }),
    });
    const ownerCookie = ownerLogin.headers.get('set-cookie');

    const invite = await fetch(`${baseUrl}/api/cxin/teams/team-default/invites`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: ownerCookie!,
      },
      body: JSON.stringify({ email: 'teammate@example.com' }),
    });
    expect(invite.status).toBe(200);
    const inviteBody = await invite.json() as {
      invite: { token: string; status: string };
    };
    expect(inviteBody.invite.token).toMatch(/[a-f0-9]{32,}/);
    expect(inviteBody.invite.status).toBe('pending');

    const teammateLogin = await fetch(`${baseUrl}/api/cxin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'teammate@example.com',
        password: 'devpass123',
      }),
    });
    const teammateCookie = teammateLogin.headers.get('set-cookie');

    const accept = await fetch(`${baseUrl}/api/cxin/invites/accept`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: teammateCookie!,
      },
      body: JSON.stringify({ token: inviteBody.invite.token }),
    });
    expect(accept.status).toBe(200);
    const acceptBody = await accept.json() as {
      invite: { status: string };
    };
    expect(acceptBody.invite.status).toBe('accepted');
  });
});
