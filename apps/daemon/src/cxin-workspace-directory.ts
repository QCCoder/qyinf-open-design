import type Database from 'better-sqlite3';
import type { CxinHomeResponse, CxinWorkspaceCard } from '@open-design/contracts';
import { listProjects } from './db.js';
import type { CxinAuthStore } from './cxin-auth-store.js';

type SqliteDb = Database.Database;

export interface BuildCxinHomeDeps {
  db: SqliteDb;
  store: CxinAuthStore;
}

function toWorkspaceCard(
  project: { id: string; name: string; pendingPrompt?: string | null },
  ownerKind: 'mine' | 'team',
  teamId: string | null,
): CxinWorkspaceCard {
  const summary =
    typeof project.pendingPrompt === 'string' && project.pendingPrompt.trim().length > 0
      ? project.pendingPrompt
      : 'OD imported workspace';
  return {
    id: `ws-${project.id}`,
    title: project.name,
    summary,
    ownerKind,
    teamId,
    projectId: project.id,
  };
}

export function buildCxinHomeResponse(
  userId: string,
  deps: BuildCxinHomeDeps,
): CxinHomeResponse {
  const projects = listProjects(deps.db);
  const mine: CxinWorkspaceCard[] = [];
  const teams = deps.store.listTeamsForUser(userId).map((team) => ({
    id: team.id,
    name: team.name,
    role: team.role,
    workspaces: [] as CxinWorkspaceCard[],
  }));
  const teamIndex = new Map(teams.map((team) => [team.id, team]));

  for (const project of projects) {
    const ownerKind = deps.store.projectOwnerKind(project.id, userId);
    const teamId = deps.store.projectTeamId(project.id);
    if (ownerKind === 'team' && teamId && teamIndex.has(teamId)) {
      teamIndex.get(teamId)!.workspaces.push(toWorkspaceCard(project, 'team', teamId));
      continue;
    }
    mine.push(toWorkspaceCard(project, 'mine', null));
  }

  return { mine, teams };
}
