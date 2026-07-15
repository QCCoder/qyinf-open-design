// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LoopOnboardingView } from '../../src/components/loop/LoopOnboardingView';
import type { AppConfig } from '../../src/types';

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

function mockFetch(workspaceId = 'ws_1') {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/api/workspaces') && init?.method === 'POST') {
      return new Response(
        JSON.stringify({
          workspace: { id: workspaceId, name: 'Demo', storagePath: 'workspaces', createdAt: 1 },
        }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      );
    }
    return new Response(JSON.stringify({ resources: [] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
}

function renderView() {
  const onComplete = vi.fn();
  const view = render(
    <LoopOnboardingView
      config={baseConfig}
      agents={[]}
      daemonLive
      onModeChange={vi.fn()}
      onAgentChange={vi.fn()}
      onAgentModelChange={vi.fn()}
      onApiProtocolChange={vi.fn()}
      onApiModelChange={vi.fn()}
      onConfigPersist={vi.fn()}
      onRefreshAgents={vi.fn(async () => [])}
      onComplete={onComplete}
    />,
  );
  return { ...view, onComplete };
}

describe('LoopOnboardingView', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('does not render old OD login, AMR, newsletter, or design-system CTAs', () => {
    renderView();
    expect(screen.queryByText(/Open Design 云端|Open Design Cloud|AMR/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/newsletter|获取最新动态/i)).not.toBeInTheDocument();
    // The new onboarding never strong-arms a Design System creation step.
    expect(screen.queryByText(/创建设计系统|Design system/i)).not.toBeInTheDocument();
  });

  it('creates a workspace, skips optional setup, and completes', async () => {
    mockFetch('ws_1');
    const { onComplete } = renderView();

    fireEvent.change(screen.getByLabelText(/Workspace 名称|Workspace name/i), {
      target: { value: 'Demo' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$|^继续$/ }));

    fireEvent.click(await screen.findByRole('button', { name: /稍后导入|Skip import/i }));
    fireEvent.click(await screen.findByRole('button', { name: /稍后配置|Configure later/i }));
    fireEvent.click(await screen.findByRole('button', { name: /进入 Workspace|Enter Workspace/i }));

    await waitFor(() => expect(onComplete).toHaveBeenCalledWith('ws_1'));
  });

  it('requires a resource purpose before adding a resource', async () => {
    mockFetch('ws_2');
    renderView();

    fireEvent.change(screen.getByLabelText(/Workspace 名称|Workspace name/i), {
      target: { value: 'Demo2' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$|^继续$/ }));

    const addBtn = await screen.findByRole('button', { name: /添加资源|Add resource/i });
    expect(addBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/用途类型|Purpose/i), { target: { value: 'design_brand' } });
    expect(addBtn).not.toBeDisabled();
  });
});
