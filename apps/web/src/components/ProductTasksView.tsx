// Product tasks list view — the rail destination behind `/product-tasks`.
//
// Layout mirrors ProductItemsView: sticky toolbar (filters + search +
// create button), two-column body (list / detail) on wide viewports,
// stacked on narrow. The detail pane edits the task inline (title /
// status / priority / owner / delivery target / acceptance criteria)
// and exposes link / unlink against product items. Link conflicts —
// the at-most-one requirement + one bug per task invariant — surface
// inline as a banner so the user knows the second same-kind link was
// rejected; other failures fail-soft and refetch the detail (mirrors
// the Task 18 refetch-on-failure pattern).
//
// Optimistic version: every write passes the `version` last seen. On
// 409 conflict, the writer resolves `false`/error and the parent
// refetches the detail so the next attempt reads a fresh `version`
// instead of the stale one that just failed.
//
// All strings flow through `useT()`. The data layer lives in
// `state/product-tasks`; callers pass the `useProductHeaders()` bag in
// so plain async functions never read a React hook directly. Task
// status labels reuse the existing `productItems.taskStatus.*` keys so
// we do not duplicate the enum translations.

import {
  useCallback,
  useEffect,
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
  DeliveryTargetKind,
  ProductItemKind,
  ProductItemSummary,
  ProductTask,
  ProductTaskDetail,
  ProductTaskPriority,
  ProductTaskStatus,
} from '@open-design/contracts';
import { useProductContext, useProductHeaders } from '../providers/product-context';
import { useT } from '../i18n';
import {
  listProductItems,
  listWorkspaceMemberships,
  type MembershipSummary,
  type ProductHeaders,
} from '../state/product-items';
import {
  applyTaskFilter,
  createProductTask,
  DELIVERY_TARGET_KINDS,
  getProductTask,
  linkProductItem,
  listProductTasks,
  TASK_PRIORITIES,
  TASK_STATUSES,
  unlinkProductItem,
  updateProductTask,
  type LinkProductItemOutcome,
} from '../state/product-tasks';
import styles from './ProductTasksView.module.css';

interface CreateDraft {
  title: string;
  priority: ProductTaskPriority;
  ownerMembershipId: string | null;
}

interface LinkDraft {
  productItemId: string;
  kind: ProductItemKind;
}

interface DetailEdit {
  title: string;
  deliveryTargetKind: DeliveryTargetKind | null;
  deliveryTarget: string;
  acceptanceCriteria: string;
  priority: ProductTaskPriority;
  status: ProductTaskStatus;
  ownerMembershipId: string | null;
}

function draftFromDetail(detail: ProductTaskDetail): DetailEdit {
  return {
    title: detail.title,
    deliveryTargetKind: detail.deliveryTargetKind,
    deliveryTarget: detail.deliveryTarget,
    acceptanceCriteria: detail.acceptanceCriteria,
    priority: detail.priority,
    status: detail.status,
    ownerMembershipId: detail.ownerMembershipId,
  };
}

