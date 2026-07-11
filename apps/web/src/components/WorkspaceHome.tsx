import { useMemo, useState } from 'react';

import type {
  SessionUser,
  WorkspaceCard,
  WorkspaceHomeResponse,
} from '@open-design/contracts';
import { Icon } from './Icon';

interface Props {
  user: SessionUser;
  home: WorkspaceHomeResponse | null;
  loading?: boolean;
  error?: string | null;
  onRefresh: () => Promise<void> | void;
  onCreateWorkspace: () => void;
  onOpenWorkspace: (workspaceId: string) => void;
  onLogout: () => Promise<void> | void;
  onOpenUserCenter: () => void;
}

type TeamWorkspaceCard = WorkspaceCard & {
  teamName: string;
  teamRole: 'owner' | 'member';
};

function isTeamWorkspaceCard(
  workspace: WorkspaceCard | TeamWorkspaceCard,
): workspace is TeamWorkspaceCard {
  return 'teamName' in workspace && typeof workspace.teamName === 'string';
}

export function WorkspaceHome({
  user,
  home,
  loading = false,
  error = null,
  onRefresh,
  onCreateWorkspace,
  onOpenWorkspace,
  onLogout,
  onOpenUserCenter,
}: Props) {
  const [scope, setScope] = useState<'mine' | 'team'>('mine');
  const mine = home?.mine ?? [];
  const teamWorkspaces = useMemo<TeamWorkspaceCard[]>(
    () => (home?.teams ?? []).flatMap((team) =>
      team.workspaces.map((workspace) => ({
        ...workspace,
        teamName: team.name,
        teamRole: team.role,
      })),
    ),
    [home?.teams],
  );
  const visibleWorkspaces = scope === 'mine' ? mine : teamWorkspaces;

  return (
    <section className="wb-home" aria-labelledby="wb-home-title">
      <header className="wb-home__header">
        <div>
          <button type="button" className="wb-home__account" onClick={onOpenUserCenter}>
            <span className="wb-home__account-avatar" aria-hidden>
              {user.displayName.slice(0, 1).toUpperCase()}
            </span>
            <span className="wb-home__eyebrow">Signed in as {user.displayName}</span>
          </button>
          <h1 id="wb-home-title">Workspaces</h1>
        </div>
        <div className="wb-home__actions">
          <button type="button" className="wb-home__icon-button" onClick={onRefresh} aria-label="Refresh workspaces">
            <Icon name="refresh" size={16} />
          </button>
          <button type="button" className="wb-home__secondary-button" onClick={onLogout}>
            Sign out
          </button>
          <button type="button" className="wb-home__primary-button" onClick={onCreateWorkspace}>
            <Icon name="plus" size={16} />
            <span>New workspace</span>
          </button>
        </div>
      </header>

      <div className="wb-home__switch" role="tablist" aria-label="Workspace owner">
        <button
          type="button"
          role="tab"
          aria-selected={scope === 'mine'}
          className={scope === 'mine' ? 'is-selected' : ''}
          onClick={() => setScope('mine')}
        >
          Mine
          <span>{mine.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={scope === 'team'}
          className={scope === 'team' ? 'is-selected' : ''}
          onClick={() => setScope('team')}
        >
          Team
          <span>{teamWorkspaces.length}</span>
        </button>
      </div>

      {loading ? (
        <div className="wb-home__state" role="status">
          <Icon name="spinner" size={16} className="icon-spin" />
          <span>Loading workspaces</span>
        </div>
      ) : error ? (
        <div className="wb-home__state wb-home__state--error" role="alert">
          <Icon name="alert-triangle" size={16} />
          <span>{error}</span>
        </div>
      ) : visibleWorkspaces.length === 0 ? (
        <div className="wb-home__empty">
          <Icon name={scope === 'mine' ? 'home' : 'folder'} size={20} />
          <strong>No {scope === 'mine' ? 'personal' : 'team'} workspaces yet</strong>
          <button type="button" onClick={onCreateWorkspace}>Create one</button>
        </div>
      ) : (
        <div className="wb-home__grid">
          {visibleWorkspaces.map((workspace) => (
            <WorkspaceCardRow
              key={workspace.id}
              workspace={workspace}
              teamName={isTeamWorkspaceCard(workspace) ? workspace.teamName : undefined}
              onOpen={() => onOpenWorkspace(workspace.id)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function WorkspaceCardRow({
  workspace,
  teamName,
  onOpen,
}: {
  workspace: WorkspaceCard;
  teamName?: string;
  onOpen: () => void;
}) {
  return (
    <article className="wb-workspace-card">
      <div className="wb-workspace-card__icon" aria-hidden>
        <Icon name={workspace.ownerKind === 'mine' ? 'home' : 'folder'} size={18} />
      </div>
      <div className="wb-workspace-card__body">
        <p className="wb-workspace-card__meta">
          {workspace.ownerKind === 'mine' ? 'Personal' : teamName ?? 'Team'}
        </p>
        <h2>{workspace.title}</h2>
        <p>{workspace.summary}</p>
        <p className="wb-workspace-card__meta">{workspace.projectCount} project{workspace.projectCount === 1 ? '' : 's'}</p>
      </div>
      <button
        type="button"
        className="wb-workspace-card__open"
        onClick={onOpen}
        aria-label={`Open ${workspace.title}`}
      >
        <Icon name="chevron-right" size={16} />
      </button>
    </article>
  );
}
