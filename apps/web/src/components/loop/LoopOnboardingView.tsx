// CXIN Loop — new-user onboarding (minimal).
//
// First-run flow is intentionally near-automatic: on entry we default-initialize
// a single `main` workspace and drop the user straight into the Workspace
// Overview. Execution/model settings belong to the existing Open Design
// settings surface, not to Workspace as a separate product concept.
//
// This replaces the legacy OD-first welcome. It deliberately renders none of
// Open Design login / Cloud / AMR / newsletter / Design-System creation CTAs.
// Resource import remains reachable from the Workspace Overview after entry.

import { useEffect, useState } from 'react';

import { Button } from '@open-design/components';

import type { AgentInfo, ApiProtocol, AppConfig, ExecMode } from '../../types';
import type { ProviderModelsCache } from '../providerModelsCache';
import { useT } from '../../i18n';
import type { Dict } from '../../i18n/types';
import { createWorkspace, fetchWorkspaces } from '../../providers/loop';
import styles from './LoopOnboardingView.module.css';

type Phase = 'checking' | 'creating' | 'error';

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
  const { agentsLoading, onComplete } = props;
  const t = useT();

  const [phase, setPhase] = useState<Phase>('checking');
  const [error, setError] = useState<keyof Dict | null>(null);

  // Reuse an existing `main` workspace if a prior partial run already created
  // one (keeps retries and re-runs idempotent), otherwise create it.
  async function initWorkspace() {
    setPhase('creating');
    setError(null);
    let workspace = (await fetchWorkspaces()).find((w) => w.name === DEFAULT_WORKSPACE_NAME) ?? null;
    if (!workspace) workspace = await createWorkspace(DEFAULT_WORKSPACE_NAME);
    if (!workspace) {
      setPhase('error');
      setError('loop.onboarding.error.workspace');
      return;
    }
    onComplete(workspace.id);
  }

  // Auto-create once the initial app checks settle. Workspace should feel like
  // a native Open Design context; it should not ask for a separate runtime.
  useEffect(() => {
    if (agentsLoading) {
      setPhase('checking');
      return;
    }
    void initWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentsLoading]);

  return (
    <section className={styles.root} aria-label={t('loop.onboarding.title')}>
      <div className={styles.card}>
        {phase === 'checking' || phase === 'creating' ? (
          <div className={styles.body}>
            <p className={styles.lede} role="status">
              {phase === 'checking' ? t('loop.onboarding.checking') : t('loop.onboarding.preparing')}
            </p>
          </div>
        ) : (
          <div className={styles.body}>
            <p className={styles.error}>{t(error ?? 'loop.onboarding.error.workspace')}</p>
            <div className={styles.actions}>
              <Button variant="primary" onClick={() => initWorkspace()}>
                {t('loop.common.retry')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
