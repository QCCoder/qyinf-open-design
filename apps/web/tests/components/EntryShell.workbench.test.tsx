// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SessionUser, WorkspaceHomeResponse } from '@open-design/contracts';
import { EntryShell } from '../../src/components/EntryShell';
import { I18nProvider } from '../../src/i18n';
import type { AgentInfo, AppConfig } from '../../src/types';

const workbenchMocks = vi.hoisted(() => ({
  fetchWorkspaceHome: vi.fn(),
  fetchWorkspaceDetail: vi.fn(),
  logout: vi.fn(),
  createWorkspace: vi.fn(),
  createWorkspaceProject: vi.fn(),
  fetchUserCenter: vi.fn(),
}));

const analyticsMocks = vi.hoisted(() => ({
  track: vi.fn(),
}));

vi.mock('../../src/providers/workbench', () => workbenchMocks);

vi.mock('../../src/analytics/provider', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/analytics/provider')>();
  return {
    ...actual,
    useAnalytics: () => ({
      newRequestId: vi.fn(() => 'request-1'),
      setConfigureGlobals: vi.fn(),
      setConsent: vi.fn(),
      setIdentity: vi.fn(),
      track: analyticsMocks.track,
    }),
    useAppVersion: () => null,
  };
});

vi.mock('../../src/components/GithubStarBadge', () => ({
  GithubStarBadge: () => <span data-testid="github-star-badge" />,
}));

function baseConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    mode: 'daemon',
    agentId: 'claude-code',
    agentModels: { 'claude-code': { model: 'sonnet' } },
    apiProtocol: 'anthropic',
    apiProtocolConfigs: {},
    apiKey: '',
    baseUrl: '',
    model: '',
    theme: 'system',
    ...overrides,
  } as AppConfig;
}

function cliAgent(overrides: Partial<AgentInfo> = {}): AgentInfo {
  return {
    id: 'claude-code',
    name: 'Claude Code',
    bin: 'claude',
    available: true,
    version: '1.0.0',
    models: [{ id: 'sonnet', label: 'Sonnet' }],
    ...overrides,
  };
}

const owner: SessionUser = {
  id: 'u1',
  email: 'owner@example.com',
  displayName: 'Owner',
};

const home: WorkspaceHomeResponse = {
  mine: [{
    id: 'ws-personal',
    title: 'Personal product lab',
    summary: 'Private planning workspace',
    ownerKind: 'mine',
    teamId: null,
    role: 'owner',
    projectCount: 0,
  }],
  teams: [{
    id: 'team-default',
    name: 'CXIN Team',
    role: 'owner',
    workspaces: [{
      id: 'ws-team',
      title: 'Team workbench',
      summary: 'Shared delivery space',
      ownerKind: 'team',
      teamId: 'team-default',
      role: 'owner',
      projectCount: 0,
    }],
  }],
};

const teamWorkspace = home.teams[0]!.workspaces[0]!;

function renderEntryShell(overrides: Partial<React.ComponentProps<typeof EntryShell>> = {}) {
  window.history.replaceState(null, '', '/');
  const props: React.ComponentProps<typeof EntryShell> = {
    skills: [],
    designTemplates: [],
    designSystems: [],
    projects: [],
    templates: [],
    promptTemplates: [],
    defaultDesignSystemId: null,
    connectors: [],
    connectorsLoading: false,
    config: baseConfig(),
    agents: [cliAgent()],
    daemonLive: true,
    onModeChange: vi.fn(),
    onAgentChange: vi.fn(),
    onAgentModelChange: vi.fn(),
    onApiProtocolChange: vi.fn(),
    onApiModelChange: vi.fn(),
    onConfigPersist: vi.fn(),
    onRefreshAgents: vi.fn(() => [cliAgent()]),
    onThemeChange: vi.fn(),
    onCreateProject: vi.fn(),
    onCreatePluginShareProject: vi.fn(),
    onImportClaudeDesign: vi.fn(),
    onOpenProject: vi.fn(),
    onOpenLiveArtifact: vi.fn(),
    onDeleteProject: vi.fn(),
    onRenameProject: vi.fn(),
    onChangeDefaultDesignSystem: vi.fn(),
    sessionUser: owner,
    onSessionLogout: vi.fn(),
    onPersistComposioKey: vi.fn(),
    onOpenSettings: vi.fn(),
    onCompleteOnboarding: vi.fn(),
    ...overrides,
  };

  render(
    <I18nProvider initial="en">
      <EntryShell {...props} />
    </I18nProvider>,
  );

  return props;
}