export function ProductTasksView(): ReactNode {
  const t = useT();
  const productHeaders = useProductHeaders();
  const { membershipId, workspaceId } = useProductContext();
  const hasMembership = Boolean(membershipId) || Boolean(workspaceId);

  const [tasks, setTasks] = useState<ProductTask[]>([]);
  const [memberships, setMemberships] = useState<MembershipSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ProductTaskDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ProductTaskStatus | 'all'>('all');
  const [priorityFilter, setPriorityFilter] = useState<ProductTaskPriority | 'all'>('all');
  const [ownerFilter, setOwnerFilter] = useState<string>('all');
  const [createDraft, setCreateDraft] = useState<CreateDraft | null>(null);
  // Local edit mirror for the detail pane. We commit each field on
  // change/blur through `commitDetail`; the draft state is for free-form
  // text fields (title, deliveryTarget, acceptanceCriteria) so the user
  // can type without round-tripping every keystroke.
  const [draft, setDraft] = useState<DetailEdit | null>(null);
  const [linkDraft, setLinkDraft] = useState<LinkDraft | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  // ---------- data loading ----------

  const reload = useCallback(async () => {
    if (!hasMembership) {
      setTasks([]);
      setMemberships([]);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [list, mems] = await Promise.all([
        listProductTasks(productHeaders),
        workspaceId
          ? listWorkspaceMemberships(productHeaders, workspaceId)
          : Promise.resolve([]),
      ]);
      setTasks(list);
      setMemberships(mems);
    } catch {
      setError(t('productTasks.error'));
    } finally {
      setLoading(false);
    }
  }, [hasMembership, productHeaders, t, workspaceId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // ---------- detail loading ----------

  useEffect(() => {
    if (!selectedId || !hasMembership) {
      setDetail(null);
      setDraft(null);
      setDetailError(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    void (async () => {
      const item = await getProductTask(productHeaders, selectedId);
      if (cancelled) return;
      setDetail(item);
      setDraft(item ? draftFromDetail(item) : null);
      setDetailLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [hasMembership, productHeaders, selectedId]);

  // Fail-soft refetch after a write failure so a stale `version`
  // self-corrects before the next attempt. Mirrors the Task 18 fix.
  const refetchDetail = useCallback(async () => {
    if (!selectedId || !hasMembership) return;
    try {
      const item = await getProductTask(productHeaders, selectedId);
      setDetail(item);
      setDraft(item ? draftFromDetail(item) : null);
    } catch {
      // Leave existing detail intact; the inline error already surfaces.
    }
  }, [hasMembership, productHeaders, selectedId]);

  // ---------- helpers ----------

  const membershipLabel = useCallback(
    (id: string | null): string => {
      if (!id) return t('productTasks.ownerNone');
      const mem = memberships.find((m) => m.id === id);
      if (!mem) return id;
      return mem.userId;
    },
    [memberships, t],
  );

  const filteredTasks = useMemo(() => {
    const narrowed = applyTaskFilter(tasks, {
      ...(statusFilter !== 'all' ? { status: statusFilter } : {}),
      ...(priorityFilter !== 'all' ? { priority: priorityFilter } : {}),
      ...(ownerFilter !== 'all' ? { ownerMembershipId: ownerFilter } : {}),
    });
    const q = search.trim().toLowerCase();
    if (!q) return narrowed;
    return narrowed.filter(
      (task) =>
        task.readableNumber.toLowerCase().includes(q)
        || task.title.toLowerCase().includes(q),
    );
  }, [tasks, statusFilter, priorityFilter, ownerFilter, search]);

  // ---------- create ----------

  const openCreate = useCallback(() => {
    setCreateDraft({
      title: '',
      priority: 'medium',
      ownerMembershipId: membershipId ?? null,
    });
  }, [membershipId]);

  const submitCreate = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!createDraft) return;
      const title = createDraft.title.trim();
      if (!title) return;
      const created = await createProductTask(productHeaders, {
        title,
        priority: createDraft.priority,
        ownerMembershipId: createDraft.ownerMembershipId,
      });
      if (created) {
        setCreateDraft(null);
        await reload();
        setSelectedId(created.id);
      } else {
        setDetailError(t('productTasks.error'));
      }
    },
    [createDraft, productHeaders, reload, t],
  );

  // ---------- detail edits ----------
  //
  // Each field commits through `commitDetail`. A successful commit
  // refreshes the list (so the row's badge matches) AND refetches the
  // detail so the in-memory `version` advances — without the refetch a
  // second rapid edit would send the same stale `version` and 409. A
  // failure also triggers `refetchDetail` (same pattern Task 18 used)
  // so the user's next attempt reads a fresh `version`.

  const refreshAfterDetail = useCallback(
    async (nextSelectedId?: string | null) => {
      await Promise.all([reload(), refetchDetail()]);
      if (nextSelectedId !== undefined) setSelectedId(nextSelectedId);
    },
    [reload, refetchDetail],
  );

  const commitDetail = useCallback(
    async (
      patch: Partial<{
        title: string;
        priority: ProductTaskPriority;
        status: ProductTaskStatus;
        ownerMembershipId: string | null;
        deliveryTargetKind: DeliveryTargetKind | null;
        deliveryTarget: string;
        acceptanceCriteria: string;
      }>,
    ): Promise<boolean> => {
      if (!detail) return false;
      const updated = await updateProductTask(
        productHeaders,
        detail.id,
        detail.version,
        patch,
      );
      if (updated) {
        await refreshAfterDetail(detail.id);
        return true;
      }
      setDetailError(t('productTasks.detailActionError'));
      await refetchDetail();
      return false;
    },
    [detail, productHeaders, refreshAfterDetail, refetchDetail, t],
  );

  const onCommitTitle = useCallback(async () => {
    if (!detail || !draft) return;
    if (draft.title.trim() === detail.title) return;
    await commitDetail({ title: draft.title.trim() });
  }, [commitDetail, detail, draft]);

  const onCommitPriority = useCallback(
    async (priority: ProductTaskPriority) => {
      if (!detail) return;
      setDraft((d) => (d ? { ...d, priority } : d));
      if (priority === detail.priority) return;
      await commitDetail({ priority });
    },
    [commitDetail, detail],
  );

  const onCommitStatus = useCallback(
    async (status: ProductTaskStatus) => {
      if (!detail) return;
      setDraft((d) => (d ? { ...d, status } : d));
      if (status === detail.status) return;
      await commitDetail({ status });
    },
    [commitDetail, detail],
  );

  const onCommitOwner = useCallback(
    async (ownerMembershipId: string | null) => {
      if (!detail) return;
      setDraft((d) => (d ? { ...d, ownerMembershipId } : d));
      if (ownerMembershipId === detail.ownerMembershipId) return;
      await commitDetail({ ownerMembershipId });
    },
    [commitDetail, detail],
  );

  const onCommitDeliveryTargetKind = useCallback(
    async (value: string) => {
      const deliveryTargetKind: DeliveryTargetKind | null =
        value === '' ? null : (value as DeliveryTargetKind);
      if (!detail) return;
      setDraft((d) => (d ? { ...d, deliveryTargetKind } : d));
      if (deliveryTargetKind === detail.deliveryTargetKind) return;
      await commitDetail({ deliveryTargetKind });
    },
    [commitDetail, detail],
  );

  const onCommitDeliveryTarget = useCallback(async () => {
    if (!detail || !draft) return;
    if (draft.deliveryTarget === detail.deliveryTarget) return;
    await commitDetail({ deliveryTarget: draft.deliveryTarget });
  }, [commitDetail, detail, draft]);

  const onCommitAcceptance = useCallback(async () => {
    if (!detail || !draft) return;
    if (draft.acceptanceCriteria === detail.acceptanceCriteria) return;
    await commitDetail({ acceptanceCriteria: draft.acceptanceCriteria });
  }, [commitDetail, detail, draft]);

  // ---------- link / unlink ----------

  const onLink = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!detail || !linkDraft) return;
      if (!linkDraft.productItemId) return;
      setLinkError(null);
      const outcome: LinkProductItemOutcome = await linkProductItem(
        productHeaders,
        detail.id,
        linkDraft.productItemId,
        linkDraft.kind,
      );
      if (outcome.ok) {
        setLinkDraft(null);
        // Reload detail to pick up the new association; refetchDetail
        // already does the right thing here (no stale `version` because
        // links do not bump the task's optimistic version).
        await refetchDetail();
        return;
      }
      if (outcome.reason === 'conflict') {
        setLinkError(
          t('productTasks.linkConflict', { kind: t(`productItems.kind.${linkDraft.kind}`) }),
        );
      } else if (outcome.reason === 'not_found') {
        setLinkError(t('productTasks.linkNotFound'));
      } else {
        setLinkError(t('productTasks.error'));
      }
    },
    [detail, linkDraft, productHeaders, refetchDetail, t],
  );

  const onUnlink = useCallback(
    async (productItemId: string) => {
      if (!detail) return;
      const ok = await unlinkProductItem(productHeaders, detail.id, productItemId);
      if (ok) {
        await refetchDetail();
      } else {
        setDetailError(t('productTasks.detailActionError'));
      }
    },
    [detail, productHeaders, refetchDetail, t],
  );

  // ---------- render ----------

  if (!hasMembership) {
    return (
      <section className={styles.shell} data-testid="product-tasks-view">
        <header className={styles.toolbar}>
          <h1 className={styles.toolbarTitle}>{t('productTasks.title')}</h1>
        </header>
        <p className={styles.noMembership}>{t('productTasks.noMembership')}</p>
      </section>
    );
  }

  return (
    <section className={styles.shell} data-testid="product-tasks-view">
      <header className={styles.toolbar}>
        <h1 className={styles.toolbarTitle}>{t('productTasks.title')}</h1>
        <Input
          className={styles.search}
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('productTasks.searchPlaceholder')}
          aria-label={t('productTasks.searchPlaceholder')}
        />
        <VisuallyHidden>
          <label htmlFor="product-tasks-filter-status">
            {t('productTasks.filterStatus')}
          </label>
        </VisuallyHidden>
        <Select
          id="product-tasks-filter-status"
          className={styles.filterSelect}
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as ProductTaskStatus | 'all')
          }
        >
          <option value="all">{t('productTasks.statusAll')}</option>
          {TASK_STATUSES.map((status) => (
            <option key={status} value={status}>
              {t(`productItems.taskStatus.${status}` as const)}
            </option>
          ))}
        </Select>
        <VisuallyHidden>
          <label htmlFor="product-tasks-filter-priority">
            {t('productTasks.filterPriority')}
          </label>
        </VisuallyHidden>
        <Select
          id="product-tasks-filter-priority"
          className={styles.filterSelect}
          value={priorityFilter}
          onChange={(e) =>
            setPriorityFilter(e.target.value as ProductTaskPriority | 'all')
          }
        >
          <option value="all">{t('productTasks.priorityAll')}</option>
          {TASK_PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {t(`productTasks.priority.${priority}` as const)}
            </option>
          ))}
        </Select>
        <VisuallyHidden>
          <label htmlFor="product-tasks-filter-owner">
            {t('productTasks.filterOwner')}
          </label>
        </VisuallyHidden>
        <Select
          id="product-tasks-filter-owner"
          className={styles.filterSelect}
          value={ownerFilter}
          onChange={(e) => setOwnerFilter(e.target.value)}
        >
          <option value="all">{t('productTasks.ownerAll')}</option>
          <option value="unassigned">{t('productTasks.ownerNone')}</option>
          {memberships.map((m) => (
            <option key={m.id} value={m.id}>
              {m.userId}
            </option>
          ))}
        </Select>
        <span className={styles.spacer} />
        <Button variant="ghost" onClick={() => void reload()}>
          {t('productTasks.refresh')}
        </Button>
        <Button variant="primary" onClick={openCreate}>
          {t('productTasks.create')}
        </Button>
      </header>

      <div className={styles.body}>
        <div className={styles.listCard}>
          <div className={styles.listHead} aria-hidden>
            <span>#</span>
            <span>{t('productTasks.columnTitle')}</span>
            <span>{t('productTasks.filterStatus')}</span>
            <span>{t('productTasks.filterPriority')}</span>
            <span>{t('productTasks.filterOwner')}</span>
          </div>
          <div className={styles.list} role="listbox" aria-label={t('productTasks.title')}>
            {loading && tasks.length === 0 ? (
              <div className={styles.placeholderRow}>{t('productTasks.loading')}</div>
            ) : null}
            {!loading && error ? (
              <div className={styles.errorRow}>{error}</div>
            ) : null}
            {!loading && !error && filteredTasks.length === 0 ? (
              <div className={styles.placeholderRow}>{t('productTasks.empty')}</div>
            ) : null}
            {filteredTasks.map((task) => (
              <button
                key={task.id}
                type="button"
                className={`${styles.row}${
                  selectedId === task.id ? ` ${styles.rowSelected}` : ''
                }`}
                onClick={() => setSelectedId(task.id)}
                aria-current={selectedId === task.id ? 'true' : undefined}
                role="option"
                aria-selected={selectedId === task.id}
              >
                <span className={styles.rowNumber}>{task.readableNumber}</span>
                <span className={styles.rowTitle}>
                  <span className={styles.rowTitleText}>{task.title}</span>
                </span>
                <span
                  className={`${styles.statusBadge} ${statusBadgeClass(task.status)}`}
                >
                  {t(`productItems.taskStatus.${task.status}` as const)}
                </span>
                <span
                  className={`${styles.priorityBadge} ${priorityBadgeClass(task.priority)}`}
                >
                  {t(`productTasks.priority.${task.priority}` as const)}
                </span>
                <span
                  className={`${styles.ownerText}${
                    task.ownerMembershipId ? '' : ` ${styles.ownerNone}`
                  }`}
                >
                  {membershipLabel(task.ownerMembershipId)}
                </span>
              </button>
            ))}
          </div>
        </div>

        <DetailPane
          loading={detailLoading}
          detail={detail}
          draft={draft}
          memberships={memberships}
          detailError={detailError}
          onDraftChange={(patch) => setDraft((d) => (d ? { ...d, ...patch } : d))}
          onCommitTitle={onCommitTitle}
          onCommitPriority={onCommitPriority}
          onCommitStatus={onCommitStatus}
          onCommitOwner={onCommitOwner}
          onCommitDeliveryTargetKind={onCommitDeliveryTargetKind}
          onCommitDeliveryTarget={onCommitDeliveryTarget}
          onCommitAcceptance={onCommitAcceptance}
          onClearError={() => setDetailError(null)}
          onOpenLink={() => {
            setLinkError(null);
            setLinkDraft({ productItemId: '', kind: 'requirement' });
          }}
          onUnlink={onUnlink}
        />
      </div>

      {createDraft ? (
        <CreateDialog
          draft={createDraft}
          memberships={memberships}
          onChange={(patch) => setCreateDraft((d) => (d ? { ...d, ...patch } : d))}
          onClose={() => setCreateDraft(null)}
          onSubmit={submitCreate}
        />
      ) : null}
      {linkDraft && detail ? (
        <LinkDialog
          draft={linkDraft}
          error={linkError}
          productHeaders={productHeaders}
          existingKinds={detail.productItems.map((l) => l.kind)}
          onChange={(patch) =>
            setLinkDraft((d) => (d ? { ...d, ...patch } : d))
          }
          onClose={() => {
            setLinkDraft(null);
            setLinkError(null);
          }}
          onSubmit={onLink}
        />
      ) : null}
    </section>
  );
}

