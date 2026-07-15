// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LoopOnboardingView } from '../../src/components/loop/LoopOnboardingView';
import type { AgentInfo, AppConfig } from '../../src/types';

const baseConfig: AppConfig = {
  mode: 'daemon',
  apiKey: '',
  baseUrl: '',
  model: '',
  agentId: null,
  skillId: null,
  designSystemId: null,
  onboardingCompleted: false,
};

const claudeAgent: AgentInfo = {
  id: 'claude',
  name: 'Claude Code',
  bin: 'claude',
  available: true,
};

function mockFetch(workspaceId = 'ws_main') {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/api/workspaces') && init?.method === 'POST') {
      return new Response(
        JSON.stringify({
          workspace: { id: workspaceId, name: 'main', storagePath: 'workspaces', createdAt: 1 },
        }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      );
    }
    // GET /api/workspaces (reuse check) returns empty so a fresh main is created.
    return new Response(JSON.stringify({ workspaces: [] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
}

function renderView(overrides: Partial<Parameters<typeof LoopOnboardingView>[0]> = {}) {
  const onComplete = vi.fn();
  const onAgentChange = vi.fn();
  const onModeChange = vi.fn();
  const view = render(
    <LoopOnboardingView
      config={baseConfig}
      agents={[]}
      daemonLive
      onModeChange={onModeChange}
      onAgentChange={onAgentChange}
      onAgentModelChange={vi.fn()}
      onApiProtocolChange={vi.fn()}
      onApiModelChange={vi.fn()}
      onConfigPersist={vi.fn()}
      onRefreshAgents={vi.fn(async () => [])}
      onComplete={onComplete}
      {...overrides}
    />,
  );
  return { ...view, onComplete, onAgentChange, onModeChange };
}

describe('LoopOnboardingView', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('does not render old OD login, AMR, newsletter, or design-system CTAs', () => {
    mockFetch();
    renderView({ agents: [] });
    expect(screen.queryByText(/Open Design 云端|Open Design Cloud|AMR/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/newsletter|获取最新动态/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/创建设计系统|Design system/i)).not.toBeInTheDocument();
  });

  it('auto-creates the main workspace and enters when a Local CLI is available', async () => {
    mockFetch('ws_main');
    const { onComplete, onAgentChange, onModeChange } = renderView({ agents: [claudeAgent] });

    await waitFor(() => expect(onComplete).toHaveBeenCalledWith('ws_main'));
    expect(onAgentChange).toHaveBeenCalledWith('claude');
    expect(onModeChange).toHaveBeenCalledWith('daemon');
  });

  it('stops on BYOK config when no Local CLI is available, then enters on save', async () => {
    mockFetch('ws_byok');
    const { onComplete } = renderView({ agents: [] });

    // No auto-entry without a runtime.
    expect(await screen.findByText(/未检测到|No Local CLI/i)).toBeInTheDocument();
    expect(onComplete).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/API key/i), { target: { value: 'sk-test' } });
    fireEvent.change(screen.getByLabelText(/Base URL/i), { target: { value: 'https://api.test' } });
    fireEvent.change(screen.getByLabelText(/Model/i), { target: { value: 'gpt-test' } });
    fireEvent.click(screen.getByRole('button', { name: /保存并进入|Save & enter/i }));

    await waitFor(() => expect(onComplete).toHaveBeenCalledWith('ws_byok'));
  });
});
