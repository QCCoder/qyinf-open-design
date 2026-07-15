// CXIN Loop — new-user onboarding (minimal).
//
// First-run flow is intentionally near-automatic: on entry we check the
// runtime environment (the Local CLI agents the daemon already detected),
// and if one is available we default-initialize a single `main` workspace,
// wire that CLI as the default runtime, and drop the user straight into the
// Workspace Overview. Only when NO Local CLI is found do we stop and offer a
// BYOK form (or a re-scan) before entering — runtime must be configured first
// in that case.
//
// This replaces the legacy OD-first welcome. It deliberately renders none of
// Open Design login / Cloud / AMR / newsletter / Design-System creation CTAs.
// Resource import and runtime reconfiguration remain reachable from the
// Workspace Overview after entry.

import { useEffect, useRef, useState } from 'react';

import { Button } from '@open-design/components';

import type { AgentInfo, ApiProtocol, AppConfig, ExecMode } from '../../types';
import type { ProviderModelsCache } from '../providerModelsCache';
import { useT } from '../../i18n';
import type { Dict } from '../../i18n/types';
import { createWorkspace, fetchWorkspaces } from '../../providers/loop';
import styles from './LoopOnboardingView.module.css';

type Phase = 'checking' | 'creating' | 'configureRuntime' | 'error';

export interface LoopOnboardingViewProps {
  config: AppConfig;
  agents: AgentInfo[];
  agentsLoading?: boolean;
  daemonLive: boolean;
  providerModelsCache?: ProviderModelsCache;
  onProviderModelsCacheChange?: React.Dispatch<React.SetStateAction<ProviderModelsCache>>;
  onModeChange: (mode: ExecMode) => void;
  onAgentChange: (id: string) => void;
  onAgentModelChange: (id: string, choice: { model?: string; reasoning?: string }) => void;
  onApiProtocolChange: (protocol: ApiProtocol) => void;
  onApiModelChange: (model: string) => void;
  onConfigPersist: (cfg: AppConfig) => Promise<void> | void;
  onRefreshAgents: () => Promise<AgentInfo[]> | AgentInfo[];
  onComplete: (workspaceId: string) => void;
}

const DEFAULT_WORKSPACE_NAME = 'main';

export function LoopOnboardingView(props: LoopOnboardingViewProps) {
  const { config, agents, agentsLoading, onComplete } = props;
  const t = useT();

  const [phase, setPhase] = useState<Phase>('checking');
  const [error, setError] = useState<keyof Dict | null>(null);
  const [busy, setBusy] = useState(false);
  const [byok, setByok] = useState({ apiKey: '', baseUrl: '', model: '' });
  // onRefreshAgents is async; a re-scan flips this so the auto-init effect
  // re-evaluates once the refreshed list lands.
  const [rescanToken, setRescanToken] = useState(0);
  const didEvaluateRef = useRef(false);

  // Reuse an existing `main` workspace if a prior partial run already created
  // one (keeps retries and re-runs idempotent), otherwise create it.
  async function initWorkspace(agentId: string | null) {
    setPhase('creating');
    setError(null);
    let workspace = (await fetchWorkspaces()).find((w) => w.name === DEFAULT_WORKSPACE_NAME) ?? null;
    if (!workspace) workspace = await createWorkspace(DEFAULT_WORKSPACE_NAME);
    if (!workspace) {
      setPhase('error');
      setError('loop.onboarding.error.workspace');
      return;
    }
    if (agentId) {
      props.onModeChange('daemon');
      props.onAgentChange(agentId);
    }
    onComplete(workspace.id);
  }

  // Auto-evaluate once the agent scan settles: CLI present -> auto-init;
  // none -> stop and ask the user to configure a runtime first.
  useEffect(() => {
    if (agentsLoading) {
      setPhase('checking');
      return;
    }
    // Re-evaluate on an explicit re-scan; otherwise run once.
    if (didEvaluateRef.current && rescanToken === 0) return;
    didEvaluateRef.current = true;
    const available = agents.filter((a) => a.available && a.id !== 'amr');
    if (available.length > 0) {
      void initWorkspace(available[0]?.id ?? null);
    } else {
      setPhase('configureRuntime');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentsLoading, agents, rescanToken]);

  async function rescan() {
    setBusy(true);
    didEvaluateRef.current = false;
    try {
      await props.onRefreshAgents();
    } finally {
      setBusy(false);
      setRescanToken((n) => n + 1);
    }
  }

  async function saveByokAndEnter() {
    setBusy(true);
    setError(null);
    const next: AppConfig = {
      ...config,
      mode: 'api',
      apiKey: byok.apiKey.trim(),
      baseUrl: byok.baseUrl.trim(),
      model: byok.model.trim(),
    };
    props.onModeChange('api');
    props.onApiModelChange(next.model);
    try {
      await props.onConfigPersist(next);
    } finally {
      setBusy(false);
    }
    await initWorkspace(null);
  }

  return (
    <section className={styles.root} aria-label={t('loop.onboarding.runtime.title')}>
      <div className={styles.card}>
        {phase === 'checking' || phase === 'creating' ? (
          <div className={styles.body}>
            <p className={styles.lede} role="status">
              {phase === 'checking' ? t('loop.onboarding.checking') : t('loop.onboarding.preparing')}
            </p>
          </div>
        ) : phase === 'configureRuntime' ? (
          <div className={styles.body}>
            <h2 className={styles.stepTitle}>{t('loop.onboarding.runtime.title')}</h2>
            <p className={styles.lede}>{t('loop.onboarding.runtime.missing')}</p>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>API key</span>
              <input
                className={styles.input}
                value={byok.apiKey}
                onChange={(e) => setByok((b) => ({ ...b, apiKey: e.target.value }))}
                autoComplete="off"
              />
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Base URL</span>
              <input
                className={styles.input}
                value={byok.baseUrl}
                onChange={(e) => setByok((b) => ({ ...b, baseUrl: e.target.value }))}
                autoComplete="off"
              />
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Model</span>
              <input
                className={styles.input}
                value={byok.model}
                onChange={(e) => setByok((b) => ({ ...b, model: e.target.value }))}
                autoComplete="off"
              />
            </label>
            <div className={styles.actions}>
              <Button variant="ghost" onClick={rescan} disabled={busy}>
                {t('loop.onboarding.runtime.rescan')}
              </Button>
              <Button
                variant="primary"
                onClick={saveByokAndEnter}
                disabled={busy || !byok.apiKey.trim() || !byok.baseUrl.trim() || !byok.model.trim()}
              >
                {t('loop.onboarding.runtime.saveAndEnter')}
              </Button>
            </div>
          </div>
        ) : (
          <div className={styles.body}>
            <p className={styles.error}>{t(error ?? 'loop.onboarding.error.workspace')}</p>
            <div className={styles.actions}>
              <Button variant="primary" onClick={() => initWorkspace(null)}>
                {t('loop.common.retry')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
