// Product items list view — the rail destination behind `/product-items`.
//
// Layout: a sticky toolbar (kind / lifecycle / owner / label filters + a
// search input + create buttons), a two-column body (list / detail) on
// wide viewports, stacked on narrow. The detail pane is mounted by
// `<ProductItemDetailView>` (Task 18); the optional `renderItemDetail`
// prop remains as a legacy override.
//
// All strings flow through `useT()` (Task 16 added the base keys; Tasks
// 17/18 extend them). The data layer lives in `state/product-items`;
// callers pass the `useProductHeaders()` bag in so plain async functions
// never read a React hook directly.

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Button, Dialog, DialogTitle, Input, Select } from '@open-design/components';
import type {
  Label,
  ProductItemDetail,
  ProductItemKind,
  ProductItemLifecycleState,
  ProductItemSummary,
} from '@open-design/contracts';
import { useProductContext, useProductHeaders } from '../providers/product-context';
import { useT } from '../i18n';
import {
  activateProductItem,
  archiveProductItem,
  closeProductItem,
  createBug,
  createRequirement,
  getProductItemDetail,
  listLabels,
  listProductItems,
  listWorkspaceMemberships,
  restoreProductItem,
  setProductItemLabels,
  setProductItemOwner,
  splitTask,
  type MembershipSummary,
  type ProductHeaders,
} from '../state/product-items';
import { ProductItemDetailView } from './ProductItemDetailView';
import styles from './ProductItemsView.module.css';

interface CreateDraft {
  kind: ProductItemKind;
  body: string;
}

interface Props {
  /**
   * Optional detail-renderer override. Defaults to `<ProductItemDetailView>`.
   * Tests or alternative surfaces can substitute a custom renderer here;
   * the prop is typed so the call site stays a single-line swap.
   */
  renderItemDetail?: (item: ProductItemDetail) => ReactNode;
}

