// CXIN Loop — Workspace detail shell (native OD section).
//
// Rendered inside EntryShell's content area, so it shares the left nav rail +
// topbar. URL-driven: the `view` prop is the active workspace view and
// switching a tab calls `navigate({ kind: 'workspace' })`.
// The overview tab renders aggregate counts from `/api/workspaces/:id/overview`
// plus next-step cards and the imported-resource summary; the other tabs
// delegate to focused workspace panels. Global capability catalogs such as
// Skills, Plugins, and Design Systems belong in Library / Settings; workspace
// routes for those types are only scoped binding views, not primary tabs.
//
// Styling uses the same global, token-backed classes as the native OD sections
// (Home/Projects/Tasks) — no CSS Module.

import { useEffect, useState, type CSSProperties } from 'react';

import { Button } from '@open-design/components';
import type { WorkspaceOverviewResponse } from '@open-design/contracts';

import { useT } from '../../i18n';
import { navigate } from '../../router';
import { fetchOverview } from '../../providers/loop';
import { listProjects } from '../../state/projects';
import type { Project } from '../../types';
import BacklogView from './BacklogView';
import SkillsView from './SkillsView';
import ReposView from './ReposView';

type WorkspaceViewKind =
  | 'overview'
  | 'chat'
  | 'projects'
  | 'artifacts'
  | 'design-systems'
  | 'skills'
  | 'plugins'
  | 'backlog'
  | 'repos'
  | 'automations';

export type { WorkspaceViewKind };

interface Props {
  workspaceId: string;
  view: WorkspaceViewKind;
}

const TABS: ReadonlyArray<{ key: WorkspaceViewKind; label: string }> = [
  { key: 'overview', label: 'Overview' },
  { key: 'chat', label: 'Chat' },
  { key: 'projects', label: 'Projects' },
  { key: 'artifacts', label: 'Artifacts' },
  { key: 'backlog', label: 'Backlog' },
  { key: 'repos', label: 'Repos' },
  { key: 'automations', label: 'Automations' },
];

// Normalize the overview so a daemon that predates the unified-resource
// change (no `resources` / `resourceCounts` in the response) doesn't crash
// the Overview — the cards and summary simply render against empty defaults.
function normalizeOverview(
  res: WorkspaceOverviewResponse | null,
): WorkspaceOverviewResponse | null {
  if (!res) return null;
  return {
    ...res,
    resources: res.resources ?? [],
    resourceCounts: res.resourceCounts ?? {},
  };
}

