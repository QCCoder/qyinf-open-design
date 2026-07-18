/**
 * URL router round-trip tests (issue #1505).
 *
 * Pins the deep-link shape for the workspace-native project route:
 *
 *   /                                                 home
 *   /workspaces/:wid/projects/:id                     project root
 *   /workspaces/:wid/projects/:id/files/:path         file view
 *   /workspaces/:wid/projects/:id/conversations/:cid  specific conversation
 *
 * The conversation segment was added to unblock the Routines history
 * row: clicking "Open project" on a parallel run's row needs to land
 * the user on that run's own conversation, not on whatever the
 * project happens to default to.
 */

import { describe, expect, it } from 'vitest';

import { buildPath, parseRoute, type Route } from '../src/router';

function roundTrip(route: Route): Route {
  return parseRoute(buildPath(route));
}

describe('parseRoute / buildPath (issue #1505)', () => {
  it('parses the home route', () => {
    expect(parseRoute('/')).toEqual({ kind: 'home', view: 'home' });
    expect(parseRoute('')).toEqual({ kind: 'home', view: 'home' });
  });

  it('round-trips a workspace project route', () => {
    const route: Route = {
      kind: 'workspace-project',
      workspaceId: 'workspace-main',
      projectId: 'p-1',
      conversationId: null,
      fileName: null,
    };
    expect(roundTrip(route)).toEqual(route);
    expect(buildPath(route)).toBe('/workspaces/workspace-main/projects/p-1');
  });

  it('round-trips a workspace project + file route (no conversation)', () => {
    const route: Route = {
      kind: 'workspace-project',
      workspaceId: 'workspace-main',
      projectId: 'p-1',
      conversationId: null,
      fileName: 'src/index.tsx',
    };
    expect(roundTrip(route)).toEqual(route);
    expect(buildPath(route)).toBe('/workspaces/workspace-main/projects/p-1/files/src/index.tsx');
  });

  it('round-trips a workspace project + conversation route', () => {
    const route: Route = {
      kind: 'workspace-project',
      workspaceId: 'workspace-main',
      projectId: 'p-1',
      conversationId: 'conv-abc',
      fileName: null,
    };
    expect(roundTrip(route)).toEqual(route);
    expect(buildPath(route)).toBe('/workspaces/workspace-main/projects/p-1/conversations/conv-abc');
  });

  it('round-trips a workspace project + conversation + file route', () => {
    const route: Route = {
      kind: 'workspace-project',
      workspaceId: 'workspace-main',
      projectId: 'p-1',
      conversationId: 'conv-abc',
      fileName: 'index.html',
    };
    expect(roundTrip(route)).toEqual(route);
    expect(buildPath(route)).toBe('/workspaces/workspace-main/projects/p-1/conversations/conv-abc/files/index.html');
  });

  it('percent-encodes ids and file names with reserved characters', () => {
    const route: Route = {
      kind: 'workspace-project',
      workspaceId: 'workspace/main',
      projectId: 'p/1 with space',
      conversationId: 'conv/abc with space',
      fileName: 'dir/file name.tsx',
    };
    const built = buildPath(route);
    expect(built).toContain('workspace%2Fmain');
    expect(built).toContain('p%2F1%20with%20space');
    expect(built).toContain('conv%2Fabc%20with%20space');
    // File path components are percent-encoded individually so the
    // slash between segments survives.
    expect(built.endsWith('/dir/file%20name.tsx')).toBe(true);
    expect(roundTrip(route)).toEqual(route);
  });

  it('does not expose workspace-less project routes', () => {
    expect(parseRoute('/projects')).toEqual({ kind: 'home', view: 'home' });
    expect(parseRoute('/projects/p-1')).toEqual({ kind: 'home', view: 'home' });
    expect(parseRoute('/projects/p-1/files/README.md')).toEqual({ kind: 'home', view: 'home' });
  });

  it('parses workspace-native capability routes', () => {
    expect(parseRoute('/workspaces/workspace-main/chat')).toEqual({
      kind: 'workspace',
      workspaceId: 'workspace-main',
      view: 'chat',
    });
    expect(parseRoute('/workspaces/workspace-main/design-systems')).toEqual({
      kind: 'workspace',
      workspaceId: 'workspace-main',
      view: 'design-systems',
    });
  });

  it('parses a workspace project + conversation URL with no file segment', () => {
    expect(parseRoute('/workspaces/workspace-main/projects/p-1/conversations/c-2')).toEqual({
      kind: 'workspace-project',
      workspaceId: 'workspace-main',
      projectId: 'p-1',
      conversationId: 'c-2',
      fileName: null,
    });
  });

  it('falls back to home when the URL is unrecognized', () => {
    expect(parseRoute('/something/else')).toEqual({ kind: 'home', view: 'home' });
    expect(parseRoute('/projects')).toEqual({ kind: 'home', view: 'home' });
  });
});
