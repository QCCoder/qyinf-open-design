// CXIN Loop — Workspace Backlog view (native OD styling).
//
// Fetches `/api/workspaces/:id/backlog`, renders a create form (content
// textarea + trigger-mode select + create button → `createRequirement` →
// refetch) and a list of requirement rows. Each row shows its content, a
// status badge, and contextual actions:
//   - `design_ready`        → "pending review" indicator + "Open review"
//                              (renders <RequirementReviewView> inline).
//   - `queued_for_analysis` → manual "Analyze" button (POST /analyze).
//   - `failed` / `blocked`  → manual "Analyze" button (retry).
//   - `analyzing`           → auto-polled; just shows the analyzing label.
// While any requirement is `analyzing` or `queued_for_analysis`, a 4s
// interval refetches the list so the UI converges without a manual refresh.
//
// Styling uses the global OD classes (tab-panel / tab-panel-toolbar /
// automations-saved__list / automation-row / tab-empty) — no CSS Module.

import { useCallback, useEffect, useState } from 'react';

import { Button, Select, Textarea } from '@open-design/components';
import type { BacklogRequirement, BacklogStatus, BacklogTriggerMode } from '@open-design/contracts';

import { useT } from '../../i18n';
import { analyzeRequirement, createRequirement, fetchBacklog } from '../../providers/loop';
import RequirementReviewView from './RequirementReviewView';

interface Props {
  workspaceId: string;
}

// Statuses that entitle a row to a manual "Analyze" action.
const ANALYZABLE: ReadonlySet<BacklogStatus> = new Set([
  'queued_for_analysis',
  'failed',
  'blocked',
]);

// Statuses that should keep the polling loop armed (in-flight work).
const PENDING: ReadonlySet<BacklogStatus> = new Set([
  'analyzing',
  'queued_for_analysis',
]);

export default function BacklogView({ workspaceId }: Props) {
  const t = useT();

  const [requirements, setRequirements] = useState<BacklogRequirement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const [content, setContent] = useState('');
  const [triggerMode, setTriggerMode] = useState<BacklogTriggerMode>('manual');
  const [creating, setCreating] = useState(false);

  // The requirement currently open in the inline review pane; null ⇒ list.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // A requirement mid-flight on a manual analyze click (disables its button).
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(false);
    try {
      const list = await fetchBacklog(workspaceId);
      setRequirements(list);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  // Initial / workspace-change fetch.
  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  // Poll while any requirement is still being analyzed or queued. The effect
  // re-runs only when the boolean flips, so the interval is armed precisely
  // when there is pending work and torn down otherwise.
  const anyPending = requirements.some((r) => PENDING.has(r.status));
  useEffect(() => {
    if (!anyPending) return;
    const id = setInterval(() => {
      void load();
    }, 4000);
    return () => clearInterval(id);
  }, [anyPending, load]);

  async function handleCreate() {
    const trimmed = content.trim();
    if (!trimmed || creating) return;
    setCreating(true);
    try {
      const created = await createRequirement(workspaceId, trimmed, triggerMode);
      if (created) {
        setContent('');
        // Refetch so server-stamped fields (status, createdAt) stay
        // authoritative — an auto-trigger requirement may already have moved
        // to queued_for_analysis by the time we land.
        await load();
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleAnalyze(requirementId: string) {
    if (analyzingId) return;
    setAnalyzingId(requirementId);
    try {
      await analyzeRequirement(workspaceId, requirementId);
      await load();
    } finally {
      setAnalyzingId(null);
    }
  }

  function openReview(requirementId: string) {
    setSelectedId(requirementId);
  }

  function closeReview() {
    setSelectedId(null);
    // The review decision mutates the requirement status; resync the row.
    void load();
  }

  // --- Inline review pane ------------------------------------------------
  if (selectedId) {
    const selected = requirements.find((r) => r.id === selectedId) ?? null;
    return (
      <div className="tab-panel">
        <Button variant="ghost" onClick={closeReview}>
          ← {t('loop.common.back')}
        </Button>
        <RequirementReviewView
          workspaceId={workspaceId}
          requirementId={selectedId}
          requirementStatus={selected?.status ?? 'draft'}
        />
      </div>
    );
  }

  // --- Backlog list + create form ----------------------------------------
  const canCreate = content.trim().length > 0 && !creating;

  return (
    <div className="tab-panel">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleCreate();
        }}
      >
        <Textarea
          aria-label={t('loop.backlog.content')}
          placeholder={t('loop.backlog.contentPlaceholder')}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={3}
          disabled={creating}
          autoComplete="off"
        />
        <div className="tab-panel-toolbar">
          <div className="toolbar-left">
            <Select
              aria-label={t('loop.backlog.triggerMode')}
              value={triggerMode}
              onChange={(e) => setTriggerMode(e.target.value as BacklogTriggerMode)}
              disabled={creating}
            >
              <option value="manual">{t('loop.backlog.trigger.manual')}</option>
              <option value="auto">{t('loop.backlog.trigger.auto')}</option>
            </Select>
          </div>
          <div className="toolbar-right">
            <Button variant="primary" type="submit" disabled={!canCreate}>
              {t('loop.backlog.createAction')}
            </Button>
          </div>
        </div>
      </form>

      {loading ? (
        <div className="tab-empty">{t('loop.common.loading')}</div>
      ) : error ? (
        <div className="tab-empty">
          <span>{t('loop.common.error')}</span>{' '}
          <Button variant="primary" onClick={() => void load()}>
            {t('loop.common.retry')}
          </Button>
        </div>
      ) : requirements.length === 0 ? (
        <div className="tab-empty">{t('loop.backlog.empty')}</div>
      ) : (
        <ul className="automations-saved__list">
          {requirements.map((req) => (
            <li key={req.id} className="automation-row">
              <div className="automation-row__main">
                <div className="automation-row__content">
                  <p className="automation-row__title">{req.content}</p>
                  <div className="automation-row__meta">
                    <span className="design-card-tag">{t(`loop.backlog.status.${req.status}`)}</span>
                    {req.status === 'design_ready' ? (
                      <span>{t('loop.backlog.pendingReview')}</span>
                    ) : null}
                    {req.status === 'analyzing' ? (
                      <span>{t('loop.backlog.analyzing')}</span>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="automation-row__actions">
                {req.status === 'design_ready' ? (
                  <Button variant="primary" onClick={() => openReview(req.id)}>
                    {t('loop.backlog.openReview')}
                  </Button>
                ) : null}
                {ANALYZABLE.has(req.status) ? (
                  <Button
                    variant="default"
                    onClick={() => void handleAnalyze(req.id)}
                    disabled={analyzingId === req.id}
                  >
                    {analyzingId === req.id
                      ? t('loop.backlog.analyzing')
                      : t('loop.backlog.analyze')}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
