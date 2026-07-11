import type {
  SessionUser,
  UserCenterResponse,
  WorkspaceDetailResponse,
  WorkspaceHomeResponse,
} from '@open-design/contracts';

type UserEnvelope = { user: SessionUser | null };
type ErrorEnvelope = { error?: string };

async function readJson<T>(response: Response): Promise<T> {
  return await response.json() as T;
}

async function throwIfFailed(response: Response, fallback: string): Promise<void> {
  if (response.ok) return;
  const body = await readJson<ErrorEnvelope>(response);
  throw new Error(body.error ?? fallback);
}

export async function fetchSession(): Promise<SessionUser | null> {
  const response = await fetch('/api/auth/me', { credentials: 'include' });
  await throwIfFailed(response, 'Session check failed');
  const body = await readJson<UserEnvelope>(response);
  return body.user;
}

export async function login(email: string, password: string): Promise<SessionUser> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  await throwIfFailed(response, 'Login failed');
  const body = await readJson<UserEnvelope>(response);
  if (!body.user) throw new Error('Login failed');
  return body.user;
}

export async function logout(): Promise<void> {
  const response = await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
  });
  await throwIfFailed(response, 'Logout failed');
}

export async function fetchWorkspaceHome(): Promise<WorkspaceHomeResponse> {
  const response = await fetch('/api/workspaces', { credentials: 'include' });
  await throwIfFailed(response, 'Could not load workspaces');
  return await readJson<WorkspaceHomeResponse>(response);
}

export async function fetchWorkspaceDetail(workspaceId: string): Promise<WorkspaceDetailResponse> {
  const response = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}`, {
    credentials: 'include',
  });
  await throwIfFailed(response, 'Could not load workspace');
  return await readJson<WorkspaceDetailResponse>(response);
}

export async function fetchUserCenter(): Promise<UserCenterResponse> {
  const response = await fetch('/api/user-center', { credentials: 'include' });
  await throwIfFailed(response, 'Could not load user center');
  return await readJson<UserCenterResponse>(response);
}

export async function createWorkspace(input: { title: string; summary?: string }): Promise<{ workspaceId: string }> {
  const response = await fetch('/api/workspaces', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  await throwIfFailed(response, 'Could not create workspace');
  return await readJson<{ workspaceId: string }>(response);
}

export async function createWorkspaceProject(
  workspaceId: string,
  input: { title: string; summary?: string },
): Promise<{ workspaceId: string; projectId: string }> {
  const response = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/projects`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  await throwIfFailed(response, 'Could not create project');
  return await readJson<{ workspaceId: string; projectId: string }>(response);
}

export async function deleteWorkspace(workspaceId: string): Promise<void> {
  const response = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}`, {
    method: 'DELETE',
    credentials: 'include',
  });

  if (response.status === 204) return;
  await throwIfFailed(response, 'Failed to delete workspace');
}

export async function renameWorkspace(
  workspaceId: string,
  title: string,
): Promise<WorkspaceDetailResponse> {
  const response = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  await throwIfFailed(response, 'Could not rename workspace');
  return await readJson<WorkspaceDetailResponse>(response);
}
