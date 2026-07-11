import { useEffect, useMemo, useRef, useState } from 'react';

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
  onCreateWorkspace: (title: string) => Promise<void> | void;
  onOpenWorkspace: (workspaceId: string) => void;
  onOpenUserCenter: () => void;
  onDeleteWorkspace?: (workspaceId: string) => Promise<void>;
  onRenameWorkspace?: (workspaceId: string, title: string) => Promise<void> | void;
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
  onOpenUserCenter,
  onDeleteWorkspace,
  onRenameWorkspace,
}: Props) {
  const [scope, setScope] = useState<'mine' | 'team'>('mine');
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [workspaceName, setWorkspaceName] = useState('');
  const [isCreating, setIsCreating] = useState(false);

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

  const handleOpenCreateDialog = () => {
    setShowCreateDialog(true);
    setWorkspaceName('');
  };

  const handleCloseCreateDialog = () => {
    setShowCreateDialog(false);
    setWorkspaceName('');
  };

  const handleCreateWorkspace = async () => {
    const trimmedName = workspaceName.trim();
    if (!trimmedName) return;

    setIsCreating(true);
    try {
      await onCreateWorkspace(trimmedName);
      handleCloseCreateDialog();
    } finally {
      setIsCreating(false);
    }
  };

  const canSubmit = workspaceName.trim().length > 0 && !isCreating;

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
          <button type="button" className="wb-home__primary-button" onClick={handleOpenCreateDialog}>
            <Icon name="plus" size={16} />
            <span>New workspace</span>
          </button>
        </div>
      </header>

      {showCreateDialog ? (
        <div className="wb-create-dialog-overlay" role="dialog" aria-label="New workspace">
          <div className="wb-create-dialog">
            <h2>Create a workspace</h2>
            <p className="wb-create-dialog__hint">Give your workspace a name to get started</p>

            <label className="wb-create-dialog__field">
              <span>Workspace name</span>
              <input
                type="text"
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && canSubmit) {
                    handleCreateWorkspace();
                  } else if (e.key === 'Escape') {
                    handleCloseCreateDialog();
                  }
                }}
                placeholder="My workspace"
                autoFocus
              />
            </label>

            <div className="wb-create-dialog__actions">
              <button
                type="button"
                className="wb-home__secondary-button"
                onClick={handleCloseCreateDialog}
                disabled={isCreating}
              >
                Cancel
              </button>
              <button
                type="button"
                className="wb-home__primary-button"
                onClick={handleCreateWorkspace}
                disabled={!canSubmit}
              >
                {isCreating ? 'Creating...' : 'Create'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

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
          <button type="button" onClick={handleOpenCreateDialog}>Create one</button>
        </div>
      ) : (
        <div className="wb-home__grid">
          {visibleWorkspaces.map((workspace) => (
            <WorkspaceCardRow
              key={workspace.id}
              workspace={workspace}
              teamName={isTeamWorkspaceCard(workspace) ? workspace.teamName : undefined}
              onOpen={() => onOpenWorkspace(workspace.id)}
              onDelete={onDeleteWorkspace}
              onRename={onRenameWorkspace}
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
  onRename,
  onDelete,
}: {
  workspace: WorkspaceCard;
  teamName?: string;
  onOpen: () => void;
  onRename?: (workspaceId: string, title: string) => Promise<void> | void;
  onDelete?: (workspaceId: string) => Promise<void> | void;
}) {
  const canManage = workspace.role === 'owner' && (Boolean(onRename) || Boolean(onDelete));
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState(workspace.title);
  const [saving, setSaving] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!renaming) return;
    setDraftTitle(workspace.title);
    renameInputRef.current?.focus();
    renameInputRef.current?.select();
  }, [renaming, workspace.title]);

  const handleCardKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onOpen();
    }
  };

  const handleMoreClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setMenuOpen((cur) => !cur);
  };

  const handleStartRename = () => {
    setMenuOpen(false);
    setRenaming(true);
  };

  const commitRename = async () => {
    const trimmed = draftTitle.trim();
    if (!trimmed || trimmed === workspace.title || !onRename || saving) {
      setRenaming(false);
      return;
    }
    setSaving(true);
    try {
      await onRename(workspace.id, trimmed);
      setRenaming(false);
    } catch {
      // Leave the input open so the user can correct the title; the
      // parent surfaces the error through the home error banner.
    } finally {
      setSaving(false);
    }
  };

  const handleRenameKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      void commitRename();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setRenaming(false);
    }
  };

  const handleSaveRename = (e: React.MouseEvent) => {
    e.stopPropagation();
    void commitRename();
  };

  const handleCancelRename = (e: React.MouseEvent) => {
    e.stopPropagation();
    setRenaming(false);
  };

  const handleStartDelete = () => {
    setMenuOpen(false);
    setShowDeleteConfirm(true);
  };

  const handleConfirmDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowDeleteConfirm(false);
    if (onDelete) {
      void onDelete(workspace.id);
    }
  };

  const handleCancelDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowDeleteConfirm(false);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      className="wb-workspace-card"
      onClick={renaming ? undefined : onOpen}
      onKeyDown={renaming ? undefined : handleCardKeyDown}
      aria-label={`Open workspace ${workspace.title}`}
    >
      <div className="wb-workspace-card__icon" aria-hidden>
        <Icon name={workspace.ownerKind === 'mine' ? 'home' : 'folder'} size={18} />
      </div>
      <div className="wb-workspace-card__body">
        <p className="wb-workspace-card__meta">
          {workspace.ownerKind === 'mine' ? 'Personal' : teamName ?? 'Team'}
        </p>
        {renaming ? (
          <input
            ref={renameInputRef}
            type="text"
            className="wb-workspace-card__rename-input"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onKeyDown={handleRenameKeyDown}
            onClick={(e) => e.stopPropagation()}
            disabled={saving}
            aria-label="Rename workspace"
          />
        ) : (
          <h2>{workspace.title}</h2>
        )}
        {!renaming ? (
          <>
            <p>{workspace.summary}</p>
            <p className="wb-workspace-card__meta">{workspace.projectCount} project{workspace.projectCount === 1 ? '' : 's'}</p>
          </>
        ) : null}
      </div>
      <div className="wb-workspace-card__actions">
        {renaming ? (
          <>
            <button
              type="button"
              className="wb-home__secondary-button wb-workspace-card__action-button"
              onClick={handleCancelRename}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="button"
              className="wb-home__primary-button wb-workspace-card__action-button"
              onClick={handleSaveRename}
              disabled={saving || draftTitle.trim().length === 0}
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </>
        ) : showDeleteConfirm ? (
          <>
            <button
              type="button"
              className="wb-workspace-card__delete-confirm"
              onClick={handleCancelDelete}
              aria-label="Cancel"
            >
              <Icon name="close" size={14} />
            </button>
            <button
              type="button"
              className="wb-workspace-card__delete-confirm wb-workspace-card__delete-confirm--danger"
              onClick={handleConfirmDelete}
              aria-label="Delete"
            >
              <Icon name="trash" size={14} />
            </button>
          </>
        ) : canManage ? (
          <div className="wb-workspace-card__menu-anchor" ref={menuRef}>
            <button
              type="button"
              className="wb-workspace-card__more"
              onClick={handleMoreClick}
              aria-label={`More actions for workspace ${workspace.title}`}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              <Icon name="more-horizontal" size={14} />
            </button>
            {menuOpen ? (
              <div className="wb-workspace-card__menu" role="menu" onClick={(e) => e.stopPropagation()}>
                {onRename ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="wb-workspace-card__menu-item"
                    onClick={handleStartRename}
                  >
                    <Icon name="pencil" size={12} />
                    <span>Rename</span>
                  </button>
                ) : null}
                {onDelete ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="wb-workspace-card__menu-item wb-workspace-card__menu-item--danger"
                    onClick={handleStartDelete}
                  >
                    <Icon name="trash" size={12} />
                    <span>Delete</span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
        {!renaming && !showDeleteConfirm ? (
          <div className="wb-workspace-card__open" aria-hidden>
            <Icon name="chevron-right" size={16} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