function statusBadgeClass(status: ProductTaskStatus): string {
  switch (status) {
    case 'pending':
      return styles.statusBadgePending ?? '';
    case 'in_progress':
      return styles.statusBadgeInProgress ?? '';
    case 'waiting':
      return styles.statusBadgeWaiting ?? '';
    case 'pending_acceptance':
      return styles.statusBadgePending_acceptance ?? '';
    case 'done':
      return styles.statusBadgeDone ?? '';
    case 'cancelled':
      return styles.statusBadgeCancelled ?? '';
  }
}

function priorityBadgeClass(priority: ProductTaskPriority): string {
  switch (priority) {
    case 'low':
      return styles.priorityBadgeLow ?? '';
    case 'medium':
      return styles.priorityBadgeMedium ?? '';
    case 'high':
      return styles.priorityBadgeHigh ?? '';
    case 'urgent':
      return styles.priorityBadgeUrgent ?? '';
  }
}

// ---------- detail pane ----------

interface DetailPaneProps {
  loading: boolean;
  detail: ProductTaskDetail | null;
  draft: DetailEdit | null;
  memberships: MembershipSummary[];
  detailError: string | null;
  onDraftChange: (patch: Partial<DetailEdit>) => void;
  onCommitTitle: () => Promise<void>;
  onCommitPriority: (priority: ProductTaskPriority) => Promise<void>;
  onCommitStatus: (status: ProductTaskStatus) => Promise<void>;
  onCommitOwner: (owner: string | null) => Promise<void>;
  onCommitDeliveryTargetKind: (value: string) => Promise<void>;
  onCommitDeliveryTarget: () => Promise<void>;
  onCommitAcceptance: () => Promise<void>;
  onClearError: () => void;
  onOpenLink: () => void;
  onUnlink: (productItemId: string) => Promise<void>;
}