export function WorkspaceView({ workspaceId, view }: Props) {
  const t = useT();

  const [overview, setOverview] = useState<WorkspaceOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // Refetch whenever the workspace changes (tab switches within the same
  // workspace reuse the cached overview).
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    fetchOverview(workspaceId)
      .then((res) => {
        if (!cancelled) {
          setOverview(normalizeOverview(res));
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  function switchTab(tab: WorkspaceViewKind) {
    if (tab === view) return;
    navigate({ kind: 'workspace', workspaceId, view: tab });
  }

  function retry() {
    setLoading(true);
    setError(false);
    fetchOverview(workspaceId)
      .then((res) => {
        setOverview(normalizeOverview(res));
        setLoading(false);
      })
      .catch(() => {
        setError(true);
        setLoading(false);
      });
  }

  const workspaceName = overview?.workspace.name ?? workspaceId;

  return (
    <section className="entry-section">
      <header className="entry-section__head">
        <h1 className="entry-section__title">{workspaceName}</h1>
      </header>

      <nav className="subtab-pill" aria-label={t('loop.workspace.tab.overview')}>
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={tab.key === view ? 'active' : undefined}
            aria-current={tab.key === view ? 'page' : undefined}
            onClick={() => switchTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {view === 'overview' ? (
        loading ? (
          <div className="tab-empty">{t('loop.common.loading')}</div>
        ) : error ? (
          <div className="tab-empty">
            <span>{t('loop.common.error')}</span>{' '}
            <Button variant="primary" onClick={retry}>
              {t('loop.common.retry')}
            </Button>
          </div>
        ) : overview ? (
          <>
            <div className="automations-metrics">
              <Stat value={overview.backlog.total} label={t('loop.workspace.overview.backlogTotal')} />
              <Stat value={overview.pendingReviews} label={t('loop.workspace.overview.pendingReviews')} />
              <Stat value={overview.installations} label={t('loop.workspace.overview.installations')} />
              <Stat value={overview.repos} label={t('loop.workspace.overview.repos')} />
            </div>

            <div className="design-grid" aria-label={t('loop.workspace.tab.overview')}>
              <NextStepCard
                title={t('loop.overview.next.import.title')}
                body={t('loop.overview.next.import.body')}
                active={overview.resources.length === 0}
                onClick={() => switchTab('repos')}
              />
              <NextStepCard
                title={t('loop.overview.next.backlog.title')}
                body={t('loop.overview.next.backlog.body')}
                active={(overview.resourceCounts['code'] ?? 0) > 0}
                onClick={() => switchTab('backlog')}
              />
              <NextStepCard
                title={t('loop.overview.next.native.title')}
                body={t('loop.overview.next.native.body')}
                active={
                  (overview.resourceCounts['design_brand'] ?? 0) > 0 ||
                  (overview.resourceCounts['other'] ?? 0) > 0
                }
                onClick={() => navigate({ kind: 'home', view: 'design-systems' })}
              />
            </div>

            <section className="automations-saved">
              <div className="automations-section-head">
                <span className="automations-section__label">{t('loop.overview.resources.title')}</span>
              </div>
              {overview.resources.length === 0 ? (
                <div className="tab-empty">{t('loop.overview.resources.empty')}</div>
              ) : (
                <ul className="automations-saved__list">
                  {overview.resources.map((resource) => (
                    <li key={resource.id} className="automation-row">
                      <div className="automation-row__main">
                        <div className="automation-row__content">
                          <p className="automation-row__title">{resource.displayName ?? resource.sourceRef}</p>
                        </div>
                      </div>
                      <div className="automation-row__meta">
                        <span>{resource.purpose}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        ) : (
          <div className="tab-empty">{t('loop.workspace.overview.empty')}</div>
        )
      ) : view === 'chat' ? (
        <WorkspacePlaceholderPanel
          title="Chat"
          body="Start from any project in this workspace. Workspace-level chat will appear here as the experience fills in."
        />
      ) : view === 'projects' ? (
        <WorkspaceProjectsPanel workspaceId={workspaceId} />
      ) : view === 'artifacts' ? (
        <WorkspacePlaceholderPanel
          title="Artifacts"
          body="Artifacts created in this workspace will be collected here."
        />
      ) : view === 'design-systems' ? (
        <WorkspaceJsonPanel title="Design Systems" url={`/api/workspaces/${encodeURIComponent(workspaceId)}/design-systems`} />
      ) : view === 'plugins' ? (
        <WorkspaceJsonPanel title="Plugins" url={`/api/workspaces/${encodeURIComponent(workspaceId)}/plugins`} />
      ) : view === 'automations' ? (
        <WorkspacePlaceholderPanel
          title="Automations"
          body="Automations for this workspace will be managed here."
        />
      ) : view === 'backlog' ? (
        <BacklogView workspaceId={workspaceId} />
      ) : view === 'skills' ? (
        <SkillsView workspaceId={workspaceId} />
      ) : (
        <ReposView workspaceId={workspaceId} />
      )}
    </section>
  );
}

function WorkspaceProjectsPanel({ workspaceId }: { workspaceId: string }) {
  const t = useT();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    listProjects({ workspaceId, throwOnError: true })
      .then((list) => {
        if (cancelled) return;
        setProjects([...list].sort((a, b) => b.updatedAt - a.updatedAt));
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  function openProject(projectId: string) {
    navigate({
      kind: 'workspace-project',
      workspaceId,
      projectId,
      conversationId: null,
      fileName: null,
    });
  }

  return (
    <section className="automations-saved">
      <div className="automations-section-head">
        <span className="automations-section__label">{t('entry.navProjects')}</span>
      </div>
      {loading ? (
        <div className="tab-empty">{t('loop.common.loading')}</div>
      ) : error ? (
        <div className="tab-empty">{t('loop.common.error')}</div>
      ) : projects.length === 0 ? (
        <div className="tab-empty">{t('designs.emptyNoProjects')}</div>
      ) : (
        <ul className="automations-saved__list">
          {projects.map((project) => (
            <li key={project.id} className="automation-row">
              <button
                type="button"
                className="automation-row__main"
                onClick={() => openProject(project.id)}
              >
                <span className="automation-row__icon" aria-hidden>
                  ✦
                </span>
                <span className="automation-row__content">
                  <span className="automation-row__title">{project.name}</span>
                  <span className="automation-row__meta">
                    {relativeTime(project.updatedAt, t)}
                  </span>
                </span>
              </button>
              <div className="automation-row__actions">
                <Button variant="ghost" onClick={() => openProject(project.id)}>
                  {t('brandDetail.openProject')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function WorkspacePlaceholderPanel({ title, body }: { title: string; body: string }) {
  return (
    <section className="automations-saved">
      <div className="automations-section-head">
        <span className="automations-section__label">{title}</span>
      </div>
      <div className="tab-empty">{body}</div>
    </section>
  );
}

function relativeTime(ts: number, t: ReturnType<typeof useT>): string {
  const diff = Date.now() - ts;
  const min = 60_000;
  const hr = 60 * min;
  const day = 24 * hr;
  if (diff < min) return t('common.justNow');
  if (diff < hr) return t('common.minutesAgo', { n: Math.floor(diff / min) });
  if (diff < day) return t('common.hoursAgo', { n: Math.floor(diff / hr) });
  if (diff < 7 * day) return t('common.daysAgo', { n: Math.floor(diff / day) });
  return new Date(ts).toLocaleDateString();
}

function WorkspaceJsonPanel({ title, url }: { title: string; url: string }) {
  const t = useT();
  const [data, setData] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(url)
      .then(async (resp) => {
        if (!resp.ok) throw new Error(`${resp.status}`);
        return resp.json() as Promise<unknown>;
      })
      .then((json) => {
        if (!cancelled) setData(json);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  return (
    <section className="automations-saved">
      <div className="automations-section-head">
        <span className="automations-section__label">{title}</span>
      </div>
      {loading ? (
        <div className="tab-empty">{t('loop.common.loading')}</div>
      ) : error ? (
        <div className="tab-empty">{error}</div>
      ) : (
        <pre className="tab-empty" style={{ textAlign: 'left', whiteSpace: 'pre-wrap' }}>
          {JSON.stringify(data, null, 2)}
        </pre>
      )}
    </section>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="automations-metric">
      <span className="automations-metric__value">{value}</span>
      <span className="automations-metric__label">{label}</span>
    </div>
  );
}

const ACTIVE_CARD_STYLE: CSSProperties = {
  borderColor: 'var(--accent)',
  boxShadow: '0 0 0 2px var(--accent-tint)',
};

function NextStepCard({
  title,
  body,
  active,
  onClick,
}: {
  title: string;
  body: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="design-card"
      data-active={active ? 'true' : 'false'}
      style={active ? ACTIVE_CARD_STYLE : undefined}
      onClick={onClick}
    >
      <span className="design-card-name">{title}</span>
      <span className="design-card-meta">{body}</span>
    </button>
  );
}
