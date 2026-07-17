// CXIN Loop — Workspace detail shell (native OD section).
//
// Rendered inside EntryShell's content area, so it shares the left nav rail +
// topbar. URL-driven: the `view` prop is the active tab (overview | backlog |
// skills | repos) and switching a tab calls `navigate({ kind: 'workspace' })`.
// The overview tab renders aggregate counts from `/api/workspaces/:id/overview`
// plus next-step cards and the imported-resource summary; the other tabs
// delegate to BacklogView / SkillsView / ReposView.
//
// Styling uses the same global, token-backed classes as the native OD sections
// (Home/Projects/Tasks) — no CSS Module.

import { useEffect, useState, type CSSProperties } from 'react';

import { Button } from '@open-design/components';
import type { WorkspaceOverviewResponse } from '@open-design/contracts';

import { useT } from '../../i18n';
import type { Dict } from '../../i18n/types';
import { navigate } from '../../router';
import { fetchOverview } from '../../providers/loop';
import BacklogView from './BacklogView';
import SkillsView from './SkillsView';
import ReposView from './ReposView';

type WorkspaceViewKind = 'overview' | 'backlog' | 'skills' | 'repos';

export type { WorkspaceViewKind };

interface Props {
  workspaceId: string;
  view: WorkspaceViewKind;
  /** Whether a runtime (Local CLI agent or BYOK) is already configured.
   *  Drives the "Configure runtime" next-step card highlight. */
  runtimeConfigured?: boolean;
}

const TABS: ReadonlyArray<{ key: WorkspaceViewKind; label: keyof Dict }> = [
  { key: 'overview', label: 'loop.workspace.tab.overview' },
  { key: 'backlog', label: 'loop.workspace.tab.backlog' },
  { key: 'skills', label: 'loop.workspace.tab.skills' },
  { key: 'repos', label: 'loop.workspace.tab.repos' },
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

export function WorkspaceView({ workspaceId, view, runtimeConfigured = false }: Props) {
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
            {t(tab.label)}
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
                title={t('loop.overview.next.runtime.title')}
                body={t('loop.overview.next.runtime.body')}
                active={!runtimeConfigured}
                onClick={() => {
                  // Runtime config lives in Settings; v1 surfaces this as a
                  // highlighted hint. A dedicated workspace runtime tab is a
                  // follow-up.
                }}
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
