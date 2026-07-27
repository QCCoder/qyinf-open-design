// ProductItemDetailView — the right-hand pane of `ProductItemsView`.
//
// This is the Task 18 surface: structured Requirement/Bug body, owner
// reassignment, label editing, the close/restore/archive lifecycle (with
// the explicit "does not change linked tasks" hint), linked-task
// aggregation, and split-task. Bug↔Requirement linking is a placeholder
// for now (the daemon route exists at `/api/product-items/:id/linked-requirements`
// but the editor UX is deferred — see task-18 brief).
//
// Optimistic version handling: every write passes `item.version` through
// the parent's handlers (which forward it to the daemon). When a write
// fails — including a 409 conflict — the handler resolves `false`; we
// surface `detailActionError` here AND the parent refetches this detail
// (see `refetchDetail` in `ProductItemsView`) so a stale `version`
// self-corrects before the user's next attempt.
//
// All strings come from `useT()`. Reuses `@open-design/components`
// primitives (`Button`, `Dialog`, `Input`, `Select`, `Textarea`,
// `VisuallyHidden`) — no raw primitive classes (`sr-only`, `primary`,
// `ghost`) are added here. The existing `sr-only` global class is used
// only indirectly via `<VisuallyHidden />`.

import {
  useCallback,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  Button,
  Dialog,
  DialogTitle,
  Input,
  Select,
  Textarea,
  VisuallyHidden,
} from '@open-design/components';
import type {
  BugDetail,
  Decision,
  Label,
  ProductItemDetail,
  ProductItemLifecycleState,
  ProductItemSummary,
  RequirementDetail,
} from '@open-design/contracts';
import { useT } from '../i18n';
import type { Dict } from '../i18n/types';
import type { MembershipSummary } from '../state/product-items';
import styles from './ProductItemDetailView.module.css';

/** Handler signatures mirrored from `ProductItemsView`. Each writer
 *  resolves `true` on success so the detail view can surface a fresh
 *  error without the parent having to plumb error state down. */
export interface ProductItemDetailHandlers {
  onActivate: (
    item: ProductItemSummary,
    ownerMembershipId: string | null,
  ) => Promise<boolean>;
  onClose: (item: ProductItemSummary, resolution: string) => Promise<boolean>;
  onArchive: (item: ProductItemSummary) => Promise<boolean>;
  onRestore: (
    item: ProductItemSummary,
    reason: string,
    ownerMembershipId: string,
  ) => Promise<boolean>;
  onSetOwner: (
    item: ProductItemSummary,
    ownerMembershipId: string | null,
  ) => Promise<boolean>;
  onSetLabels: (item: ProductItemSummary, labelIds: string[]) => Promise<boolean>;
  onSplitTask: (item: ProductItemSummary, title: string) => Promise<boolean>;
}

export interface ProductItemDetailViewProps extends ProductItemDetailHandlers {
  item: ProductItemDetail;
  labels: Label[];
  memberships: MembershipSummary[];
  membershipLabel: (id: string | null) => string;
}

type DialogKind = 'close' | 'restore' | 'archive' | 'split' | 'labels' | null;

