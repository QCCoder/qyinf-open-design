// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../../src/App';
import type { AppConfig } from '../../src/types';
import { fetchSession } from '../../src/providers/workbench';
import {
  daemonIsLive,
  fetchAgentsStream,
  fetchAppVersionInfo,
  fetchDesignSystems,
  fetchDesignTemplates,
  fetchPromptTemplates,
  fetchSkills,
} from '../../src/providers/registry';
import {
  fetchComposioConfigFromDaemon,
  fetchDaemonConfig,
  loadConfig,
  mergeDaemonConfig,
} from '../../src/state/config';
import { listProjects, listTemplates } from '../../src/state/projects';

const useRouteMock = vi.fn(() => ({ kind: 'home' as const, view: 'home' as const }));

vi.mock('../../src/router', () => ({
  navigate: vi.fn(),
  useRoute: () => useRouteMock(),
}));

vi.mock('../../src/providers/workbench', () => ({
  fetchSession: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  fetchWorkspaceHome: vi.fn(),
  fetchUserCenter: vi.fn(),
  createWorkspace: vi.fn(),
}));

vi.mock('../../src/components/EntryView', () => ({
  EntryView: () => <main>Authenticated entry</main>,
}));

vi.mock('../../src/components/ProjectView', () => ({
  ProjectView: () => <main>Project view</main>,
}));

vi.mock('../../src/components/WorkspaceTabsBar', () => ({
  WorkspaceTabsBar: () => <nav data-testid="workspace-tabs">Workspace tabs</nav>,
  openWorkspaceTab: vi.fn(),
}));

vi.mock('../../src/components/pet/PetOverlay', () => ({
  PetOverlay: () => null,
}));

vi.mock('../../src/components/pet/pets', () => ({
  migrateCustomPetAtlas: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../src/components/SettingsDialog', () => ({
  SettingsDialog: () => null,
  switchApiProtocolConfig: (config: AppConfig) => config,
  updateCurrentApiProtocolConfig: (config: AppConfig) => config,
}));

vi.mock('../../src/providers/registry', async () => {
  const actual = await vi.importActual<typeof import('../../src/providers/registry')>(
    '../../src/providers/registry',
  );
  return {
    ...actual,
    daemonIsLive: vi.fn(),
    fetchAgentsStream: vi.fn(),
    fetchAppVersionInfo: vi.fn(),
    fetchDesignSystems: vi.fn(),
    fetchDesignTemplates: vi.fn(),
    fetchPromptTemplates: vi.fn(),
    fetchSkills: vi.fn(),
  };
});

vi.mock('../../src/state/projects', async () => {
  const actual = await vi.importActual<typeof import('../../src/state/projects')>(
    '../../src/state/projects',
  );
  return {
    ...actual,
    listProjects: vi.fn(),
    listTemplates: vi.fn(),
  };
});

vi.mock('../../src/state/config', async () => {
  const actual = await vi.importActual<typeof import('../../src/state/config')>(
    '../../src/state/config',
  );
  return {
    ...actual,
    fetchComposioConfigFromDaemon: vi.fn().mockResolvedValue(null),
    fetchDaemonConfig: vi.fn().mockResolvedValue({}),
    loadConfig: vi.fn(),
    mergeDaemonConfig: vi.fn(),
    saveConfig: vi.fn(),
    syncComposioConfigToDaemon: vi.fn().mockResolvedValue(true),
    syncConfigToDaemon: vi.fn().mockResolvedValue(undefined),
  };
});

const baseConfig: AppConfig = {
  mode: 'api',
  apiKey: '',
  apiProtocol: 'anthropic',
  apiVersion: '',
  baseUrl: 'https://api.anthropic.com',
  model: 'claude-sonnet-4-5',
  apiProviderBaseUrl: 'https://api.anthropic.com',
  apiProtocolConfigs: {},
  agentId: null,
  skillId: null,
  designSystemId: null,
  onboardingCompleted: true,
  mediaProviders: {},
  composio: {},
  agentModels: {},
  agentCliEnv: {},
};

describe('App workbench auth guard', () => {
  beforeEach(() => {
    vi.mocked(loadConfig).mockReturnValue(baseConfig);
    vi.mocked(mergeDaemonConfig).mockImplementation((local) => local);
    vi.mocked(fetchDaemonConfig).mockResolvedValue({});
    vi.mocked(fetchComposioConfigFromDaemon).mockResolvedValue(null);
    vi.mocked(daemonIsLive).mockResolvedValue(false);
    vi.mocked(fetchAgentsStream).mockResolvedValue([]);
    vi.mocked(fetchAppVersionInfo).mockResolvedValue(null);
    vi.mocked(fetchDesignSystems).mockResolvedValue([]);
    vi.mocked(fetchDesignTemplates).mockResolvedValue([]);
    vi.mocked(fetchPromptTemplates).mockResolvedValue([]);
    vi.mocked(fetchSkills).mockResolvedValue([]);
    vi.mocked(listProjects).mockResolvedValue([]);
    vi.mocked(listTemplates).mockResolvedValue([]);
    useRouteMock.mockReturnValue({ kind: 'home', view: 'home' });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows the login page without the workspace tab bar when unauthenticated', async () => {
    vi.mocked(fetchSession).mockResolvedValue(null);

    render(<App />);

    expect(await screen.findByRole('heading', { name: /CXIN OpenDesign Workbench/i })).toBeTruthy();
    expect(screen.queryByTestId('workspace-tabs')).toBeNull();
    expect(screen.queryByText('Authenticated entry')).toBeNull();
    expect(fetchSession).toHaveBeenCalled();
  });

  it('renders the OpenDesign shell only after a session is present', async () => {
    vi.mocked(fetchSession).mockResolvedValue({
      id: 'u1',
      email: 'owner@example.com',
      displayName: 'Owner',
    });

    render(<App />);

    expect(await screen.findByTestId('workspace-tabs')).toBeTruthy();
    expect(screen.getByText('Authenticated entry')).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /CXIN OpenDesign Workbench/i })).toBeNull();
    });
    expect(fetchSession).toHaveBeenCalled();
  });
});
