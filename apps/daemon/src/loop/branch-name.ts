// apps/daemon/src/loop/branch-name.ts

const MAX_TITLE = 40;

/** Lowercase ascii slug: keep [a-z0-9], turn everything else into single '-'. */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function composeBranchName(input: {
  workspaceSlug: string;
  requirementId: string;
  shortTitle: string;
}): string {
  const slug = slugify(input.shortTitle).slice(0, MAX_TITLE).replace(/-+$/g, '');
  const req = slugify(input.requirementId) || 'req';
  const ws = slugify(input.workspaceSlug) || 'ws';
  return `loop/${ws}/${req}${slug ? '-' + slug : ''}`;
}

/** Append `-exe_<first4>` of the execution id when the shared name is taken. */
export function withConflictSuffix(name: string, executionId: string): string {
  const short = (executionId.replace(/[^a-z0-9]/gi, '').slice(0, 4) || 'xxxx').toLowerCase();
  return `${name}-exe_${short}`;
}
