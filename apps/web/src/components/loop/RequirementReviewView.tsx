// CXIN Loop — Requirement design-plan review view.
//
// Fetches `/api/workspaces/:ws/backlog/:req/design-plans`, renders the
// CURRENT plan (latest non-superseded — see pickCurrentPlan) with its
// scope / dependencies / risks / acceptance parsed defensively from the
// agent-authored JSON fields, plus a Review Gate (opinion textarea +
// Approve / Changes requested / Reject). The gate is enabled only while
// the requirement is `design_ready` and the current plan is `draft`.
// Submitting calls `reviewDesignPlan`, surfaces the resulting status +
// approval record, and refreshes the plan list. Superseded plans are
// listed read-only below as version history.

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { Button, Textarea } from '@open-design/components';
import type {
  ApprovalRecord,
  BacklogStatus,
  DesignPlan,
  ReviewDecision,
  ReviewDesignPlanResponse,
} from '@open-design/contracts';

import { useT } from '../../i18n';
import { fetchDesignPlans, reviewDesignPlan } from '../../providers/loop';
import styles from './RequirementReviewView.module.css';

interface Props {
  workspaceId: string;
  requirementId: string;
  // The requirement's status as known by the parent (BacklogView). Used to
  // gate the review form. After a submit, the local copy is updated from
  // the review response so the gate closes without a parent refetch.
  requirementStatus: BacklogStatus;
}

// The "current" plan is the newest non-superseded one. We fall back to the
// whole list if every plan is superseded (defensive — should not happen)
// so the view never renders an empty plan section while history is shown.
function pickCurrentPlan(plans: DesignPlan[]): DesignPlan | null {
  const candidates = plans.filter((p) => p.planStatus !== 'superseded');
  const pool = candidates.length > 0 ? candidates : plans;
  let best: DesignPlan | null = null;
  for (const p of pool) {
    if (
      best === null ||
      p.version > best.version ||
      (p.version === best.version && p.createdAt > best.createdAt)
    ) {
      best = p;
    }
  }
  return best;
}

// Parse an agent-authored plan JSON field. The contract types the field as
// `string` and the shape as `unknown`; JSON.parse returns `any`, so we
// immediately widen to `unknown`. On a parse failure (or non-JSON agent
// output) we fall back to the raw string so the reviewer still sees the
// agent's intent instead of an error.
function parseField(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
}

