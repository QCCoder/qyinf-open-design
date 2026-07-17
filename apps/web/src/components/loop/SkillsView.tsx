// CXIN Loop — Workspace Skills view (native OD styling).
//
// Two sections backed by /api/skill-plugins and
// /api/workspaces/:id/skill-installations:
//   (a) Library — global skill plugins (`fetchSkillPlugins`), each showing
//       name / description / sourceKind. Includes an "import from scan"
//       sub-section listing OD's discoverable SKILL.md skills
//       (`fetchScanSkills` → GET /api/skills) with an Import button that
//       pulls a scan skill into the loop library (`importScanSkill`).
//   (b) Installations — workspace-scoped installs
//       (`fetchSkillInstallations`). An install form picks a library item's
//       current version (`installSkill`), and each row has an enable/disable
//       toggle (PUT `updateSkillInstallation`) and uninstall (DELETE
//       `deleteSkillInstallation`). Library item names are joined onto
//       installation rows via `libraryItemId` so the row shows a
//       human-readable skill name instead of a UUID.
//
// Styling uses global OD classes (tab-panel / automations-saved /
// automation-row / tab-panel-toolbar / design-card-tag / tab-empty) — no CSS Module.

import { useCallback, useEffect, useMemo, useState } from 'react';

import { Button, Select } from '@open-design/components';
import type {
  SkillPluginLibraryItem,
  SkillSummary,
  WorkspaceSkillInstallation,
} from '@open-design/contracts';

import { useT } from '../../i18n';
import {
  deleteSkillInstallation,
  fetchScanSkills,
  fetchSkillInstallations,
  fetchSkillPlugins,
  importScanSkill,
  installSkill,
  updateSkillInstallation,
} from '../../providers/loop';

interface Props {
  workspaceId: string;
}