function DetailPane(props: DetailPaneProps): ReactNode {
  const t = useT();
  const {
    loading,
    detail,
    draft,
    memberships,
    detailError,
    onDraftChange,
    onClearError,
    onOpenLink,
  } = props;

  if (loading) {
    return (
      <aside className={styles.detailCard} data-testid="product-tasks-detail">
        <p className={styles.detailLoading}>{t('productTasks.detailLoading')}</p>
      </aside>
    );
  }
  if (!detail || !draft) {
    return (
      <aside className={styles.detailCard} data-testid="product-tasks-detail">
        <p className={styles.detailPlaceholder}>{t('productTasks.detailSelectHint')}</p>
      </aside>
    );
  }

  return (
    <aside className={styles.detailCard} data-testid="product-tasks-detail">
      <div className={styles.detailHead}>
        <span className={styles.detailNumber}>{detail.readableNumber}</span>
        <div className={styles.detailField}>
          <VisuallyHidden>
            <label htmlFor="product-task-detail-title">
              {t('productTasks.fieldTitle')}
            </label>
          </VisuallyHidden>
          <Input
            id="product-task-detail-title"
            className={styles.detailTitleInput}
            value={draft.title}
            onChange={(e) => onDraftChange({ title: e.target.value })}
            onBlur={props.onCommitTitle}
          />
        </div>
        <div className={styles.detailBadges}>
          <span className={`${styles.statusBadge} ${statusBadgeClass(detail.status)}`}>
            {t(`productItems.taskStatus.${detail.status}` as const)}
          </span>
          <span
            className={`${styles.priorityBadge} ${priorityBadgeClass(detail.priority)}`}
          >
            {t(`productTasks.priority.${detail.priority}` as const)}
          </span>
        </div>
      </div>

      {detailError ? (
        <p className={styles.detailActionError} role="alert">
          {detailError}{' '}
          <Button variant="ghost" onClick={onClearError}>
            {t('common.close')}
          </Button>
        </p>
      ) : null}

      <div className={styles.detailMeta}>
        <div className={styles.detailField}>
          <label className={styles.detailFieldLabel} htmlFor="product-task-detail-status">
            {t('productTasks.fieldStatus')}
          </label>
          <Select
            id="product-task-detail-status"
            className={styles.detailFieldControl}
            value={draft.status}
            onChange={(e) =>
              props.onCommitStatus(e.target.value as ProductTaskStatus)
            }
          >
            {TASK_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`productItems.taskStatus.${status}` as const)}
              </option>
            ))}
          </Select>
        </div>

        <div className={styles.detailField}>
          <label
            className={styles.detailFieldLabel}
            htmlFor="product-task-detail-priority"
          >
            {t('productTasks.fieldPriority')}
          </label>
          <Select
            id="product-task-detail-priority"
            className={styles.detailFieldControl}
            value={draft.priority}
            onChange={(e) =>
              props.onCommitPriority(e.target.value as ProductTaskPriority)
            }
          >
            {TASK_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {t(`productTasks.priority.${priority}` as const)}
              </option>
            ))}
          </Select>
        </div>

        <div className={styles.detailField}>
          <label
            className={styles.detailFieldLabel}
            htmlFor="product-task-detail-owner"
          >
            {t('productTasks.fieldOwner')}
          </label>
          <Select
            id="product-task-detail-owner"
            className={styles.detailFieldControl}
            value={draft.ownerMembershipId ?? 'unassigned'}
            onChange={(e) =>
              props.onCommitOwner(
                e.target.value === 'unassigned' ? null : e.target.value,
              )
            }
          >
            <option value="unassigned">{t('productTasks.ownerNone')}</option>
            {memberships.map((m) => (
              <option key={m.id} value={m.id}>
                {m.userId}
              </option>
            ))}
          </Select>
        </div>

        <div className={styles.detailField}>
          <label
            className={styles.detailFieldLabel}
            htmlFor="product-task-detail-delivery-kind"
          >
            {t('productTasks.fieldDeliveryTargetKind')}
          </label>
          <Select
            id="product-task-detail-delivery-kind"
            className={styles.detailFieldControl}
            value={draft.deliveryTargetKind ?? ''}
            onChange={(e) => props.onCommitDeliveryTargetKind(e.target.value)}
          >
            <option value="">{t('productTasks.deliveryTargetKindNone')}</option>
            {DELIVERY_TARGET_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {t(`productTasks.deliveryTargetKind.${kind}` as const)}
              </option>
            ))}
          </Select>
        </div>

        <div className={`${styles.detailField} ${styles.detailFieldWide}`}>
          <label
            className={styles.detailFieldLabel}
            htmlFor="product-task-detail-delivery"
          >
            {t('productTasks.fieldDeliveryTarget')}
          </label>
          <Input
            id="product-task-detail-delivery"
            className={styles.detailFieldControl}
            value={draft.deliveryTarget}
            onChange={(e) => onDraftChange({ deliveryTarget: e.target.value })}
            onBlur={props.onCommitDeliveryTarget}
            placeholder={t('productTasks.fieldDeliveryTargetPlaceholder')}
          />
        </div>

        <div className={`${styles.detailField} ${styles.detailFieldWide}`}>
          <label
            className={styles.detailFieldLabel}
            htmlFor="product-task-detail-acceptance"
          >
            {t('productTasks.fieldAcceptance')}
          </label>
          <Textarea
            id="product-task-detail-acceptance"
            className={styles.detailTextarea}
            value={draft.acceptanceCriteria}
            onChange={(e) => onDraftChange({ acceptanceCriteria: e.target.value })}
            onBlur={props.onCommitAcceptance}
            placeholder={t('productTasks.fieldAcceptancePlaceholder')}
          />
        </div>
      </div>

      <LinkedProductItems
        detail={detail}
        onOpenLink={onOpenLink}
        onUnlink={props.onUnlink}
      />
    </aside>
  );
}