// Defensive one-line rendering of any parsed value used inside a list item.
function renderScalar(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export default function RequirementReviewView({
  workspaceId,
  requirementId,
  requirementStatus,
}: Props) {
  const t = useT();

  const [plans, setPlans] = useState<DesignPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const [opinion, setOpinion] = useState('');
  const [submitting, setSubmitting] = useState<ReviewDecision | null>(null);
  const [result, setResult] = useState<ReviewDesignPlanResponse | null>(null);
  const [currentStatus, setCurrentStatus] = useState<BacklogStatus>(requirementStatus);

  useEffect(() => {
    setCurrentStatus(requirementStatus);
  }, [requirementStatus]);

  const load = async () => {
    setError(false);
    try {
      const list = await fetchDesignPlans(workspaceId, requirementId);
      setPlans(list);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    setResult(null);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, requirementId]);

  const currentPlan = pickCurrentPlan(plans);
  const history = currentPlan
    ? plans.filter((p) => p.id !== currentPlan.id).sort((a, b) => b.version - a.version)
    : plans.slice().sort((a, b) => b.version - a.version);

  const gateOpen =
    currentStatus === 'design_ready' && currentPlan?.planStatus === 'draft';

  async function submit(decision: ReviewDecision) {
    if (!currentPlan || submitting) return;
    setSubmitting(decision);
    try {
      const res = await reviewDesignPlan(
        workspaceId,
        currentPlan.id,
        decision,
        opinion.trim() ? opinion.trim() : undefined,
      );
      if (res) {
        setResult(res);
        setCurrentStatus(res.requirement.status);
        setOpinion('');
        await load();
      }
    } finally {
      setSubmitting(null);
    }
  }

  const resultDecision = result?.approval.decision ?? null;
  const resultMessage =
    resultDecision
      ? resultDecision === 'approve'
        ? t('loop.review.approved')
        : resultDecision === 'changes_requested'
          ? t('loop.review.requeued')
          : t('loop.review.rejected')
      : null;

  return (
    <section className={styles.root}>
      <header className={styles.header}>
        <h2 className={styles.title}>{t('loop.review.title')}</h2>
        {currentPlan ? (
          <span className={styles.versionPill}>
            {t('loop.review.version')} {currentPlan.version}
          </span>
        ) : null}
      </header>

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
      ) : currentPlan ? (
        <PlanBody plan={currentPlan} />
      ) : (
        <div className={styles.state}>{t('loop.common.loading')}</div>
      )}

      {resultMessage ? (
        <ResultBanner message={resultMessage} approval={result?.approval ?? null} />
      ) : null}

      {/* Review gate — only while the requirement awaits a decision AND the
          current plan is still a draft. Once a decision lands, the local
          status flips and the gate stays disabled until a new draft plan
          arrives (e.g. after changes_requested). */}
      {currentPlan ? (
        <form
          className={styles.gate}
          onSubmit={(e) => {
            e.preventDefault();
          }}
        >
          <Textarea
            aria-label={t('loop.review.opinion')}
            placeholder={t('loop.review.opinionPlaceholder')}
            value={opinion}
            onChange={(e) => setOpinion(e.target.value)}
            rows={3}
            disabled={!gateOpen || submitting !== null}
          />
          <div className={styles.gateActions}>
            <Button
              variant="primary"
              onClick={() => void submit('approve')}
              disabled={!gateOpen || submitting !== null}
            >
              {submitting === 'approve' ? t('loop.common.loading') : t('loop.review.approve')}
            </Button>
            <Button
              variant="default"
              onClick={() => void submit('changes_requested')}
              disabled={!gateOpen || submitting !== null}
            >
              {submitting === 'changes_requested'
                ? t('loop.common.loading')
                : t('loop.review.changesRequested')}
            </Button>
            <Button
              variant="default"
              onClick={() => void submit('reject')}
              disabled={!gateOpen || submitting !== null}
            >
              {submitting === 'reject' ? t('loop.common.loading') : t('loop.review.reject')}
            </Button>
          </div>
        </form>
      ) : null}

      {history.length > 0 ? (
        <section className={styles.history}>
          <h3 className={styles.historyTitle}>{t('loop.review.versionHistory')}</h3>
          <ul className={styles.historyList}>
            {history.map((p) => (
              <li key={p.id} className={styles.historyItem}>
                <span className={styles.historyVersion}>
                  {t('loop.review.version')} {p.version}
                </span>
                <span className={styles.historyStatus}>
                  {p.planStatus === 'superseded'
                    ? t('loop.review.superseded')
                    : p.planStatus}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}

// --- Current plan body ----------------------------------------------------

function PlanBody({ plan }: { plan: DesignPlan }) {
  const t = useT();
  const scope = parseField(plan.scopeJson);
  const dependencies = parseField(plan.dependenciesJson);
  const risks = parseField(plan.risksJson);
  const acceptance = parseField(plan.acceptanceJson);

  return (
    <div className={styles.plan}>
      <Field title={t('loop.review.scope')} value={scope} variant="block" />
      <Field title={t('loop.review.dependencies')} value={dependencies} variant="list" />
      <Field title={t('loop.review.risks')} value={risks} variant="list" />
      <Field title={t('loop.review.acceptance')} value={acceptance} variant="ordered" />
    </div>
  );
}

// A defensively-rendered plan field. `block` shows scope as text/JSON;
// `list` renders arrays as bullets (falling back to a block); `ordered`
// renders acceptance as a numbered criteria list.
function Field({
  title,
  value,
  variant,
}: {
  title: string;
  value: unknown;
  variant: 'block' | 'list' | 'ordered';
}) {
  let body: ReactNode;
  if (variant === 'block') {
    body = <BlockBody value={value} />;
  } else if (Array.isArray(value)) {
    body =
      variant === 'ordered' ? (
        <ol className={styles.fieldList}>
          {value.map((item, i) => (
            <li key={i} className={styles.fieldItem}>
              {renderScalar(item)}
            </li>
          ))}
        </ol>
      ) : (
        <ul className={styles.fieldList}>
          {value.map((item, i) => (
            <li key={i} className={styles.fieldItem}>
              {renderScalar(item)}
            </li>
          ))}
        </ul>
      );
  } else {
    body = <BlockBody value={value} />;
  }

  return (
    <div className={styles.field}>
      <h4 className={styles.fieldTitle}>{title}</h4>
      {body}
    </div>
  );
}

function BlockBody({ value }: { value: unknown }) {
  if (typeof value === 'string') {
    return <p className={styles.fieldText}>{value}</p>;
  }
  let text: string;
  try {
    text = JSON.stringify(value, null, 2);
  } catch {
    text = String(value);
  }
  return <pre className={styles.fieldPre}>{text}</pre>;
}

// --- Result banner --------------------------------------------------------

function ResultBanner({
  message,
  approval,
}: {
  message: string;
  approval: ApprovalRecord | null;
}) {
  return (
    <div className={styles.result} role="status">
      <p className={styles.resultMessage}>{message}</p>
      {approval ? (
        <p className={styles.resultMeta}>
          {approval.decider}
          {approval.opinion ? ` · ${approval.opinion}` : ''}
        </p>
      ) : null}
    </div>
  );
}
