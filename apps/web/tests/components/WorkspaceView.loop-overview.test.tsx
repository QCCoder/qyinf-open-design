// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WorkspaceView } from '../../src/components/loop/WorkspaceView';
import { fetchOverview } from '../../src/providers/loop';
import type { WorkspaceOverviewResponse } from '@open-design/contracts';

vi.mock('../../src/providers/loop', async () => {
  const actual = await vi.importActual<typeof import('../../src/providers/loop')>(
    '../../src/providers/loop',
  );
  return {
    ...actual,
    fetchOverview: vi.fn(async (): Promise<WorkspaceOverviewResponse> => ({
      workspace: { id: 'ws_1', name: 'Demo', storagePath: 'workspaces', createdAt: 1 },
      backlog: { total: 0, byStatus: {} },
      pendingReviews: 0,
      installations: 0,
      repos: 0,
      resources: [],
      resourceCounts: {},
    })),
  };
});

describe('WorkspaceView overview next steps', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('highlights import for an empty workspace without asking for separate runtime setup', async () => {
    render(<WorkspaceView workspaceId="ws_1" view="overview" />);
    expect(await screen.findByText(/导入项目|Import project/i)).toBeInTheDocument();
    expect(screen.queryByText(/配置运行环境|Configure runtime/i)).not.toBeInTheDocument();
    expect(screen.getByText(/还没有导入资源|No resources/i)).toBeInTheDocument();
  });

  it('only flags the import card when the workspace is empty', async () => {
    const { container } = render(<WorkspaceView workspaceId="ws_1" view="overview" />);
    await screen.findByText(/导入项目|Import project/i);
    const activeCards = container.querySelectorAll('[data-active="true"]');
    expect(activeCards.length).toBe(1);
  });

  it('does not crash when a stale daemon omits resources/resourceCounts', async () => {
    // A daemon running older code returns the pre-resource overview shape with
    // no `resources` / `resourceCounts` fields. The Overview must still render
    // (treating resources as empty) instead of throwing on `.resources.length`.
    vi.mocked(fetchOverview).mockResolvedValueOnce({
      workspace: { id: 'ws_1', name: 'Demo', storagePath: 'workspaces', createdAt: 1 },
      backlog: { total: 0, byStatus: {} },
      pendingReviews: 0,
      installations: 0,
      repos: 0,
    } as unknown as WorkspaceOverviewResponse);
    render(<WorkspaceView workspaceId="ws_1" view="overview" />);
    expect(await screen.findByText(/导入项目|Import project/i)).toBeInTheDocument();
    expect(screen.getByText(/还没有导入资源|No resources/i)).toBeInTheDocument();
  });
});
