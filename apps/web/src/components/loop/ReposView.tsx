// CXIN Loop — Workspace Repos view.
//
// Backed by /api/workspaces/:id/repos*:
//   - bind form (kind code|knowledge, source-type git|local, source-ref) →
//     `bindRepoOrError`. Constraint violations are server-enforced (notably
//     at most one knowledge repo per workspace) and surfaced via the
//     returned `{ error }` message inline under the form.
//   - repo list: kind / sourceType / sourceRef + a sync-status badge (with
//     `syncError` shown when present). Per row: Refresh (`refreshRepo`),
//     Remove (DELETE `deleteRepo`), and Browse (selects the repo for the
//     file-tree pane).
//   - file browse: `fetchRepoFiles(workspaceId, repoId, path)` rendered as a
//     clickable single-level listing; directories drill in by appending to
//     `path`, and a breadcrumb walks back up. Path containment is enforced
//     by the daemon (403 on escape); a bad drill just clears the listing.

import { useCallback, useEffect, useState } from 'react';

import { Button, Input, Select } from '@open-design/components';
import type {
  RepoBinding,
  RepoFileEntry,
  RepoKind,
  RepoSourceType,
} from '@open-design/contracts';

import { useT } from '../../i18n';
import {
  bindRepoOrError,
  deleteRepo,
  fetchRepoFiles,
  fetchRepos,
  refreshRepo,
} from '../../providers/loop';
import styles from './ReposView.module.css';

interface Props {
  workspaceId: string;
}