export function ProductItemDetailView(props: ProductItemDetailViewProps): ReactNode {
  const t = useT();
  const { item } = props;
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const clearError = useCallback(() => setActionError(null), []);

  // ---------- owner ----------

  const onOwnerChange = useCallback(
    async (event: React.ChangeEvent<HTMLSelectElement>) => {
      const value = event.target.value;
      const ownerMembershipId = value === 'unassigned' ? null : value;
      setActionError(null);
      const ok = await props.onSetOwner(item, ownerMembershipId);
      if (!ok) setActionError(t('productItems.detailActionError'));
    },
    [item, props, t],
  );

  // ---------- lifecycle ----------

  const runLifecycle = useCallback(
    async (fn: () => Promise<boolean>) => {
      setActionError(null);
      const ok = await fn();
      if (!ok) setActionError(t('productItems.detailActionError'));
      return ok;
    },
    [t],
  );

  const onActivateClick = useCallback(() => {
    return runLifecycle(() => props.onActivate(item, item.ownerMembershipId));
  }, [item, props, runLifecycle]);

  const onSubmitClose = useCallback(
    async (resolution: string) => {
      const ok = await runLifecycle(() => props.onClose(item, resolution));
      if (ok) setDialog(null);
    },
    [item, props, runLifecycle],
  );

  const onSubmitRestore = useCallback(
    async (reason: string, ownerMembershipId: string) => {
      const ok = await runLifecycle(() =>
        props.onRestore(item, reason, ownerMembershipId),
      );
      if (ok) setDialog(null);
    },
    [item, props, runLifecycle],
  );

  const onConfirmArchive = useCallback(async () => {
    const ok = await runLifecycle(() => props.onArchive(item));
    if (ok) setDialog(null);
  }, [item, props, runLifecycle]);

  const onSubmitSplit = useCallback(
    async (title: string) => {
      const ok = await runLifecycle(() => props.onSplitTask(item, title));
      if (ok) setDialog(null);
    },
    [item, props, runLifecycle],
  );

  const onSubmitLabels = useCallback(
    async (labelIds: string[]) => {
      const ok = await runLifecycle(() => props.onSetLabels(item, labelIds));
      if (ok) setDialog(null);
    },
    [item, props, runLifecycle],
  );

  const kindLabel =
    item.kind === 'requirement'
      ? t('productItems.kind.requirement')
      : t('productItems.kind.bug');
  const lifecycleLabelKey = `productItems.lifecycle.${item.lifecycleState}` as const;

  return (
    <aside className={styles.shell} data-testid="product-item-detail-view">
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <h2 className={styles.title}>{item.readableNumber}</h2>
          <span
            className={`${styles.kindBadge} ${
              item.kind === 'bug' ? styles.kindBug : styles.kindRequirement
            }`}
          >
            {kindLabel}
          </span>
          <span
            className={`${styles.lifecycleBadge} ${lifecycleBadgeClass(item.lifecycleState)}`}
          >
            {t(lifecycleLabelKey)}
          </span>
        </div>
        <div className={styles.metaRow}>
          <span>
            {t('productItems.filterOwner')}: {props.membershipLabel(item.ownerMembershipId)}
          </span>
          <span className={styles.dot}>·</span>
          <span>{t('productItems.taskCount', { count: item.taskSummary?.total ?? 0 })}</span>
          {item.updatedAt ? (
            <>
              <span className={styles.dot}>·</span>
              <span>{t('productItems.updatedAt', { when: formatDate(item.updatedAt) })}</span>
            </>
          ) : null}
        </div>
      </header>

      {/* ---------- structured body ---------- */}
      {item.kind === 'requirement' && item.requirement ? (
        <RequirementBody requirement={item.requirement} t={t} />
      ) : null}
      {item.kind === 'bug' && item.bug ? <BugBody bug={item.bug} t={t} /> : null}

      {item.lifecycleState === 'closed' && item.resolution ? (
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>
            {t('productItems.detailResolutionLabel')}
          </h3>
          <Field
            label={t('productItems.detailResolutionLabel')}
            value={item.resolution}
            t={t}
          />
        </section>
      ) : null}

      {/* ---------- owner + labels ---------- */}
      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>{t('productItems.filterOwner')}</h3>
        <VisuallyHidden>
          <label htmlFor="product-item-detail-owner">
            {t('productItems.filterOwner')}
          </label>
        </VisuallyHidden>
        <Select
          id="product-item-detail-owner"
          className={styles.ownerSelect}
          value={item.ownerMembershipId ?? 'unassigned'}
          onChange={(e) => void onOwnerChange(e)}
        >
          <option value="unassigned">{t('productItems.ownerNone')}</option>
          {props.memberships.map((m) => (
            <option key={m.id} value={m.id}>
              {m.userId}
            </option>
          ))}
        </Select>
      </section>

      <section className={styles.section}>
        <div className={styles.titleRow}>
          <h3 className={styles.sectionTitle}>{t('productItems.detailLabelsTitle')}</h3>
          <Button
            variant="ghost"
            className={styles.editLabelsButton}
            onClick={() => {
              clearError();
              setDialog('labels');
            }}
          >
            {t('productItems.detailLabelsEdit')}
          </Button>
        </div>
        <div className={styles.labelChips}>
          {item.labels.length === 0 ? (
            <span className={`${styles.labelChip} ${styles.labelChipEmpty}`}>
              {t('productItems.detailEmptyField')}
            </span>
          ) : (
            item.labels.map((label) => (
              <span key={label.id} className={styles.labelChip}>
                {label.name}
              </span>
            ))
          )}
        </div>
      </section>

      {/* ---------- linked tasks ---------- */}
      <section className={styles.section}>
        <div className={styles.titleRow}>
          <h3 className={styles.sectionTitle}>
            {t('productItems.detailLinkedTasksSection')}
          </h3>
          <Button
            variant="primary-ghost"
            className={styles.editLabelsButton}
            onClick={() => {
              clearError();
              setDialog('split');
            }}
          >
            {t('productItems.detailSplitTask')}
          </Button>
        </div>
        <LinkedTasks item={item} t={t} />
      </section>

      {/* ---------- hint + actions ---------- */}
      <p className={styles.hint}>{t('productItems.closeHintNoTaskChange')}</p>
      {actionError ? <p className={styles.actionError}>{actionError}</p> : null}
      <div className={styles.actions}>
        {item.lifecycleState === 'draft' ? (
          <Button variant="primary" onClick={() => void onActivateClick()}>
            {t('productItems.detailActivateAction')}
          </Button>
        ) : null}
        {item.lifecycleState === 'active' ? (
          <Button
            variant="ghost"
            onClick={() => {
              clearError();
              setDialog('close');
            }}
          >
            {t('productItems.detailCloseAction')}
          </Button>
        ) : null}
        {item.lifecycleState === 'closed' ? (
          <>
            <Button
              variant="ghost"
              onClick={() => {
                clearError();
                setDialog('restore');
              }}
            >
              {t('productItems.detailRestoreAction')}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                clearError();
                setDialog('archive');
              }}
            >
              {t('productItems.detailArchiveAction')}
            </Button>
          </>
        ) : null}
        {item.lifecycleState === 'archived' ? (
          <Button
            variant="ghost"
            onClick={() => {
              clearError();
              setDialog('restore');
            }}
          >
            {t('productItems.detailRestoreAction')}
          </Button>
        ) : null}
      </div>

      {/* ---------- dialogs ---------- */}
      {dialog === 'close' ? (
        <CloseDialog
          onClose={() => setDialog(null)}
          onSubmit={onSubmitClose}
        />
      ) : null}
      {dialog === 'restore' ? (
        <RestoreDialog
          memberships={props.memberships}
          defaultOwnerMembershipId={item.ownerMembershipId}
          onClose={() => setDialog(null)}
          onSubmit={onSubmitRestore}
        />
      ) : null}
      {dialog === 'archive' ? (
        <ArchiveDialog onClose={() => setDialog(null)} onConfirm={onConfirmArchive} />
      ) : null}
      {dialog === 'split' ? (
        <SplitDialog onClose={() => setDialog(null)} onSubmit={onSubmitSplit} />
      ) : null}
      {dialog === 'labels' ? (
        <LabelsDialog
          allLabels={props.labels}
          initialLabelIds={item.labels.map((l) => l.id)}
          onClose={() => setDialog(null)}
          onSubmit={onSubmitLabels}
        />
      ) : null}
    </aside>
  );
}

