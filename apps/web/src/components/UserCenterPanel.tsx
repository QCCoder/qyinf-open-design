import type { SessionUser, WorkspaceCard } from '@open-design/contracts';
import { Icon } from './Icon';

interface Props {
  user: SessionUser;
  workspaces: WorkspaceCard[];
  onSignOut: () => void;
  onClose?: () => void;
}

function initials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  return trimmed.slice(0, 1).toUpperCase();
}

export function UserCenterPanel({ user, workspaces, onSignOut, onClose }: Props) {
  return (
    <section className="wb-user-center" aria-labelledby="wb-user-center-title">
      <header className="wb-user-center__header">
        <h2 id="wb-user-center-title">Account</h2>
        {onClose ? (
          <button
            type="button"
            className="wb-user-center__close"
            onClick={onClose}
            aria-label="Close user center"
          >
            <Icon name="close" size={16} />
          </button>
        ) : null}
      </header>

      <div className="wb-user-center__identity">
        <span className="wb-user-center__avatar" aria-hidden>{initials(user.displayName)}</span>
        <div className="wb-user-center__identity-text">
          <p className="wb-user-center__name">{user.displayName}</p>
          <p className="wb-user-center__email">{user.email}</p>
        </div>
      </div>

      <div className="wb-user-center__section">
        <h3>Workspaces</h3>
        {workspaces.length === 0 ? (
          <p className="wb-user-center__empty">No workspaces yet</p>
        ) : (
          <ul className="wb-user-center__list">
            {workspaces.map((workspace) => (
              <li key={workspace.id}>
                <Icon name={workspace.ownerKind === 'mine' ? 'home' : 'folder'} size={14} />
                <span>{workspace.title}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <button type="button" className="wb-user-center__signout" onClick={onSignOut}>
        Sign out
      </button>
    </section>
  );
}