export default function SkillsView({ workspaceId }: Props) {
  const t = useT();

  const [library, setLibrary] = useState<SkillPluginLibraryItem[]>([]);
  const [installations, setInstallations] = useState<WorkspaceSkillInstallation[]>([]);
  const [scanSkills, setScanSkills] = useState<SkillSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // Install form state.
  const [selectedItemId, setSelectedItemId] = useState('');
  const [installing, setInstalling] = useState(false);

  // Per-row in-flight markers (disable the active row's button).
  const [importingId, setImportingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [uninstallingId, setUninstallingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(false);
    try {
      const [lib, insts, scans] = await Promise.all([
        fetchSkillPlugins(),
        fetchSkillInstallations(workspaceId),
        fetchScanSkills(),
      ]);
      setLibrary(lib);
      setInstallations(insts);
      setScanSkills(scans);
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

  // Library item id → name, for resolving installation rows.
  const libraryNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const item of library) m.set(item.id, item.name);
    return m;
  }, [library]);

  const installedItemIds = useMemo(
    () => new Set(installations.map((i) => i.libraryItemId)),
    [installations],
  );

  // Items eligible to install: have a current version and aren't already
  // installed in this workspace (the server rejects duplicate installs).
  const installable = useMemo(
    () => library.filter((i) => i.currentVersionId && !installedItemIds.has(i.id)),
    [library, installedItemIds],
  );

  // Keep the install-form selection valid as the installable set changes:
  // clear it when empty, otherwise force it onto the first installable item
  // whenever the current selection is no longer installable.
  useEffect(() => {
    if (installable.length === 0) {
      if (selectedItemId !== '') setSelectedItemId('');
      return;
    }
    const first = installable[0];
    if (first && !installable.some((i) => i.id === selectedItemId)) {
      setSelectedItemId(first.id);
    }
  }, [installable, selectedItemId]);

  async function handleInstall() {
    const item = library.find((i) => i.id === selectedItemId);
    if (!item || !item.currentVersionId || installing) return;
    setInstalling(true);
    try {
      const inst = await installSkill(workspaceId, item.id, item.currentVersionId);
      if (inst) {
        setSelectedItemId('');
        await load();
      }
    } finally {
      setInstalling(false);
    }
  }

  async function handleImport(skillId: string) {
    if (importingId) return;
    setImportingId(skillId);
    try {
      const res = await importScanSkill(skillId);
      if (res) await load();
    } finally {
      setImportingId(null);
    }
  }

  async function handleToggle(inst: WorkspaceSkillInstallation) {
    if (togglingId) return;
    setTogglingId(inst.id);
    try {
      const next = await updateSkillInstallation(workspaceId, inst.id, inst.enabled === 0);
      if (next) {
        setInstallations((prev) => prev.map((x) => (x.id === next.id ? next : x)));
      }
    } finally {
      setTogglingId(null);
    }
  }

  async function handleUninstall(inst: WorkspaceSkillInstallation) {
    if (uninstallingId) return;
    setUninstallingId(inst.id);
    try {
      const ok = await deleteSkillInstallation(workspaceId, inst.id);
      if (ok) {
        setInstallations((prev) => prev.filter((x) => x.id !== inst.id));
      }
    } finally {
      setUninstallingId(null);
    }
  }

  const busy = loading;
  const scanBody = busy ? null : error ? null : scanSkills.length === 0 ? (
    <div className="tab-empty">{t('loop.skills.none')}</div>
  ) : (
    <ul className="automations-saved__list">
      {scanSkills.map((skill) => (
        <li key={skill.id} className="automation-row">
          <div className="automation-row__main">
            <div className="automation-row__content">
              <p className="automation-row__title">{skill.name}</p>
              <p>{skill.description}</p>
            </div>
          </div>
          <div className="automation-row__actions">
            <Button
              variant="default"
              onClick={() => void handleImport(skill.id)}
              disabled={importingId === skill.id}
            >
              {importingId === skill.id ? t('loop.common.loading') : t('loop.skills.import')}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="tab-panel">
      {/* --- Library + import-from-scan -------------------------------- */}
      <section className="automations-saved">
        <div className="automations-section-head">
          <span className="automations-section__label">{t('loop.skills.library')}</span>
        </div>
        {busy ? (
          <div className="tab-empty">{t('loop.common.loading')}</div>
        ) : error ? (
          <div className="tab-empty">
            <span>{t('loop.common.error')}</span>{' '}
            <Button variant="primary" onClick={() => void load()}>
              {t('loop.common.retry')}
            </Button>
          </div>
        ) : library.length === 0 ? (
          <div className="tab-empty">{t('loop.skills.none')}</div>
        ) : (
          <ul className="automations-saved__list">
            {library.map((item) => (
              <li key={item.id} className="automation-row">
                <div className="automation-row__main">
                  <div className="automation-row__content">
                    <p className="automation-row__title">{item.name}</p>
                    {item.description ? <p>{item.description}</p> : null}
                    <div className="automation-row__meta">
                      <span className="design-card-tag">{item.sourceKind}</span>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        {/* Import-from-scan sub-section: OD's discoverable SKILL.md skills,
            pulled into the loop library on demand. */}
        <div>
          <h3>{t('loop.skills.importScan')}</h3>
          {scanBody}
        </div>
      </section>

      {/* --- Workspace installations ---------------------------------- */}
      <section className="automations-saved">
        <div className="automations-section-head">
          <span className="automations-section__label">{t('loop.skills.installations')}</span>
        </div>

        {/* Install form — pick a library item; binds its current version. */}
        {installable.length > 0 ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleInstall();
            }}
          >
            <div className="tab-panel-toolbar">
              <div className="toolbar-left">
                <Select
                  aria-label={t('loop.skills.library')}
                  value={selectedItemId}
                  onChange={(e) => setSelectedItemId(e.target.value)}
                  disabled={installing}
                >
                  {installable.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="toolbar-right">
                <Button variant="primary" type="submit" disabled={installing || !selectedItemId}>
                  {installing ? t('loop.skills.installing') : t('loop.skills.install')}
                </Button>
              </div>
            </div>
          </form>
        ) : null}

        {installations.length === 0 ? (
          <div className="tab-empty">{t('loop.skills.none')}</div>
        ) : (
          <ul className="automations-saved__list">
            {installations.map((inst) => {
              const name = libraryNameById.get(inst.libraryItemId) ?? inst.libraryItemId;
              const enabled = inst.enabled !== 0;
              return (
                <li key={inst.id} className="automation-row">
                  <div className="automation-row__main">
                    <div className="automation-row__content">
                      <p className="automation-row__title">{name}</p>
                      <div className="automation-row__meta">
                        <span className="design-card-tag">
                          {enabled ? t('loop.skills.enabled') : t('loop.skills.disabled')}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="automation-row__actions">
                    <Button
                      variant="default"
                      onClick={() => void handleToggle(inst)}
                      disabled={togglingId === inst.id}
                    >
                      {togglingId === inst.id
                        ? t('loop.common.loading')
                        : enabled
                          ? t('loop.skills.disable')
                          : t('loop.skills.enable')}
                    </Button>
                    <Button
                      variant="default"
                      onClick={() => void handleUninstall(inst)}
                      disabled={uninstallingId === inst.id}
                    >
                      {uninstallingId === inst.id ? t('loop.common.loading') : t('loop.skills.uninstall')}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
