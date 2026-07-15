// CXIN Loop — new-user onboarding.
//
// Replaces the legacy OD-first welcome as the first-run entry point. The flow
// is intentionally Workspace-first: create the top-level container, optionally
// import project resources (each tagged with a purpose), optionally pick a
// runtime (Local CLI or BYOK — never Cloud/AMR), then land in the Workspace
// Overview. Resources and runtime are both skippable; completing the flow
// without them still yields a usable (empty) Workspace.
//
// This component deliberately does NOT render Open Design login, Cloud/AMR,
// newsletter, or Design-System-creation CTAs — those legacy onboarding
// funnels are out of scope for the Loop Agent first-run path.

import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

import { Button } from '@open-design/components';

import type { AgentInfo, ApiProtocol, AppConfig, ExecMode } from '../../types';
import type { ProviderModelsCache } from '../providerModelsCache';
import type {
  WorkspaceResource,
  WorkspaceResourcePurpose,
  WorkspaceResourceSourceType,
} from '@open-design/contracts';
import { useT } from '../../i18n';
import type { Dict } from '../../i18n/types';
import { createWorkspace, createWorkspaceResource } from '../../providers/loop';
import styles from './LoopOnboardingView.module.css';

type Step = 'workspace' | 'resources' | 'runtime' | 'done';

type RuntimeChoice = 'local' | 'byok' | 'later';

const PURPOSES: ReadonlyArray<WorkspaceResourcePurpose> = [
  'code',
  'knowledge',
  'design_brand',
  'other',
];
const SOURCE_TYPES: ReadonlyArray<WorkspaceResourceSourceType> = ['git', 'local'];

const PURPOSE_LABEL = {
  code: 'loop.onboarding.resources.purpose.code',
  knowledge: 'loop.onboarding.resources.purpose.knowledge',
  design_brand: 'loop.onboarding.resources.purpose.design_brand',
  other: 'loop.onboarding.resources.purpose.other',
} satisfies Record<WorkspaceResourcePurpose, keyof Dict>;

const SOURCE_TYPE_LABEL = {
  git: 'loop.onboarding.resources.sourceType.git',
  local: 'loop.onboarding.resources.sourceType.local',
} satisfies Record<WorkspaceResourceSourceType, keyof Dict>;

export interface LoopOnboardingViewProps {
  config: AppConfig;
  agents: AgentInfo[];
  agentsLoading?: boolean;
  daemonLive: boolean;
  providerModelsCache?: ProviderModelsCache;
  onProviderModelsCacheChange?: Dispatch<SetStateAction<ProviderModelsCache>>;
  onModeChange: (mode: ExecMode) => void;
  onAgentChange: (id: string) => void;
  onAgentModelChange: (id: string, choice: { model?: string; reasoning?: string }) => void;
  onApiProtocolChange: (protocol: ApiProtocol) => void;
  onApiModelChange: (model: string) => void;
  onConfigPersist: (cfg: AppConfig) => Promise<void> | void;
  onRefreshAgents: () => Promise<AgentInfo[]> | AgentInfo[];
  onComplete: (workspaceId: string) => void;
}

type DraftResource = {
  purpose: WorkspaceResourcePurpose | '';
  sourceType: WorkspaceResourceSourceType;
  sourceRef: string;
  displayName: string;
};

