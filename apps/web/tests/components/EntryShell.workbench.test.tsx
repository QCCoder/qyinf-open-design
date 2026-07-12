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
  deleteWorkspace: vi.fn(),
  renameWorkspace: vi.fn(),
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

// A home where the signed-in user is owner of one workspace and a plain member of another.
const homeWithMemberWorkspace: WorkspaceHomeResponse = {
  mine: [{
    id: 'ws-owned',
    title: 'Owned space',
    summary: 'Owned by the signed-in user',
    ownerKind: 'mine',
    teamId: null,
    role: 'owner',
    projectCount: 0,
  }],
  teams: [{
    id: 'team-shared',
    name: 'Shared team',
    role: 'member',
    workspaces: [{
      id: 'ws-member',
      title: 'Member space',
      summary: 'Joined as a member',
      ownerKind: 'team',
      teamId: 'team-shared',
      role: 'member',
      projectCount: 0,
    }],
  }],
};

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
  workbenchMocks.deleteWorkspace.mockReset();
  workbenchMocks.renameWorkspace.mockReset();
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

  it('does not expose old first-layer entrypoints in the primary rail', async () => {
    window.localStorage.setItem('od.entry.railOpen', 'true');
    workbenchMocks.fetchWorkspaceHome.mockResolvedValue(home);

    renderEntryShell();

    expect(await screen.findByRole('heading', { name: 'Workspaces' })).toBeTruthy();
    expect(screen.getByTestId('entry-nav-home')).toBeTruthy();
    expect(screen.queryByTestId('entry-nav-new-project')).toBeNull();
    expect(screen.queryByTestId('entry-nav-projects')).toBeNull();
    expect(screen.queryByTestId('entry-nav-tasks')).toBeNull();
    expect(screen.queryByTestId('entry-nav-design-systems')).toBeNull();
    expect(screen.queryByTestId('entry-nav-plugins')).toBeNull();
    expect(screen.queryByTestId('entry-nav-integrations')).toBeNull();
    expect(screen.queryByRole('button', { name: /invite/i })).toBeNull();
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

    fireEvent.click(screen.getByRole('button', { name: /open workspace team workbench/i }));
    await waitFor(() => {
      expect(workbenchMocks.fetchWorkspaceDetail).toHaveBeenCalledWith('ws-team');
    });
    expect(await screen.findByRole('heading', { name: 'Team workbench' })).toBeTruthy();
    expect(screen.getAllByText('Projects').length).toBeGreaterThan(0);
  });

  it('logs out from the user center and notifies the app guard', async () => {
    workbenchMocks.fetchWorkspaceHome.mockResolvedValue(home);
    workbenchMocks.fetchUserCenter.mockResolvedValue({
      user: owner,
      workspaces: home.mine,
    });
    const onSessionLogout = vi.fn();
    renderEntryShell({ onSessionLogout });

    await screen.findByText('Personal product lab');
    fireEvent.click(screen.getByRole('button', { name: /signed in as owner/i }));

    fireEvent.click(await screen.findByRole('button', { name: /^sign out$/i }));

    await waitFor(() => {
      expect(workbenchMocks.logout).toHaveBeenCalledTimes(1);
      expect(onSessionLogout).toHaveBeenCalledTimes(1);
    });
  });

  it('creates a Workbench workspace with a custom name and opens the new workspace space', async () => {
    workbenchMocks.fetchWorkspaceHome.mockResolvedValue({ mine: [], teams: [] });
    workbenchMocks.createWorkspace.mockResolvedValue({ workspaceId: 'ws-1' });
    workbenchMocks.fetchWorkspaceDetail.mockResolvedValue({
      workspace: {
        id: 'ws-1',
        title: 'Client Launch',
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

    // Click "New workspace" to open the dialog
    fireEvent.click(screen.getByRole('button', { name: /new workspace/i }));

    // Dialog should appear
    expect(await screen.findByRole('dialog', { name: /new workspace/i })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: /workspace name/i })).toBeTruthy();

    // Type a workspace name
    const nameInput = screen.getByRole('textbox', { name: /workspace name/i });
    fireEvent.change(nameInput, { target: { value: 'Client Launch' } });

    // Click Create button
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }));

    await waitFor(() => {
      expect(workbenchMocks.createWorkspace).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Client Launch' }),
      );
      expect(workbenchMocks.fetchWorkspaceDetail).toHaveBeenCalledWith('ws-1');
    });
    expect(await screen.findByRole('heading', { name: 'Client Launch' })).toBeTruthy();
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

    fireEvent.click(await screen.findByRole('button', { name: /open workspace personal product lab/i }));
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

  it('disables the create button when the workspace name is empty or whitespace', async () => {
    workbenchMocks.fetchWorkspaceHome.mockResolvedValue({ mine: [], teams: [] });
    renderEntryShell();

    await screen.findByText(/no personal workspaces yet/i);
    fireEvent.click(screen.getByRole('button', { name: /new workspace/i }));

    const createButton = await screen.findByRole('button', { name: /^create$/i });
    expect((createButton as HTMLButtonElement).disabled).toBe(true);

    const nameInput = screen.getByRole('textbox', { name: /workspace name/i });
    fireEvent.change(nameInput, { target: { value: '   ' } });
    expect((createButton as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(nameInput, { target: { value: 'Real name' } });
    expect((createButton as HTMLButtonElement).disabled).toBe(false);
  });

  it('opens a workspace from the keyboard via the card', async () => {
    workbenchMocks.fetchWorkspaceHome.mockResolvedValue(home);
    workbenchMocks.fetchWorkspaceDetail.mockResolvedValue({
      workspace: home.mine[0],
      projects: [],
    });
    renderEntryShell();

    const card = await screen.findByRole('button', { name: /open workspace personal product lab/i });
    card.focus();
    fireEvent.keyDown(card, { key: 'Enter' });

    await waitFor(() => {
      expect(workbenchMocks.fetchWorkspaceDetail).toHaveBeenCalledWith('ws-personal');
    });
  });

  it('shows the overflow menu only for workspaces owned by the signed-in user', async () => {
    workbenchMocks.fetchWorkspaceHome.mockResolvedValue(homeWithMemberWorkspace);
    renderEntryShell();

    await screen.findByText('Owned space');
    expect(screen.getByRole('button', { name: /more actions for workspace owned space/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /team/i }));
    await screen.findByText('Member space');
    expect(screen.queryByRole('button', { name: /more actions for workspace member space/i })).toBeNull();
  });

  it('deletes an empty owned workspace from the overflow menu without opening the card', async () => {
    workbenchMocks.fetchWorkspaceHome
      .mockResolvedValueOnce(homeWithMemberWorkspace)
      .mockResolvedValueOnce({ mine: [], teams: [] });
    workbenchMocks.deleteWorkspace.mockResolvedValue(undefined);
    const props = renderEntryShell();

    await screen.findByText('Owned space');
    fireEvent.click(screen.getByRole('button', { name: /more actions for workspace owned space/i }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /delete/i }));
    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));

    await waitFor(() => {
      expect(workbenchMocks.deleteWorkspace).toHaveBeenCalledWith('ws-owned');
    });
    expect(workbenchMocks.fetchWorkspaceDetail).not.toHaveBeenCalledWith('ws-owned');
    await waitFor(() => {
      expect(props.onOpenProject).not.toHaveBeenCalled();
    });
  });

  it('shows a friendly error when deleting a non-empty workspace', async () => {
    workbenchMocks.fetchWorkspaceHome.mockResolvedValue(homeWithMemberWorkspace);
    workbenchMocks.deleteWorkspace.mockRejectedValueOnce(new Error('workspace_not_empty'));
    renderEntryShell();

    await screen.findByText('Owned space');
    fireEvent.click(screen.getByRole('button', { name: /more actions for workspace owned space/i }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /delete/i }));
    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));

    expect(await screen.findByText(/workspace still contains projects/i)).toBeTruthy();
  });

  it('renames an owned workspace from the overflow menu and updates the card title', async () => {
    workbenchMocks.fetchWorkspaceHome.mockResolvedValue(homeWithMemberWorkspace);
    workbenchMocks.renameWorkspace.mockResolvedValue({
      workspace: {
        id: 'ws-owned',
        title: 'Renamed space',
        summary: 'Owned by the signed-in user',
        ownerKind: 'mine',
        teamId: null,
        role: 'owner',
        projectCount: 0,
      },
      projects: [],
    });
    renderEntryShell();

    await screen.findByText('Owned space');
    fireEvent.click(screen.getByRole('button', { name: /more actions for workspace owned space/i }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /rename/i }));

    const input = await screen.findByRole('textbox', { name: /rename workspace/i });
    fireEvent.change(input, { target: { value: 'Renamed space' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() => {
      expect(workbenchMocks.renameWorkspace).toHaveBeenCalledWith('ws-owned', 'Renamed space');
    });
    expect(await screen.findByText('Renamed space')).toBeTruthy();
  });

  it('closes the overflow menu on Escape', async () => {
    workbenchMocks.fetchWorkspaceHome.mockResolvedValue(homeWithMemberWorkspace);
    renderEntryShell();

    await screen.findByText('Owned space');
    const more = screen.getByRole('button', { name: /more actions for workspace owned space/i });
    fireEvent.click(more);
    expect(await screen.findByRole('menu')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull();
    });
  });

  it('shows an overflow menu on inline project cards inside a workspace', async () => {
    workbenchMocks.fetchWorkspaceHome.mockResolvedValue(home);
    workbenchMocks.fetchWorkspaceDetail.mockResolvedValue({
      workspace: home.mine[0],
      projects: [{
        workspaceId: 'ws-personal',
        projectId: 'project-1',
        title: 'Prototype',
        createdByUserId: 'u1',
        createdAt: 0,
      }],
    });
    renderEntryShell();

    fireEvent.click(await screen.findByRole('button', { name: /open workspace personal product lab/i }));
    expect(await screen.findByText('Prototype')).toBeTruthy();
    expect(screen.getByRole('button', { name: /more actions for project prototype/i })).toBeTruthy();
  });

  it('renames a project from the inline overflow menu', async () => {
    workbenchMocks.fetchWorkspaceHome.mockResolvedValue(home);
    workbenchMocks.fetchWorkspaceDetail.mockResolvedValue({
      workspace: home.mine[0],
      projects: [{
        workspaceId: 'ws-personal',
        projectId: 'project-1',
        title: 'Prototype',
        createdByUserId: 'u1',
        createdAt: 0,
      }],
    });
    const props = renderEntryShell();

    fireEvent.click(await screen.findByRole('button', { name: /open workspace personal product lab/i }));
    await screen.findByText('Prototype');
    fireEvent.click(screen.getByRole('button', { name: /more actions for project prototype/i }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /rename/i }));

    const input = await screen.findByRole('textbox', { name: /rename project/i });
    fireEvent.change(input, { target: { value: 'Renamed project' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() => {
      expect(props.onRenameProject).toHaveBeenCalledWith('project-1', 'Renamed project');
    });
    expect(await screen.findByText('Renamed project')).toBeTruthy();
  });

  it('deletes a project from the inline overflow menu', async () => {
    workbenchMocks.fetchWorkspaceHome.mockResolvedValue(home);
    workbenchMocks.fetchWorkspaceDetail.mockResolvedValue({
      workspace: home.mine[0],
      projects: [{
        workspaceId: 'ws-personal',
        projectId: 'project-1',
        title: 'Prototype',
        createdByUserId: 'u1',
        createdAt: 0,
      }],
    });
    const props = renderEntryShell();

    fireEvent.click(await screen.findByRole('button', { name: /open workspace personal product lab/i }));
    await screen.findByText('Prototype');
    fireEvent.click(screen.getByRole('button', { name: /more actions for project prototype/i }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /delete/i }));
    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));

    await waitFor(() => {
      expect(props.onDeleteProject).toHaveBeenCalledWith('project-1');
    });
    await waitFor(() => {
      expect(screen.queryByText('Prototype')).toBeNull();
    });
  });
});