beforeEach(() => {
  workbenchMocks.fetchWorkspaceHome.mockReset();
  workbenchMocks.fetchWorkspaceDetail.mockReset();
  workbenchMocks.logout.mockReset();
  workbenchMocks.createWorkspace.mockReset();
  workbenchMocks.createWorkspaceProject.mockReset();
  workbenchMocks.fetchUserCenter.mockReset();
  analyticsMocks.track.mockReset();
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe('EntryShell workbench home', () => {
  it('loads the personal workspace hub for the authenticated user', async () => {
    workbenchMocks.fetchWorkspaceHome.mockResolvedValue(home);

    renderEntryShell();

    expect(await screen.findByRole('heading', { name: 'Workspaces' })).toBeTruthy();
    expect(screen.getByText('Personal product lab')).toBeTruthy();
    expect(screen.queryByText('Team workbench')).toBeNull();
    expect(screen.queryByRole('button', { name: /invite/i })).toBeNull();
    expect(workbenchMocks.fetchWorkspaceHome).toHaveBeenCalledTimes(1);
  });

  it('loads an existing session, switches to team workspaces, and opens a workspace space', async () => {
    workbenchMocks.fetchWorkspaceHome.mockResolvedValue(home);
    workbenchMocks.fetchWorkspaceDetail.mockResolvedValue({
      workspace: teamWorkspace,
      projects: [],
    });
    renderEntryShell();

    expect(await screen.findByText('Personal product lab')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /team/i }));

    expect(await screen.findByText('Team workbench')).toBeTruthy();
    expect(screen.queryByText('Personal product lab')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /open team workbench/i }));
    await waitFor(() => {
      expect(workbenchMocks.fetchWorkspaceDetail).toHaveBeenCalledWith('ws-team');
    });
    expect(await screen.findByRole('heading', { name: 'Team workbench' })).toBeTruthy();
    expect(screen.getAllByText('Projects').length).toBeGreaterThan(0);
  });

  it('logs out through the workbench session and notifies the app guard', async () => {
    workbenchMocks.fetchWorkspaceHome.mockResolvedValue(home);
    const onSessionLogout = vi.fn();
    renderEntryShell({ onSessionLogout });

    fireEvent.click(await screen.findByRole('button', { name: /sign out/i }));

    await waitFor(() => {
      expect(workbenchMocks.logout).toHaveBeenCalledTimes(1);
      expect(onSessionLogout).toHaveBeenCalledTimes(1);
    });
  });

  it('creates a Workbench workspace and opens the new workspace space', async () => {
    workbenchMocks.fetchWorkspaceHome.mockResolvedValue({ mine: [], teams: [] });
    workbenchMocks.createWorkspace.mockResolvedValue({ workspaceId: 'ws-1' });
    workbenchMocks.fetchWorkspaceDetail.mockResolvedValue({
      workspace: {
        id: 'ws-1',
        title: 'Untitled workspace',
        summary: '',
        ownerKind: 'mine',
        teamId: null,
        role: 'owner',
        projectCount: 0,
      },
      projects: [],
    });
    renderEntryShell();

    expect(await screen.findByText(/no personal workspaces yet/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /new workspace/i }));

    await waitFor(() => {
      expect(workbenchMocks.createWorkspace).toHaveBeenCalledWith(
        expect.objectContaining({ title: expect.any(String) }),
      );
      expect(workbenchMocks.fetchWorkspaceDetail).toHaveBeenCalledWith('ws-1');
    });
    expect(await screen.findByRole('heading', { name: 'Untitled workspace' })).toBeTruthy();
  });

  it('creates an OD project from inside a workspace and opens it', async () => {
    workbenchMocks.fetchWorkspaceHome.mockResolvedValue(home);
    workbenchMocks.fetchWorkspaceDetail.mockResolvedValue({
      workspace: home.mine[0],
      projects: [],
    });
    workbenchMocks.createWorkspaceProject.mockResolvedValue({
      workspaceId: 'ws-personal',
      projectId: 'project-1',
    });
    const props = renderEntryShell();

    fireEvent.click(await screen.findByRole('button', { name: /open personal product lab/i }));
    expect(await screen.findByRole('heading', { name: 'Personal product lab' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /new project/i }));

    await waitFor(() => {
      expect(workbenchMocks.createWorkspaceProject).toHaveBeenCalledWith(
        'ws-personal',
        expect.objectContaining({ title: expect.any(String) }),
      );
      expect(props.onOpenProject).toHaveBeenCalledWith('project-1');
    });
  });
});