// ---------- structured body subcomponents ----------

interface TFunc {
  (key: keyof Dict, vars?: Record<string, string | number>): string;
}

function RequirementBody({
  requirement,
  t,
}: {
  requirement: RequirementDetail;
  t: TFunc;
}): ReactNode {
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>{t('productItems.kind.requirement')}</h3>
      <Field label={t('productItems.createRequirementGoalLabel')} value={requirement.goal} t={t} />
      <Field
        label={t('productItems.detailBackgroundLabel')}
        value={requirement.background ?? ''}
        t={t}
      />
      <Field
        label={t('productItems.detailAcceptanceLabel')}
        value={requirement.acceptanceCriteria ?? ''}
        t={t}
      />
      <div className={styles.field}>
        <span className={styles.fieldLabel}>{t('productItems.detailDecisionsLabel')}</span>
        {requirement.decisions.length === 0 ? (
          <span className={styles.fieldEmpty}>{t('productItems.detailDecisionsEmpty')}</span>
        ) : (
          <ul className={styles.decisionsList}>
            {requirement.decisions.map((decision) => (
              <DecisionRow key={decision.id} decision={decision} t={t} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function BugBody({ bug, t }: { bug: BugDetail; t: TFunc }): ReactNode {
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>{t('productItems.kind.bug')}</h3>
      <Field label={t('productItems.createBugSymptomLabel')} value={bug.symptom} t={t} />
      <Field
        label={t('productItems.detailEnvironmentLabel')}
        value={bug.environment ?? ''}
        t={t}
      />
      <Field
        label={t('productItems.detailReproductionLabel')}
        value={bug.reproduction ?? ''}
        t={t}
      />
      <Field
        label={t('productItems.detailExpectedBehaviorLabel')}
        value={bug.expectedBehavior ?? ''}
        t={t}
      />
      <Field
        label={t('productItems.detailVerificationLabel')}
        value={bug.verification ?? ''}
        t={t}
      />
    </section>
  );
}

function DecisionRow({ decision, t }: { decision: Decision; t: TFunc }): ReactNode {
  return (
    <li className={styles.decisionItem}>
      <span className={styles.decisionSummary}>{decision.summary}</span>
      <span className={styles.decisionMeta}>
        {t('productItems.updatedAt', { when: formatDate(decision.decidedAt) })}
      </span>
      {decision.rationale ? (
        <span className={styles.decisionMeta}>{decision.rationale}</span>
      ) : null}
    </li>
  );
}

function Field({
  label,
  value,
  t,
}: {
  label: string;
  value: string;
  t: TFunc;
}): ReactNode {
  return (
    <div className={styles.field}>
      <span className={styles.fieldLabel}>{label}</span>
      {value.trim() ? (
        <span className={styles.fieldValue}>{value}</span>
      ) : (
        <span className={styles.fieldEmpty}>{t('productItems.detailEmptyField')}</span>
      )}
    </div>
  );
}

// ---------- linked tasks ----------

/** Format a `ProductTaskStatus` enum value as a localized label.
 *  Mirrors the `ProductTaskStatus` union from `@open-design/contracts`
 *  (pending / in_progress / waiting / pending_acceptance / done /
 *  cancelled). Falls back to the raw enum value if a future status is
 *  added before its i18n key ships — the count stays correct even if the
 *  label is a bit ugly. */
function formatTaskStatus(status: string, t: TFunc): string {
  const key = `productItems.taskStatus.${status}` as keyof Dict;
  // `useT`'s `t` returns the key as-is when missing, so a raw fallback
  // only surfaces for genuinely unknown statuses.
  return t(key);
}

function LinkedTasks({ item, t }: { item: ProductItemDetail; t: TFunc }): ReactNode {
  const total = item.taskSummary?.total ?? 0;
  const byStatus = item.taskSummary?.byStatus ?? {};
  const entries = Object.entries(byStatus);
  if (total === 0 && entries.length === 0) {
    return <p className={styles.tasksEmpty}>{t('productItems.detailTasksEmpty')}</p>;
  }
  return (
    <div className={styles.tasksSummary}>
      <span className={`${styles.tasksSummaryStat} ${styles.tasksSummaryStatStrong}`}>
        {t('productItems.taskCount', { count: total })}
      </span>
      {entries.map(([status, count]) => (
        <span key={status} className={styles.tasksSummaryStat}>
          {formatTaskStatus(status, t)}: {count}
        </span>
      ))}
    </div>
  );
}

// ---------- dialogs ----------

interface CloseDialogProps {
  onClose: () => void;
  onSubmit: (resolution: string) => Promise<void>;
}

function CloseDialog({ onClose, onSubmit }: CloseDialogProps): ReactNode {
  const t = useT();
  const [resolution, setResolution] = useState('');
  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      await onSubmit(resolution.trim());
    },
    [onSubmit, resolution],
  );
  return (
    <Dialog onClose={onClose} ariaLabel={t('productItems.detailCloseTitle')} closeOnEscape>
      <form className={styles.dialog} onSubmit={handleSubmit}>
        <DialogTitle>{t('productItems.detailCloseTitle')}</DialogTitle>
        <div className={styles.fieldStack}>
          <div className={styles.field}>
            <VisuallyHidden>
              <label htmlFor="product-item-detail-close-resolution">
                {t('productItems.detailCloseResolutionLabel')}
              </label>
            </VisuallyHidden>
            <Textarea
              id="product-item-detail-close-resolution"
              autoFocus
              rows={4}
              value={resolution}
              onChange={(e) => setResolution(e.target.value)}
              placeholder={t('productItems.detailCloseResolutionPlaceholder')}
            />
          </div>
        </div>
        <div className={styles.dialogActions}>
          <Button variant="ghost" type="button" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit">
            {t('productItems.detailCloseAction')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

interface RestoreDialogProps {
  memberships: MembershipSummary[];
  defaultOwnerMembershipId: string | null;
  onClose: () => void;
  onSubmit: (reason: string, ownerMembershipId: string) => Promise<void>;
}

function RestoreDialog({
  memberships,
  defaultOwnerMembershipId,
  onClose,
  onSubmit,
}: RestoreDialogProps): ReactNode {
  const t = useT();
  const [reason, setReason] = useState('');
  const [ownerMembershipId, setOwnerMembershipId] = useState(
    defaultOwnerMembershipId ?? memberships[0]?.id ?? '',
  );
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmedReason = reason.trim();
      if (!trimmedReason) return;
      if (!ownerMembershipId) {
        setSubmitError(t('productItems.detailRestoreOwnerRequired'));
        return;
      }
      await onSubmit(trimmedReason, ownerMembershipId);
    },
    [onSubmit, ownerMembershipId, reason, t],
  );

  return (
    <Dialog onClose={onClose} ariaLabel={t('productItems.detailRestoreTitle')} closeOnEscape>
      <form className={styles.dialog} onSubmit={handleSubmit}>
        <DialogTitle>{t('productItems.detailRestoreTitle')}</DialogTitle>
        <div className={styles.fieldStack}>
          <div className={styles.field}>
            <VisuallyHidden>
              <label htmlFor="product-item-detail-restore-reason">
                {t('productItems.detailRestoreReasonLabel')}
              </label>
            </VisuallyHidden>
            <Textarea
              id="product-item-detail-restore-reason"
              autoFocus
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('productItems.detailRestoreReasonPlaceholder')}
            />
          </div>
          <div className={styles.field}>
            <VisuallyHidden>
              <label htmlFor="product-item-detail-restore-owner">
                {t('productItems.detailRestoreOwnerLabel')}
              </label>
            </VisuallyHidden>
            <Select
              id="product-item-detail-restore-owner"
              value={ownerMembershipId}
              onChange={(e) => setOwnerMembershipId(e.target.value)}
            >
              {memberships.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.userId}
                </option>
              ))}
            </Select>
          </div>
          {submitError ? <p className={styles.actionError}>{submitError}</p> : null}
        </div>
        <div className={styles.dialogActions}>
          <Button variant="ghost" type="button" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit">
            {t('productItems.detailRestoreAction')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

interface ArchiveDialogProps {
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

function ArchiveDialog({ onClose, onConfirm }: ArchiveDialogProps): ReactNode {
  const t = useT();
  return (
    <Dialog onClose={onClose} ariaLabel={t('productItems.detailArchiveTitle')} closeOnEscape>
      <div className={styles.dialog}>
        <DialogTitle>{t('productItems.detailArchiveTitle')}</DialogTitle>
        <p className={styles.hint}>{t('productItems.closeHintNoTaskChange')}</p>
        <div className={styles.dialogActions}>
          <Button variant="ghost" type="button" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="button" onClick={() => void onConfirm()}>
            {t('productItems.detailArchiveConfirm')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

interface SplitDialogProps {
  onClose: () => void;
  onSubmit: (title: string) => Promise<void>;
}

function SplitDialog({ onClose, onSubmit }: SplitDialogProps): ReactNode {
  const t = useT();
  const [title, setTitle] = useState('');
  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmed = title.trim();
      if (!trimmed) return;
      await onSubmit(trimmed);
    },
    [onSubmit, title],
  );
  return (
    <Dialog onClose={onClose} ariaLabel={t('productItems.detailSplitTaskTitle')} closeOnEscape>
      <form className={styles.dialog} onSubmit={handleSubmit}>
        <DialogTitle>{t('productItems.detailSplitTaskTitle')}</DialogTitle>
        <div className={styles.fieldStack}>
          <div className={styles.field}>
            <VisuallyHidden>
              <label htmlFor="product-item-detail-split-title">
                {t('productItems.detailSplitTaskLabel')}
              </label>
            </VisuallyHidden>
            <Input
              id="product-item-detail-split-title"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('productItems.detailSplitTaskPlaceholder')}
            />
          </div>
        </div>
        <div className={styles.dialogActions}>
          <Button variant="ghost" type="button" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit">
            {t('productItems.detailSplitTask')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

interface LabelsDialogProps {
  allLabels: Label[];
  initialLabelIds: string[];
  onClose: () => void;
  onSubmit: (labelIds: string[]) => Promise<void>;
}

function LabelsDialog({
  allLabels,
  initialLabelIds,
  onClose,
  onSubmit,
}: LabelsDialogProps): ReactNode {
  const t = useT();
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(initialLabelIds),
  );

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const sortedLabels = useMemo(
    () => [...allLabels].sort((a, b) => a.name.localeCompare(b.name)),
    [allLabels],
  );

  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      // Preserve the original order: workspace labels filtered by selection
      // (avoids reordering based on user toggling order).
      const ordered = allLabels
        .map((l) => l.id)
        .filter((id) => selected.has(id));
      await onSubmit(ordered);
    },
    [allLabels, onSubmit, selected],
  );

  return (
    <Dialog
      onClose={onClose}
      ariaLabel={t('productItems.detailLabelsTitle')}
      closeOnEscape
    >
      <form className={styles.dialog} onSubmit={handleSubmit}>
        <DialogTitle>{t('productItems.detailLabelsTitle')}</DialogTitle>
        <div className={styles.labelPicker} role="group">
          {sortedLabels.length === 0 ? (
            <span className={styles.fieldEmpty}>{t('productItems.detailEmptyField')}</span>
          ) : null}
          {sortedLabels.map((label) => (
            <label key={label.id} className={styles.labelOption}>
              <input
                type="checkbox"
                checked={selected.has(label.id)}
                onChange={() => toggle(label.id)}
              />
              <span>{label.name}</span>
            </label>
          ))}
        </div>
        <div className={styles.dialogActions}>
          <Button variant="ghost" type="button" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit">
            {t('productItems.detailSaveLabels')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

// ---------- helpers ----------

function lifecycleBadgeClass(state: ProductItemLifecycleState): string {
  switch (state) {
    case 'draft':
      return styles.lifecycleBadgeDraft ?? '';
    case 'active':
      return styles.lifecycleBadgeActive ?? '';
    case 'closed':
      return styles.lifecycleBadgeClosed ?? '';
    case 'archived':
      return styles.lifecycleBadgeArchived ?? '';
  }
}

function formatDate(epoch: number | null | undefined): string {
  if (!epoch) return '';
  try {
    return new Date(epoch).toLocaleString();
  } catch {
    return '';
  }
}