// ---------- linked items ----------

interface LinkedProductItemsProps {
  detail: ProductTaskDetail;
  onOpenLink: () => void;
  onUnlink: (productItemId: string) => Promise<void>;
}

function LinkedProductItems(props: LinkedProductItemsProps): ReactNode {
  const t = useT();
  const { detail, onOpenLink, onUnlink } = props;
  return (
    <div className={styles.linkedSection}>
      <div className={styles.linkedHead}>
        <span className={styles.linkedTitle}>{t('productTasks.linkedTitle')}</span>
        <Button variant="primary-ghost" onClick={onOpenLink}>
          {t('productTasks.linkAction')}
        </Button>
      </div>
      {detail.productItems.length === 0 ? (
        <p className={styles.linkedEmpty}>{t('productTasks.linkedEmpty')}</p>
      ) : null}
      {detail.productItems.map((link) => (
        <div key={link.productItemId} className={styles.linkedRow}>
          <div className={styles.linkedRowMain}>
            <span
              className={`${styles.linkedKindBadge} ${
                link.kind === 'bug'
                  ? styles.linkedKindBug
                  : styles.linkedKindRequirement
              }`}
            >
              {t(`productItems.kind.${link.kind}` as const)}
            </span>
            <span className={styles.linkedNumber}>{link.readableNumber}</span>
          </div>
          <Button
            variant="ghost"
            onClick={() => void onUnlink(link.productItemId)}
          >
            {t('productTasks.unlink')}
          </Button>
        </div>
      ))}
    </div>
  );
}

