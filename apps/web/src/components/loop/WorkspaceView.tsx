// Placeholder. Task 3 (Slice 1.6) replaces this with the real
// workspace detail UI (overview/backlog/skills/repos) backed by
// `/api/workspaces/:id` and related endpoints.

type WorkspaceView = 'overview' | 'backlog' | 'skills' | 'repos';

interface Props {
  workspaceId: string;
  view: WorkspaceView;
}

export function WorkspaceView({ workspaceId, view }: Props) {
  return (
    <div>
      Workspace {workspaceId} ({view})
    </div>
  );
}
