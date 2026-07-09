import type Database from 'better-sqlite3';
import type { Express } from 'express';
import type { CxinAuthStore } from './cxin-auth-store.js';
import { requireCxinAuth, resolveCxinSessionUser } from './cxin-auth-routes.js';
import { buildCxinHomeResponse } from './cxin-workspace-directory.js';

type SqliteDb = Database.Database;

export interface RegisterCxinHomeRoutesDeps {
  db: SqliteDb;
  store: CxinAuthStore;
}

export function registerCxinHomeRoutes(app: Express, deps: RegisterCxinHomeRoutesDeps) {
  app.get('/api/cxin/home', requireCxinAuth(deps.store), (req, res) => {
    const user = resolveCxinSessionUser(req, deps.store);
    if (!user) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    res.json(buildCxinHomeResponse(user.id, deps));
  });

  app.post('/api/cxin/teams/:teamId/invites', requireCxinAuth(deps.store), (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body as Record<string, unknown> : {};
    const email = typeof body.email === 'string' ? body.email : '';
    const teamId = typeof req.params.teamId === 'string' ? req.params.teamId : '';
    if (!teamId) {
      res.status(400).json({ error: 'team_id_required' });
      return;
    }
    if (!email.trim()) {
      res.status(400).json({ error: 'email_required' });
      return;
    }
    const invite = deps.store.createInvite(teamId, email);
    if (!invite) {
      res.status(404).json({ error: 'team_not_found' });
      return;
    }
    res.json({ invite });
  });

  app.post('/api/cxin/invites/accept', requireCxinAuth(deps.store), (req, res) => {
    const user = resolveCxinSessionUser(req, deps.store);
    const body = req.body && typeof req.body === 'object' ? req.body as Record<string, unknown> : {};
    const token = typeof body.token === 'string' ? body.token : '';
    if (!user) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    if (!token.trim()) {
      res.status(400).json({ error: 'token_required' });
      return;
    }
    const invite = deps.store.acceptInvite(token, user.id);
    if (!invite) {
      res.status(404).json({ error: 'invite_not_found' });
      return;
    }
    res.json({ invite });
  });
}
