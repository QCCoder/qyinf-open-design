export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl?: string | null;
}

export interface WorkspaceCard {
  id: string;
  title: string;
  summary: string;
  ownerKind: 'mine' | 'team';
  teamId: string | null;
  role: 'owner' | 'member';
  projectCount: number;
}

export interface WorkspaceProjectCard {
  workspaceId: string;
  projectId: string;
  title: string;
  createdByUserId: string;
  createdAt: number;
}

export interface WorkspaceTeamBucket {
  id: string;
  name: string;
  role: 'owner' | 'member';
  workspaces: WorkspaceCard[];
}

export interface WorkspaceHomeResponse {
  mine: WorkspaceCard[];
  teams: WorkspaceTeamBucket[];
}

export interface UserCenterResponse {
  user: SessionUser;
  workspaces: WorkspaceCard[];
}

export interface WorkspaceDetailResponse {
  workspace: WorkspaceCard;
  projects: WorkspaceProjectCard[];
}