export function ProductItemsView({ renderItemDetail }: Props) {
  const t = useT();
  const productHeaders = useProductHeaders();
  const { membershipId, workspaceId } = useProductContext();
  const hasMembership = Boolean(membershipId) || Boolean(workspaceId);

  const [items, setItems] = useState<ProductItemSummary[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [memberships, setMemberships] = useState<MembershipSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ProductItemDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<ProductItemKind | 'all'>('all');
  const [lifecycleFilter, setLifecycleFilter] =
    useState<ProductItemLifecycleState | 'all'>('all');
  const [ownerFilter, setOwnerFilter] = useState<string>('all');
  const [labelFilter, setLabelFilter] = useState<string>('all');
  const [createDraft, setCreateDraft] = useState<CreateDraft | null>(null);

  // ---------- data loading ----------

  const reload = useCallback(async () => {
    if (!hasMembership) {
      setItems([]);
      setLabels([]);
      setMemberships([]);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const filter: Parameters<typeof listProductItems>[1] = {};
      if (kindFilter !== 'all') filter.kind = kindFilter;
      if (lifecycleFilter !== 'all') filter.lifecycle = lifecycleFilter;
      if (ownerFilter !== 'all') filter.ownerMembershipId = ownerFilter;
      const [list, lbls, mems] = await Promise.all([
        listProductItems(productHeaders, filter),
        listLabels(productHeaders),
        workspaceId ? listWorkspaceMemberships(productHeaders, workspaceId) : Promise.resolve([]),
      ]);
      // The label filter is applied client-side: the daemon does not yet
      // expose a `?label=` query (label scoping is by workspace, not item),
      // so we narrow here after the fetch. Cheap on the list sizes this
      // surface handles; revisit if a workspace ever grows past hundreds.
      const narrowed =
        labelFilter === 'all'
          ? list
          : list.filter((item) => item.labels.some((label) => label.id === labelFilter));
      setItems(narrowed);
      setLabels(lbls);
      setMemberships(mems);
    } catch {
      setError(t('productItems.error'));
    } finally {
      setLoading(false);
    }
  }, [
    hasMembership,
    kindFilter,
    lifecycleFilter,
    ownerFilter,
    labelFilter,
    productHeaders,
    t,
    workspaceId,
  ]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // ---------- detail loading ----------

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    if (!hasMembership) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    void (async () => {
      const item = await getProductItemDetail(productHeaders, selectedId);
      if (cancelled) return;
      setDetail(item);
      setDetailLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [hasMembership, productHeaders, selectedId]);

  // ---------- detail refetch on write failure ----------
  //
  // The lifecycle/owner/labels/split handlers below resolve `false` on any
  // write failure — including a 409 optimistic-version conflict. Without a
  // refetch, the detail state would keep holding the stale `item.version`,
  // so the user's very next retry would send the same stale version and
  // fail again. `refetchDetail` pulls a fresh detail (with a fresh
  // `version`) for the currently-selected item so the next attempt
  // succeeds. The error banner still surfaces in the detail view — this is
  // strictly a data refresh so the retry has the right version.
  //
  // Because `ProductItemDetailView` only renders for the selected item,
  // `selectedId` is always the item a failing handler just acted on.
  const refetchDetail = useCallback(async () => {
    if (!selectedId || !hasMembership) return;
    try {
      const item = await getProductItemDetail(productHeaders, selectedId);
      setDetail(item);
    } catch {
      // Fail-soft: leave the existing detail state intact. The error
      // banner in the detail view already tells the user to retry.
    }
  }, [hasMembership, productHeaders, selectedId]);

  // ---------- derived labels ----------

  const labelLookup = useMemo(() => {
    const map = new Map<string, Label>();
    for (const label of labels) map.set(label.id, label);
    return map;
  }, [labels]);

  const membershipLabel = useCallback(
    (id: string | null): string => {
      if (!id) return t('productItems.ownerNone');
      const mem = memberships.find((m) => m.id === id);
      if (!mem) return id;
      return mem.userId;
    },
    [memberships, t],
  );

  const filteredBySearch = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const hay = [item.readableNumber.toLowerCase()].join(' ');
      return hay.includes(q);
    });
  }, [items, search]);

  // ---------- create ----------

  const openCreate = useCallback((kind: ProductItemKind) => {
    setCreateDraft({ kind, body: '' });
  }, []);

  const submitCreate = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!createDraft) return;
      const body = createDraft.body.trim();
      if (!body) return;
      const headers = productHeaders;
      const created =
        createDraft.kind === 'requirement'
          ? await createRequirement(headers, { goal: body })
          : await createBug(headers, { symptom: body });
      if (created) {
        setCreateDraft(null);
        await reload();
        setSelectedId(created.id);
      }
    },
    [createDraft, productHeaders, reload],
  );

  // ---------- list-item lifecycle actions ----------
  //
  // These thin wrappers keep the detail view's action buttons declarative
  // and fold the canonical "reload after action" + "select" pattern so the
  // UI never holds a stale version after a write. Each writer resolves
  // `true` on success so the detail view can surface a fresh error when
  // the daemon rejects (including 409 optimistic-version conflicts). On
  // failure (`false`), the wrapper ALSO refetches the detail via
  // `refetchDetail` so the user's next attempt reads a fresh `version`
  // instead of the stale one that just failed; the inline error banner in
  // the detail view is still surfaced by `ProductItemDetailView`.

  const refreshAfter = useCallback(
    async (nextSelectedId?: string | null) => {
      await reload();
      if (nextSelectedId !== undefined) setSelectedId(nextSelectedId);
    },
    [reload],
  );

  const onActivate = useCallback(
    async (
      item: ProductItemSummary,
      ownerMembershipId: string | null,
    ): Promise<boolean> => {
      const updated = await activateProductItem(productHeaders, item.id, ownerMembershipId);
      if (updated) {
        await refreshAfter(updated.id);
        return true;
      }
      await refetchDetail();
      return false;
    },
    [productHeaders, refreshAfter, refetchDetail],
  );

  const onClose = useCallback(
    async (item: ProductItemSummary, resolution: string): Promise<boolean> => {
      const updated = await closeProductItem(
        productHeaders,
        item.id,
        item.version,
        resolution,
      );
      if (updated) {
        await refreshAfter(updated.id);
        return true;
      }
      await refetchDetail();
      return false;
    },
    [productHeaders, refreshAfter, refetchDetail],
  );

  const onArchive = useCallback(
    async (item: ProductItemSummary): Promise<boolean> => {
      const updated = await archiveProductItem(productHeaders, item.id, item.version);
      if (updated) {
        await refreshAfter(updated.id);
        return true;
      }
      await refetchDetail();
      return false;
    },
    [productHeaders, refreshAfter, refetchDetail],
  );

  const onRestore = useCallback(
    async (
      item: ProductItemSummary,
      reason: string,
      ownerMembershipId: string,
    ): Promise<boolean> => {
      const updated = await restoreProductItem(
        productHeaders,
        item.id,
        item.version,
        reason,
        ownerMembershipId,
      );
      if (updated) {
        await refreshAfter(updated.id);
        return true;
      }
      await refetchDetail();
      return false;
    },
    [productHeaders, refreshAfter, refetchDetail],
  );

  const onSetOwner = useCallback(
    async (
      item: ProductItemSummary,
      ownerMembershipId: string | null,
    ): Promise<boolean> => {
      const updated = await setProductItemOwner(
        productHeaders,
        item.id,
        item.version,
        ownerMembershipId,
      );
      if (updated) {
        await refreshAfter(updated.id);
        return true;
      }
      await refetchDetail();
      return false;
    },
    [productHeaders, refreshAfter, refetchDetail],
  );

  const onSetLabels = useCallback(
    async (item: ProductItemSummary, labelIds: string[]): Promise<boolean> => {
      const result = await setProductItemLabels(
        productHeaders,
        item.id,
        item.version,
        labelIds,
      );
      if (result) {
        await refreshAfter(result.productItem.id);
        return true;
      }
      await refetchDetail();
      return false;
    },
    [productHeaders, refreshAfter, refetchDetail],
  );

  const onSplitTask = useCallback(
    async (item: ProductItemSummary, title: string): Promise<boolean> => {
      const task = await splitTask(productHeaders, item.id, title);
      if (task) {
        await refreshAfter(item.id);
        return true;
      }
      await refetchDetail();
      return false;
    },
    [productHeaders, refreshAfter, refetchDetail],
  );

  // ---------- render ----------

  if (!hasMembership) {
    return (
      <section className={styles.shell} data-testid="product-items-view">
        <header className={styles.toolbar}>
          <h1 className={styles.toolbarTitle}>{t('productItems.title')}</h1>
        </header>
        <p className={styles.noMembership}>{t('productItems.noMembership')}</p>
      </section>
    );
  }

  return (
    <section className={styles.shell} data-testid="product-items-view">
      <header className={styles.toolbar}>
        <h1 className={styles.toolbarTitle}>{t('productItems.title')}</h1>
        <Input
          className={styles.search}
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('productItems.searchPlaceholder')}
          aria-label={t('productItems.searchPlaceholder')}
        />
        <label className="sr-only" htmlFor="product-items-filter-kind">
          {t('productItems.filterKind')}
        </label>
        <Select
          id="product-items-filter-kind"
          className={styles.filterSelect}
          value={kindFilter}
          onChange={(e) =>
            setKindFilter(e.target.value as ProductItemKind | 'all')
          }
        >
          <option value="all">{t('productItems.kindAll')}</option>
          <option value="requirement">{t('productItems.kind.requirement')}</option>
          <option value="bug">{t('productItems.kind.bug')}</option>
        </Select>
        <label className="sr-only" htmlFor="product-items-filter-lifecycle">
          {t('productItems.filterLifecycle')}
        </label>
        <Select
          id="product-items-filter-lifecycle"
          className={styles.filterSelect}
          value={lifecycleFilter}
          onChange={(e) =>
            setLifecycleFilter(e.target.value as ProductItemLifecycleState | 'all')
          }
        >
          <option value="all">{t('productItems.lifecycleAll')}</option>
          <option value="draft">{t('productItems.lifecycle.draft')}</option>
          <option value="active">{t('productItems.lifecycle.active')}</option>
          <option value="closed">{t('productItems.lifecycle.closed')}</option>
          <option value="archived">{t('productItems.lifecycle.archived')}</option>
        </Select>
        <label className="sr-only" htmlFor="product-items-filter-owner">
          {t('productItems.filterOwner')}
        </label>
        <Select
          id="product-items-filter-owner"
          className={styles.filterSelect}
          value={ownerFilter}
          onChange={(e) => setOwnerFilter(e.target.value)}
        >
          <option value="all">{t('productItems.ownerAll')}</option>
          <option value="unassigned">{t('productItems.ownerNone')}</option>
          {memberships.map((m) => (
            <option key={m.id} value={m.id}>
              {m.userId}
            </option>
          ))}
        </Select>
        <label className="sr-only" htmlFor="product-items-filter-label">
          {t('productItems.filterLabel')}
        </label>
        <Select
          id="product-items-filter-label"
          className={styles.filterSelect}
          value={labelFilter}
          onChange={(e) => setLabelFilter(e.target.value)}
        >
          <option value="all">{t('productItems.labelAll')}</option>
          {labels.map((label) => (
            <option key={label.id} value={label.id}>
              {label.name}
            </option>
          ))}
        </Select>
        <span className={styles.spacer} />
        <Button variant="ghost" onClick={() => void reload()}>
          {t('productItems.refresh')}
        </Button>
        <Button variant="primary-ghost" onClick={() => openCreate('requirement')}>
          {t('productItems.createRequirement')}
        </Button>
        <Button variant="primary" onClick={() => openCreate('bug')}>
          {t('productItems.createBug')}
        </Button>
      </header>

      <div className={styles.body}>
        <div className={styles.listCard}>
          <div className={styles.listHead} aria-hidden>
            <span>#</span>
            <span>{t('productItems.title')}</span>
            <span>{t('productItems.filterLifecycle')}</span>
            <span>{t('productItems.filterOwner')}</span>
          </div>
          <div className={styles.list} role="listbox" aria-label={t('productItems.title')}>
            {loading && items.length === 0 ? (
              <div className={styles.placeholderRow}>{t('productItems.loading')}</div>
            ) : null}
            {!loading && error ? (
              <div className={styles.errorRow}>{error}</div>
            ) : null}
            {!loading && !error && filteredBySearch.length === 0 ? (
              <div className={styles.placeholderRow}>{t('productItems.empty')}</div>
            ) : null}
            {filteredBySearch.map((item) => {
              const kindLabel =
                item.kind === 'requirement'
                  ? t('productItems.kind.requirement')
                  : t('productItems.kind.bug');
              const lifecycleLabelKey = `productItems.lifecycle.${item.lifecycleState}` as const;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`${styles.row}${
                    selectedId === item.id ? ` ${styles.rowSelected}` : ''
                  }`}
                  onClick={() => setSelectedId(item.id)}
                  aria-current={selectedId === item.id ? 'true' : undefined}
                  role="option"
                  aria-selected={selectedId === item.id}
                >
                  <span className={styles.rowNumber}>{item.readableNumber}</span>
                  <span className={styles.rowTitle}>
                    <span className={styles.rowTitleText}>
                      {/* Readable number already shown in its own column; show kind + labels here. */}
                      <span className={styles.rowKindBadges}>
                        <span
                          className={`${styles.kindBadge} ${
                            item.kind === 'bug' ? styles.kindBug : styles.kindRequirement
                          }`}
                        >
                          {kindLabel}
                        </span>
                        {item.labels.map((label) => (
                          <span key={label.id} className={styles.labelChip}>
                            {label.name}
                          </span>
                        ))}
                      </span>
                    </span>
                  </span>
                  <span
                    className={`${styles.lifecycleBadge} ${lifecycleBadgeClass(item.lifecycleState)}`}
                  >
                    {t(lifecycleLabelKey)}
                  </span>
                  <span
                    className={`${styles.ownerText}${
                      item.ownerMembershipId ? '' : ` ${styles.ownerNone}`
                    }`}
                  >
                    {membershipLabel(item.ownerMembershipId)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <DetailPane
          loading={detailLoading}
          detail={detail}
          renderItemDetail={renderItemDetail}
          membershipLabel={membershipLabel}
          onClose={onClose}
          onActivate={onActivate}
          onArchive={onArchive}
          onRestore={onRestore}
          onSetOwner={onSetOwner}
          onSetLabels={onSetLabels}
          onSplitTask={onSplitTask}
          labels={labels}
          memberships={memberships}
        />
      </div>

      {createDraft ? (
        <CreateDialog
          draft={createDraft}
          onChange={(body) => setCreateDraft({ ...createDraft, body })}
          onClose={() => setCreateDraft(null)}
          onSubmit={submitCreate}
        />
      ) : null}
    </section>
  );
}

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

interface DetailPaneProps {
  loading: boolean;
  detail: ProductItemDetail | null;
  renderItemDetail?: (item: ProductItemDetail) => ReactNode;
  membershipLabel: (id: string | null) => string;
  labels: Label[];
  memberships: MembershipSummary[];
  onClose: (item: ProductItemSummary, resolution: string) => Promise<boolean>;
  onActivate: (
    item: ProductItemSummary,
    ownerMembershipId: string | null,
  ) => Promise<boolean>;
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

/**
 * Detail pane. Mounts `<ProductItemDetailView>` (Task 18) when an item is
 * selected. The narrow prop surface keeps the swap boundary explicit: this
 * file owns list-only responsibilities and the detail view lives next door.
 * The optional `renderItemDetail` override remains as a legacy escape hatch.
 */
function DetailPane(props: DetailPaneProps): ReactNode {
  const t = useT();
  const { loading, detail } = props;
  if (loading) {
    return (
      <aside className={styles.detailCard} data-testid="product-items-detail">
        <p className={styles.detailLoading}>{t('productItems.detailLoading')}</p>
      </aside>
    );
  }
  if (!detail) {
    return (
      <aside className={styles.detailCard} data-testid="product-items-detail">
        <p className={styles.detailPlaceholder}>{t('productItems.detailSelectHint')}</p>
      </aside>
    );
  }
  // Allow a caller to override rendering (legacy escape hatch from Task 17);
  // otherwise drop in the Task 18 detail view.
  if (props.renderItemDetail) return props.renderItemDetail(detail);

  return (
    <ProductItemDetailView
      item={detail}
      labels={props.labels}
      memberships={props.memberships}
      membershipLabel={props.membershipLabel}
      onActivate={props.onActivate}
      onClose={props.onClose}
      onArchive={props.onArchive}
      onRestore={props.onRestore}
      onSetOwner={props.onSetOwner}
      onSetLabels={props.onSetLabels}
      onSplitTask={props.onSplitTask}
    />
  );
}

interface CreateDialogProps {
  draft: CreateDraft;
  onChange: (body: string) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

function CreateDialog({ draft, onChange, onClose, onSubmit }: CreateDialogProps): ReactNode {
  const t = useT();
  const isRequirement = draft.kind === 'requirement';
  return (
    <Dialog
      onClose={onClose}
      ariaLabel={
        isRequirement
          ? t('productItems.createRequirementTitle')
          : t('productItems.createBugTitle')
      }
      data-testid="product-items-create-dialog"
    >
      <form className={styles.dialog} onSubmit={onSubmit}>
        <DialogTitle>
          {isRequirement
            ? t('productItems.createRequirementTitle')
            : t('productItems.createBugTitle')}
        </DialogTitle>
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="product-items-create-body">
            {isRequirement
              ? t('productItems.createRequirementGoalLabel')
              : t('productItems.createBugSymptomLabel')}
          </label>
          <Input
            id="product-items-create-body"
            autoFocus
            value={draft.body}
            onChange={(e) => onChange(e.target.value)}
            placeholder={
              isRequirement
                ? t('productItems.createRequirementGoalPlaceholder')
                : t('productItems.createBugSymptomPlaceholder')
            }
          />
        </div>
        <div className={styles.dialogActions}>
          <Button variant="ghost" type="button" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit">
            {t('productItems.createSubmit')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