export function LoopOnboardingView(props: LoopOnboardingViewProps) {
  const { config, agents, onComplete } = props;
  const t = useT();

  const [step, setStep] = useState<Step>('workspace');
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [workspaceName, setWorkspaceName] = useState('');
  const [workspaceDescription, setWorkspaceDescription] = useState('');
  const [resources, setResources] = useState<WorkspaceResource[]>([]);
  const [draft, setDraft] = useState<DraftResource>({
    purpose: '',
    sourceType: 'local',
    sourceRef: '',
    displayName: '',
  });
  const [runtimeChoice, setRuntimeChoice] = useState<RuntimeChoice | null>(null);
  const [byokDraft, setByokDraft] = useState({ apiKey: '', baseUrl: '', model: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<keyof Dict | null>(null);

  async function createWorkspaceStep() {
    const name = workspaceName.trim();
    if (!name || busy) return;
    setBusy(true);
    setError(null);
    const ws = await createWorkspace(name);
    setBusy(false);
    if (!ws) {
      setError('loop.onboarding.error.workspace');
      return;
    }
    setWorkspaceId(ws.id);
    setStep('resources');
  }

  async function addResource() {
    if (!workspaceId || !draft.purpose || busy) return;
    if (!draft.sourceRef.trim()) {
      setError('loop.onboarding.error.resource');
      return;
    }
    setBusy(true);
    setError(null);
    const created = await createWorkspaceResource(workspaceId, {
      purpose: draft.purpose,
      sourceType: draft.sourceType,
      sourceRef: draft.sourceRef.trim(),
      ...(draft.displayName.trim() ? { displayName: draft.displayName.trim() } : {}),
    });
    setBusy(false);
    if (!created) {
      setError('loop.onboarding.error.resource');
      return;
    }
    setResources((prev) => [...prev, created]);
    setDraft({ purpose: '', sourceType: 'local', sourceRef: '', displayName: '' });
  }

  function selectLocalCli(agentId: string) {
    // Local CLI never routes through AMR; onboarding only offers real local CLIs.
    props.onModeChange('daemon');
    props.onAgentChange(agentId);
    setRuntimeChoice('local');
  }

  function saveByok() {
    const next: AppConfig = {
      ...config,
      mode: 'api',
      apiKey: byokDraft.apiKey.trim(),
      baseUrl: byokDraft.baseUrl.trim(),
      model: byokDraft.model.trim(),
    };
    props.onModeChange('api');
    props.onApiModelChange(next.model);
    void props.onConfigPersist(next);
    setRuntimeChoice('byok');
  }

  function finish() {
    if (workspaceId) onComplete(workspaceId);
  }

  return (
    <section className={styles.root} aria-label={t('loop.onboarding.title')}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t('loop.onboarding.title')}</h1>
        <p className={styles.subtitle}>{t('loop.onboarding.subtitle')}</p>
      </header>

      <div className={styles.card}>
        {step === 'workspace' ? (
          <div className={styles.body}>
            <h2 className={styles.stepTitle}>{t('loop.onboarding.workspace.title')}</h2>
            <p className={styles.lede}>{t('loop.onboarding.workspace.body')}</p>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{t('loop.onboarding.workspace.name')}</span>
              <input
                className={styles.input}
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                autoComplete="off"
              />
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{t('loop.onboarding.workspace.description')}</span>
              <input
                className={styles.input}
                value={workspaceDescription}
                onChange={(e) => setWorkspaceDescription(e.target.value)}
                autoComplete="off"
              />
            </label>
            {error ? <p className={styles.error}>{t(error)}</p> : null}
            <div className={styles.actions}>
              <Button variant="primary" onClick={createWorkspaceStep} disabled={!workspaceName.trim() || busy}>
                {t('loop.onboarding.next')}
              </Button>
            </div>
          </div>
        ) : step === 'resources' ? (
          <div className={styles.body}>
            <h2 className={styles.stepTitle}>{t('loop.onboarding.resources.title')}</h2>
            <p className={styles.lede}>{t('loop.onboarding.resources.body')}</p>

            <div className={styles.resourceForm}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{t('loop.onboarding.resources.purpose')}</span>
                <select
                  className={styles.input}
                  value={draft.purpose}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, purpose: e.target.value as WorkspaceResourcePurpose | '' }))
                  }
                >
                  <option value="">—</option>
                  {PURPOSES.map((p) => (
                    <option key={p} value={p}>
                      {t(PURPOSE_LABEL[p])}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{t('loop.onboarding.resources.sourceType')}</span>
                <select
                  className={styles.input}
                  value={draft.sourceType}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, sourceType: e.target.value as WorkspaceResourceSourceType }))
                  }
                >
                  {SOURCE_TYPES.map((s) => (
                    <option key={s} value={s}>
                      {t(SOURCE_TYPE_LABEL[s])}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{t('loop.onboarding.resources.sourceRef')}</span>
                <input
                  className={styles.input}
                  value={draft.sourceRef}
                  onChange={(e) => setDraft((d) => ({ ...d, sourceRef: e.target.value }))}
                  autoComplete="off"
                />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{t('loop.onboarding.resources.displayName')}</span>
                <input
                  className={styles.input}
                  value={draft.displayName}
                  onChange={(e) => setDraft((d) => ({ ...d, displayName: e.target.value }))}
                  autoComplete="off"
                />
              </label>
            </div>

            {error ? <p className={styles.error}>{t(error)}</p> : null}

            {resources.length > 0 ? (
              <ul className={styles.resourceList}>
                {resources.map((r) => (
                  <li key={r.id} className={styles.resourceRow}>
                    <strong>{t(PURPOSE_LABEL[r.purpose])}</strong>
                    <span>{r.displayName ?? r.sourceRef}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className={styles.actions}>
              <Button variant="ghost" onClick={addResource} disabled={!draft.purpose || busy}>
                {t('loop.onboarding.resources.add')}
              </Button>
              <Button variant="primary" onClick={() => setStep('runtime')}>
                {t('loop.onboarding.resources.skip')}
              </Button>
            </div>
          </div>
        ) : step === 'runtime' ? (
          <div className={styles.body}>
            <h2 className={styles.stepTitle}>{t('loop.onboarding.runtime.title')}</h2>
            <p className={styles.lede}>{t('loop.onboarding.runtime.body')}</p>

            <div className={styles.choiceGrid}>
              <button
                type="button"
                className={`${styles.choice} ${runtimeChoice === 'local' ? styles.choiceActive : ''}`}
                onClick={() => setRuntimeChoice('local')}
              >
                <strong>{t('loop.onboarding.runtime.local')}</strong>
              </button>
              <button
                type="button"
                className={`${styles.choice} ${runtimeChoice === 'byok' ? styles.choiceActive : ''}`}
                onClick={() => setRuntimeChoice('byok')}
              >
                <strong>{t('loop.onboarding.runtime.byok')}</strong>
              </button>
            </div>

            {runtimeChoice === 'local' ? (
              <div className={styles.subPanel}>
                {agents.filter((a) => a.available && a.id !== 'amr').length === 0 ? (
                  <p className={styles.muted}>{t('loop.onboarding.runtime.local')}</p>
                ) : (
                  <ul className={styles.agentList}>
                    {agents
                      .filter((a) => a.available && a.id !== 'amr')
                      .map((a) => (
                        <li key={a.id}>
                          <Button variant="ghost" onClick={() => selectLocalCli(a.id)}>
                            {a.name}
                          </Button>
                        </li>
                      ))}
                  </ul>
                )}
              </div>
            ) : null}

            {runtimeChoice === 'byok' ? (
              <div className={styles.subPanel}>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>API key</span>
                  <input
                    className={styles.input}
                    value={byokDraft.apiKey}
                    onChange={(e) => setByokDraft((d) => ({ ...d, apiKey: e.target.value }))}
                    autoComplete="off"
                  />
                </label>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Base URL</span>
                  <input
                    className={styles.input}
                    value={byokDraft.baseUrl}
                    onChange={(e) => setByokDraft((d) => ({ ...d, baseUrl: e.target.value }))}
                    autoComplete="off"
                  />
                </label>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Model</span>
                  <input
                    className={styles.input}
                    value={byokDraft.model}
                    onChange={(e) => setByokDraft((d) => ({ ...d, model: e.target.value }))}
                    autoComplete="off"
                  />
                </label>
                <Button variant="ghost" onClick={saveByok}>
                  {t('loop.common.save')}
                </Button>
              </div>
            ) : null}

            <div className={styles.actions}>
              <Button variant="primary" onClick={() => setStep('done')}>
                {t('loop.onboarding.runtime.later')}
              </Button>
            </div>
          </div>
        ) : (
          <div className={styles.body}>
            <h2 className={styles.stepTitle}>{t('loop.onboarding.done.title')}</h2>
            <p className={styles.lede}>{t('loop.onboarding.done.body')}</p>
            <ul className={styles.summary}>
              <li>
                <strong>{workspaceName.trim()}</strong>
              </li>
              <li>
                {resources.length} {t('loop.overview.resources.title').toLowerCase()}
              </li>
            </ul>
            <div className={styles.actions}>
              <Button variant="primary" onClick={finish}>
                {t('loop.onboarding.done.enter')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