// ---------- create dialog ----------

interface CreateDialogProps {
  draft: CreateDraft;
  memberships: MembershipSummary[];
  onChange: (patch: Partial<CreateDraft>) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

function CreateDialog(props: CreateDialogProps): ReactNode {
  const t = useT();
  const { draft, memberships, onChange, onClose, onSubmit } = props;
  return (
    <Dialog
      onClose={onClose}
      ariaLabel={t('productTasks.createTitle')}
      data-testid="product-tasks-create-dialog"
    >
      <form className={styles.dialog} onSubmit={onSubmit}>
        <DialogTitle>{t('productTasks.createTitle')}</DialogTitle>
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="product-task-create-title">
            {t('productTasks.fieldTitle')}
          </label>
          <Input
            id="product-task-create-title"
            autoFocus
            value={draft.title}
            onChange={(e) => onChange({ title: e.target.value })}
            placeholder={t('productTasks.fieldTitlePlaceholder')}
          />
        </div>
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="product-task-create-priority">
            {t('productTasks.fieldPriority')}
          </label>
          <Select
            id="product-task-create-priority"
            value={draft.priority}
            onChange={(e) =>
              onChange({ priority: e.target.value as ProductTaskPriority })
            }
          >
            {TASK_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {t(`productTasks.priority.${priority}` as const)}
              </option>
            ))}
          </Select>
        </div>
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="product-task-create-owner">
            {t('productTasks.fieldOwner')}
          </label>
          <Select
            id="product-task-create-owner"
            value={draft.ownerMembershipId ?? 'unassigned'}
            onChange={(e) =>
              onChange({
                ownerMembershipId:
                  e.target.value === 'unassigned' ? null : e.target.value,
              })
            }
          >
            <option value="unassigned">{t('productTasks.ownerNone')}</option>
            {memberships.map((m) => (
              <option key={m.id} value={m.id}>
                {m.userId}
              </option>
            ))}
          </Select>
        </div>
        <div className={styles.dialogActions}>
          <Button variant="ghost" type="button" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit">
            {t('productTasks.createSubmit')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

// ---------- link dialog ----------

interface LinkDialogProps {
  draft: LinkDraft;
  error: string | null;
  productHeaders: ProductHeaders;
  existingKinds: ProductItemKind[];
  onChange: (patch: Partial<LinkDraft>) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

function LinkDialog(props: LinkDialogProps): ReactNode {
  const t = useT();
  const {
    draft,
    error,
    productHeaders,
    existingKinds,
    onChange,
    onClose,
    onSubmit,
  } = props;
  const [itemOptions, setItemOptions] = useState<ProductItemSummary[]>([]);
  const [itemsLoading, setItemsLoading] = useState(false);

  // Filter the available product items to those whose kind matches the
  // picked link kind, so the dropdown only shows candidates that could
  // actually be linked. The list is workspace-scoped via headers.
  useEffect(() => {
    let cancelled = false;
    setItemsLoading(true);
    void (async () => {
      const items = await listProductItems(productHeaders, { kind: draft.kind });
      if (cancelled) return;
      setItemOptions(items);
      setItemsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [draft.kind, productHeaders]);

  const kindAlreadyLinked = existingKinds.includes(draft.kind);

  return (
    <Dialog
      onClose={onClose}
      ariaLabel={t('productTasks.linkTitle')}
      data-testid="product-tasks-link-dialog"
    >
      <form className={styles.dialog} onSubmit={onSubmit}>
        <DialogTitle>{t('productTasks.linkTitle')}</DialogTitle>
        {kindAlreadyLinked ? (
          <p className={styles.linkConflict} role="alert">
            {t('productTasks.linkConflictExisting', {
              kind: t(`productItems.kind.${draft.kind}` as const),
            })}
          </p>
        ) : null}
        {error ? (
          <p className={styles.linkConflict} role="alert">
            {error}
          </p>
        ) : null}
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="product-task-link-kind">
            {t('productTasks.linkKind')}
          </label>
          <Select
            id="product-task-link-kind"
            value={draft.kind}
            onChange={(e) => {
              onChange({ kind: e.target.value as ProductItemKind });
            }}
          >
            <option value="requirement">
              {t('productItems.kind.requirement')}
            </option>
            <option value="bug">{t('productItems.kind.bug')}</option>
          </Select>
        </div>
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="product-task-link-item">
            {t('productTasks.linkItem')}
          </label>
          <Select
            id="product-task-link-item"
            value={draft.productItemId}
            onChange={(e) => onChange({ productItemId: e.target.value })}
            disabled={itemsLoading || kindAlreadyLinked}
          >
            <option value="">
              {itemsLoading
                ? t('productTasks.linkItemLoading')
                : t('productTasks.linkItemPlaceholder')}
            </option>
            {itemOptions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.readableNumber}
              </option>
            ))}
          </Select>
        </div>
        <div className={styles.dialogActions}>
          <Button variant="ghost" type="button" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={!draft.productItemId || kindAlreadyLinked}
          >
            {t('productTasks.linkSubmit')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
