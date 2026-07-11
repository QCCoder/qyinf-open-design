import session from 'express-session';
import type { Express, Request, RequestHandler } from 'express';
import type { SessionUser } from '@open-design/contracts';
import type { WorkbenchAuthStore } from './workbench-auth-store.js';

declare module 'express-session' {
  interface SessionData {
    wbUserId?: string;
  }
}

export function createWorkbenchSession(): ReturnType<typeof session> {
  return session({
    secret: process.env.WORKBENCH_SESSION_SECRET || 'dev-secret-change-me',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 * 7 },
  });
}

export interface RegisterWorkbenchAuthRoutesDeps {
  store: WorkbenchAuthStore;
}

export function resolveWorkbenchSessionUser(
  req: Request,
  store: WorkbenchAuthStore,
): SessionUser | null {
  const userId = req.session?.wbUserId;
  return typeof userId === 'string' ? store.getUser(userId) : null;
}

export function requireWorkbenchAuth(store: WorkbenchAuthStore): RequestHandler {
  return (req, res, next) => {
    const user = resolveWorkbenchSessionUser(req, store);
    if (!user) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    next();
  };
}

export function registerWorkbenchAuthRoutes(app: Express, deps: RegisterWorkbenchAuthRoutesDeps) {
  app.post('/api/auth/login', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body as Record<string, unknown> : {};
    const email = typeof body.email === 'string' ? body.email : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const user = deps.store.authenticate(email, password);
    if (!user) {
      res.status(401).json({ error: 'invalid_credentials' });
      return;
    }
    req.session.wbUserId = user.id;
    res.json({ user });
  });

  app.post('/api/auth/logout', (req, res) => {
    req.session.destroy(() => res.json({ ok: true }));
  });

  app.get('/api/auth/me', (req, res) => {
    res.json({ user: resolveWorkbenchSessionUser(req, deps.store) });
  });
}