export default function ReposView({ workspaceId }: Props) {
  const t = useT();

  const [repos, setRepos] = useState<RepoBinding[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // Bind form.
  const [kind, setKind] = useState<RepoKind>('code');
  const [sourceType, setSourceType] = useState<RepoSourceType>('git');
  const [sourceRef, setSourceRef] = useState('');
  const [binding, setBinding] = useState(false);
  const [bindError, setBindError] = useState<string | null>(null);

  // Per-row in-flight markers.
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  // File browse state. `browsePath` is '' at the repo root; directories
  // append a segment, the breadcrumb truncates back to a depth.
  const [selectedRepoId, setSelectedRepoId] = useState<string | null>(null);
  const [browsePath, setBrowsePath] = useState('');
  const [entries, setEntries] = useState<RepoFileEntry[]>([]);
  const [entriesLoading, setEntriesLoading] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      const list = await fetchRepos(workspaceId);
      setRepos(list);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const canBind = sourceRef.trim().length > 0 && !binding;

  async function handleBind() {
    const trimmed = sourceRef.trim();
    if (!trimmed || binding) return;
    setBinding(true);
    setBindError(null);
    try {
      const res = await bindRepoOrError(workspaceId, kind, sourceType, trimmed);
      if (res.ok) {
        setSourceRef('');
        await load();
      } else {
        setBindError(res.error);
      }
    } finally {
      setBinding(false);
    }
  }

  async function handleRefresh(repo: RepoBinding) {
    if (refreshingId) return;
    setRefreshingId(repo.id);
    try {
      const next = await refreshRepo(workspaceId, repo.id);
      if (next) {
        setRepos((prev) => prev.map((r) => (r.id === next.id ? next : r)));
      }
    } finally {
      setRefreshingId(null);
    }
  }

  async function handleRemove(repo: RepoBinding) {
    if (removingId) return;
    setRemovingId(repo.id);
    try {
      const ok = await deleteRepo(workspaceId, repo.id);
      if (ok) {
        if (selectedRepoId === repo.id) {
          setSelectedRepoId(null);
          setBrowsePath('');
        }
        setRepos((prev) => prev.filter((r) => r.id !== repo.id));
      }
    } finally {
      setRemovingId(null);
    }
  }

  function selectRepo(repoId: string) {
    setSelectedRepoId(repoId);
    setBrowsePath('');
  }

  function exitBrowse() {
    setSelectedRepoId(null);
    setBrowsePath('');
    setEntries([]);
  }

  // Drill into a directory: append the segment to the current path. Root
  // path is '', so the first drill yields just the segment; deeper drills
  // join with '/'.
  function drillInto(segment: string) {
    setBrowsePath((prev) => (prev === '' ? segment : `${prev}/${segment}`));
  }

  // Breadcrumb click: truncate the path to the given depth (0 = root).
  function gotoDepth(depth: number) {
    if (depth === 0) {
      setBrowsePath('');
      return;
    }
    const segs = browsePath.split('/').filter(Boolean);
    setBrowsePath(segs.slice(0, depth).join('/'));
  }

  // Refetch the file listing whenever the selection or path changes.
  useEffect(() => {
    if (!selectedRepoId) {
      setEntries([]);
      return;
    }
    let cancelled = false;
    setEntriesLoading(true);
    fetchRepoFiles(workspaceId, selectedRepoId, browsePath || undefined)
      .then((list) => {
        if (!cancelled) setEntries(list);
      })
      .catch(() => {
        if (!cancelled) setEntries([]);
      })
      .finally(() => {
        if (!cancelled) setEntriesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, selectedRepoId, browsePath]);

  const selectedRepo = selectedRepoId
    ? repos.find((r) => r.id === selectedRepoId) ?? null
    : null;

  // --- File browse pane -------------------------------------------------
  if (selectedRepo) {
    const segs = browsePath.split('/').filter(Boolean);
    return (
      <section className={styles.root}>
        <div className={styles.browseHead}>
          <button type="button" className={styles.backLink} onClick={exitBrowse}>
            ← {t('loop.common.back')}
          </button>
          <h2 className={styles.browseTitle}>
            {t('loop.repos.files')} · {selectedRepo.sourceRef}
          </h2>
        </div>

        <nav className={styles.breadcrumb} aria-label={t('loop.repos.files')}>
          <button
            type="button"
            className={styles.crumb}
            onClick={() => gotoDepth(0)}
          >
            {t('loop.repos.root')}
          </button>
          {segs.map((seg, i) => (
            <span key={`${seg}-${i}`} className={styles.crumbItem}>
              <span className={styles.crumbSep}>/</span>
              <button
                type="button"
                className={styles.crumb}
                onClick={() => gotoDepth(i + 1)}
              >
                {seg}
              </button>
            </span>
          ))}
        </nav>

        {entriesLoading ? (
          <div className={styles.state}>{t('loop.common.loading')}</div>
        ) : entries.length === 0 ? (
          <div className={styles.state}>{t('loop.repos.none')}</div>
        ) : (
          <ul className={styles.fileList}>
            {entries.map((entry) => (
              <li key={entry.name} className={styles.fileRow}>
                {entry.type === 'dir' ? (
                  <button
                    type="button"
                    className={styles.fileEntry}
                    onClick={() => drillInto(entry.name)}
                  >
                    <span className={styles.fileIcon} aria-hidden="true">📁</span>
                    <span className={styles.fileName}>{entry.name}</span>
                  </button>
                ) : (
                  <span className={styles.fileEntryFile}>
                    <span className={styles.fileIcon} aria-hidden="true">📄</span>
                    <span className={styles.fileName}>{entry.name}</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  // --- Repo list + bind form -------------------------------------------
  return (
    <section className={styles.root}>
      <form
        className={styles.bindForm}
        onSubmit={(e) => {
          e.preventDefault();
          void handleBind();
        }}
      >
        <h2 className={styles.blockTitle}>{t('loop.repos.bind')}</h2>
        <div className={styles.bindRow}>
          <Select
            aria-label={t('loop.repos.bind')}
            className={styles.bindSelect}
            value={kind}
            onChange={(e) => setKind(e.target.value as RepoKind)}
            disabled={binding}
          >
            <option value="code">{t('loop.repos.kind.code')}</option>
            <option value="knowledge">{t('loop.repos.kind.knowledge')}</option>
          </Select>
          <Select
            aria-label={t('loop.repos.source.git')}
            className={styles.bindSelect}
            value={sourceType}
            onChange={(e) => setSourceType(e.target.value as RepoSourceType)}
            disabled={binding}
          >
            <option value="git">{t('loop.repos.source.git')}</option>
            <option value="local">{t('loop.repos.source.local')}</option>
          </Select>
          <Input
            aria-label={t('loop.repos.sourceRef')}
            className={styles.bindInput}
            placeholder={t('loop.repos.sourceRef')}
            value={sourceRef}
            onChange={(e) => {
              setSourceRef(e.target.value);
              if (bindError) setBindError(null);
            }}
            disabled={binding}
            autoComplete="off"
          />
          <Button variant="primary" type="submit" disabled={!canBind}>
            {binding ? t('loop.common.loading') : t('loop.repos.bindAction')}
          </Button>
        </div>
        {bindError ? <p className={styles.bindError}>{bindError}</p> : null}
      </form>

      {loading ? (
        <div className={styles.state}>{t('loop.common.loading')}</div>
      ) : error ? (
        <div className={styles.state}>
          <div className={styles.stateRow}>
            <span>{t('loop.common.error')}</span>
            <Button variant="primary" onClick={() => void load()}>
              {t('loop.common.retry')}
            </Button>
          </div>
        </div>
      ) : repos.length === 0 ? (
        <div className={styles.state}>{t('loop.repos.none')}</div>
      ) : (
        <ul className={styles.list}>
          {repos.map((repo) => {
            const syncTint =
              repo.syncStatus === 'ok'
                ? styles.badgeOk
                : repo.syncStatus === 'error'
                  ? styles.badgeError
                  : repo.syncStatus === 'syncing'
                    ? styles.badgeSyncing
                    : '';
            return (
            <li key={repo.id} className={styles.row}>
              <div className={styles.rowMain}>
                <p className={styles.rowSource}>{repo.sourceRef}</p>
                <div className={styles.rowMeta}>
                  <span className={styles.badge}>{t(`loop.repos.kind.${repo.kind}`)}</span>
                  <span className={styles.badge}>{t(`loop.repos.source.${repo.sourceType}`)}</span>
                  <span className={`${styles.badge} ${syncTint}`}>
                    {t(`loop.repos.sync.${repo.syncStatus}`)}
                  </span>
                </div>
                {repo.syncStatus === 'error' && repo.syncError ? (
                  <p className={styles.syncError}>{repo.syncError}</p>
                ) : null}
              </div>
              <div className={styles.rowActions}>
                <Button variant="default" onClick={() => selectRepo(repo.id)}>
                  {t('loop.repos.browse')}
                </Button>
                <Button
                  variant="default"
                  onClick={() => void handleRefresh(repo)}
                  disabled={refreshingId === repo.id}
                >
                  {refreshingId === repo.id
                    ? t('loop.repos.refreshing')
                    : t('loop.repos.refresh')}
                </Button>
                <Button
                  variant="default"
                  onClick={() => void handleRemove(repo)}
                  disabled={removingId === repo.id}
                >
                  {removingId === repo.id
                    ? t('loop.repos.removing')
                    : t('loop.repos.remove')}
                </Button>
              </div>
            </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
