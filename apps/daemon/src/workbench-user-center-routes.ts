import type { Express } from 'express';
import type { UserCenterResponse, WorkspaceCard } from '@open-design/contracts';
import { requireWorkbenchAuth, resolveWorkbenchSessionUser } from './workbench-auth-routes.js';
import type { WorkbenchAuthStore } from './workbench-auth-store.js';
import type { WorkbenchWorkspaceStore } from './workbench-workspace-store.js';

export interface RegisterWorkbenchUserCenterRoutesDeps {
  authStore: WorkbenchAuthStore;
  workspaceStore: WorkbenchWorkspaceStore;
}

export function registerWorkbenchUserCenterRoutes(
  app: Express,
  deps: RegisterWorkbenchUserCenterRoutesDeps,
) {
  app.get('/api/user-center', requireWorkbenchAuth(deps.authStore), (req, res) => {
    const user = resolveWorkbenchSessionUser(req, deps.authStore);
    if (!user) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    const home = deps.workspaceStore.listWorkspaceHome(user.id);
    const workspaces: WorkspaceCard[] = [
      ...home.mine,
      ...home.teams.flatMap((team) => team.workspaces),
    ];
    const body: UserCenterResponse = { user, workspaces };
    res.json(body);
  });
}
