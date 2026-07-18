// CXIN Loop — Workspaces catalog.
//
// Lists every workspace backed by `/api/workspaces`, with an inline create
// form (name → `createWorkspace` → refetch) and click-through navigation to
// the workspace detail (`navigate({ kind: 'workspace', ... })`). Mirrors the
// OD `useState` + `useEffect` pattern (no SWR); failures fall back to an
// error state with a retry button so the user is never stuck on a spinner.

import { useEffect, useState } from 'react';

import { Button, Input } from '@open-design/components';
import type { Workspace } from '@open-design/contracts';

import { useT } from '../../i18n';
import { navigate } from '../../router';
import { createWorkspace, fetchWorkspaces } from '../../providers/loop';
import styles from './WorkspacesView.module.css';

// The contract stamps `createdAt` as Unix milliseconds; render it through the
// browser locale so the catalog stays readable without a dedicated i18n key.
function formatCreatedAt(ms: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

export function WorkspacesView() {
  const t = useT();

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    fetchWorkspaces()
      .then((list) => {
        if (!cancelled) {
          setWorkspaces(list);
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
  }, []);

  async function handleCreate() {
    const trimmed = name.trim();
    if (!trimmed || creating) return;
    setCreating(true);
    try {
      const created = await createWorkspace(trimmed);
      if (created) {
        // Refetch so ordering / server-stamped fields stay authoritative.
        const list = await fetchWorkspaces();
        setWorkspaces(list);
        setName('');
      }
    } finally {
      setCreating(false);
    }
  }

  function openWorkspace(workspaceId: string) {
    navigate({ kind: 'workspace', workspaceId, view: 'overview' });
  }

  function retry() {
    setLoading(true);
    setError(false);
    fetchWorkspaces()
      .then((list) => {
        setWorkspaces(list);
        setLoading(false);
      })
      .catch(() => {
        setError(true);
        setLoading(false);
      });
  }

  return (
    <section className={styles.root}>
      <header className={styles.header}>
        <div className={styles.headerRow}>
          <h1 className={styles.title}>{t('loop.workspaces.title')}</h1>
          {!loading && !error ? (
            <span className={styles.countBadge}>{workspaces.length}</span>
          ) : null}
        </div>
      </header>

      <div className={styles.createPanel}>
        <form
          className={styles.createForm}
          onSubmit={(e) => {
            e.preventDefault();
            void handleCreate();
          }}
        >
          <Input
            aria-label={t('loop.workspaces.name')}
            placeholder={t('loop.workspaces.namePlaceholder')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={creating}
            autoComplete="off"
          />
          <Button
            variant="primary"
            onClick={() => void handleCreate()}
            disabled={creating || name.trim().length === 0}
          >
            {t('loop.workspaces.createAction')}
          </Button>
        </form>
      </div>

      {loading ? (
        <div className={styles.state}>
          <span className={styles.stateTitle}>{t('loop.common.loading')}</span>
        </div>
      ) : error ? (
        <div className={styles.state}>
          <span className={styles.stateTitle}>{t('loop.common.error')}</span>
          <Button variant="primary" onClick={retry}>
            {t('loop.common.retry')}
          </Button>
        </div>
      ) : workspaces.length === 0 ? (
        <div className={styles.state}>
          <span className={styles.stateTitle}>{t('loop.workspaces.empty')}</span>
        </div>
      ) : (
        <ul className={styles.list}>
          {workspaces.map((w) => (
            <li key={w.id}>
              <button
                type="button"
                className={styles.row}
                onClick={() => openWorkspace(w.id)}
              >
                <span className={styles.rowMain}>
                  <span className={styles.rowIcon} aria-hidden>
                    W
                  </span>
                  <span className={styles.rowCopy}>
                    <span className={styles.rowName}>{w.name}</span>
                    <span className={styles.rowMeta}>{formatCreatedAt(w.createdAt)}</span>
                  </span>
                </span>
                <span className={styles.rowAction} aria-hidden>
                  →
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
