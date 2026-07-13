// CXIN Loop — Workspace detail shell.
//
// URL-driven: the `view` prop is the active tab (overview | backlog | skills |
// repos) and switching a tab calls `navigate({ kind: 'workspace', ... })` so
// the URL, back/forward, and deep links all stay in sync. The overview tab
// renders the aggregate counts from `/api/workspaces/:id/overview`; the other
// tabs delegate to BacklogView / SkillsView / ReposView (Tasks 4-5 replace
// the stubs).

import { useEffect, useState } from 'react';

import { Button } from '@open-design/components';
import type { WorkspaceOverviewResponse } from '@open-design/contracts';

import { useT } from '../../i18n';
import type { Dict } from '../../i18n/types';
import { navigate } from '../../router';
import { fetchOverview } from '../../providers/loop';
import BacklogView from './BacklogView';
import SkillsView from './SkillsView';
import ReposView from './ReposView';
import styles from './WorkspaceView.module.css';

type WorkspaceViewKind = 'overview' | 'backlog' | 'skills' | 'repos';

interface Props {
  workspaceId: string;
  view: WorkspaceViewKind;
}

const TABS: ReadonlyArray<{ key: WorkspaceViewKind; label: keyof Dict }> = [
  { key: 'overview', label: 'loop.workspace.tab.overview' },
  { key: 'backlog', label: 'loop.workspace.tab.backlog' },
  { key: 'skills', label: 'loop.workspace.tab.skills' },
  { key: 'repos', label: 'loop.workspace.tab.repos' },
];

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
          setOverview(res);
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
        setOverview(res);
        setLoading(false);
      })
      .catch(() => {
        setError(true);
        setLoading(false);
      });
  }

  const workspaceName = overview?.workspace.name ?? workspaceId;

  return (
    <section className={styles.root}>
      <div className={styles.topbar}>
        <button
          type="button"
          className={styles.backLink}
          onClick={() => navigate({ kind: 'workspaces' })}
        >
          ← {t('loop.common.back')}
        </button>
        <h1 className={styles.title}>{workspaceName}</h1>
      </div>

      <nav className={styles.tabs} aria-label={t('loop.workspace.tab.overview')}>
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={`${styles.tab} ${tab.key === view ? styles.tabActive : ''}`}
            aria-current={tab.key === view ? 'page' : undefined}
            onClick={() => switchTab(tab.key)}
          >
            {t(tab.label)}
          </button>
        ))}
      </nav>

      {view === 'overview' ? (
        loading ? (
          <div className={styles.state}>{t('loop.common.loading')}</div>
        ) : error ? (
          <div className={styles.state}>
            <div className={styles.stateRow}>
              <span>{t('loop.common.error')}</span>
              <Button variant="primary" onClick={retry}>
                {t('loop.common.retry')}
              </Button>
            </div>
          </div>
        ) : overview ? (
          <div className={styles.overview}>
            <Stat value={overview.backlog.total} label={t('loop.workspace.overview.backlogTotal')} />
            <Stat value={overview.pendingReviews} label={t('loop.workspace.overview.pendingReviews')} />
            <Stat value={overview.installations} label={t('loop.workspace.overview.installations')} />
            <Stat value={overview.repos} label={t('loop.workspace.overview.repos')} />
          </div>
        ) : (
          <div className={styles.overviewEmpty}>{t('loop.workspace.overview.empty')}</div>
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
    <div className={styles.stat}>
      <span className={styles.statValue}>{value}</span>
      <span className={styles.statLabel}>{label}</span>
    </div>
  );
}
