export interface CxinSessionUser {
  id: string;
  email: string;
  displayName: string;
}

export interface CxinWorkspaceCard {
  id: string;
  title: string;
  summary: string;
  ownerKind: 'mine' | 'team';
  teamId: string | null;
  projectId: string;
}

export interface CxinTeamBucket {
  id: string;
  name: string;
  role: 'owner' | 'member';
  workspaces: CxinWorkspaceCard[];
}

export interface CxinHomeResponse {
  mine: CxinWorkspaceCard[];
  teams: CxinTeamBucket[];
}

export interface CxinInviteSummary {
  id: string;
  teamId: string;
  email: string;
  token: string;
  status: 'pending' | 'accepted';
}
