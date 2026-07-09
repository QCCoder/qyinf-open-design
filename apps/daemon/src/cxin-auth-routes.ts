import type { Express, Request, RequestHandler } from 'express';
import type { CxinSessionUser } from '@open-design/contracts';
import type { CxinAuthStore } from './cxin-auth-store.js';

export interface RegisterCxinAuthRoutesDeps {
  store: CxinAuthStore;
}

export function resolveCxinSessionUser(
  req: Request,
  store: CxinAuthStore,
): CxinSessionUser | null {
  const userId = req.session?.cxinUserId;
  return typeof userId === 'string' ? store.getUser(userId) : null;
}

export function requireCxinAuth(store: CxinAuthStore): RequestHandler {
  return (req, res, next) => {
    const user = resolveCxinSessionUser(req, store);
    if (!user) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    next();
  };
}

export function registerCxinAuthRoutes(app: Express, deps: RegisterCxinAuthRoutesDeps) {
  app.post('/api/cxin/auth/login', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body as Record<string, unknown> : {};
    const email = typeof body.email === 'string' ? body.email : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const user = deps.store.authenticate(email, password);
    if (!user) {
      res.status(401).json({ error: 'invalid_credentials' });
      return;
    }
    req.session.cxinUserId = user.id;
    res.json({ user });
  });

  app.post('/api/cxin/auth/logout', (req, res) => {
    req.session.destroy(() => res.json({ ok: true }));
  });

  app.get('/api/cxin/auth/me', (req, res) => {
    res.json({ user: resolveCxinSessionUser(req, deps.store) });
  });
}
