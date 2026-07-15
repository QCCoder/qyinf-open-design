// apps/daemon/src/loop/target-repos.ts
import type { RepoRow, DesignPlanRow } from './persistence.js';

export interface ResolveTargetReposInput {
  plan: Pick<DesignPlanRow, 'scopeJson'>;
  codeRepos: RepoRow[];
}
export interface ResolveTargetReposResult {
  repos: RepoRow[];
  blocked: string | null;
}

/** Resolve which code repos an execution targets. Priority:
 *  1. explicit targetRepositoryIds in the approved plan's scope JSON;
 *  2. (scope cannot infer otherwise — falls through);
 *  3. the single bound code repo, if exactly one;
 *  4. blocked when >=2 code repos and the plan names none (or names a missing repo). */
export function resolveTargetRepos(input: ResolveTargetReposInput): ResolveTargetReposResult {
  const ids = readTargetRepoIds(input.plan.scopeJson);
  if (ids.length > 0) {
    const found = ids
      .map((id) => input.codeRepos.find((r) => r.id === id))
      .filter((r): r is RepoRow => !!r);
    if (found.length !== ids.length) {
      return { repos: [], blocked: 'named target repository is not bound to this workspace' };
    }
    return { repos: found, blocked: null };
  }
  if (input.codeRepos.length === 1) return { repos: [input.codeRepos[0]!], blocked: null };
  if (input.codeRepos.length === 0) return { repos: [], blocked: 'no code repository bound to this workspace' };
  return {
    repos: [],
    blocked:
      'multiple code repositories are bound and the design plan does not name a target repository; select a target repo and retry',
  };
}

function readTargetRepoIds(scopeJson: string): string[] {
  try {
    const scope = JSON.parse(scopeJson) as { targetRepositoryIds?: unknown };
    if (Array.isArray(scope.targetRepositoryIds)) {
      return scope.targetRepositoryIds.filter((x): x is string => typeof x === 'string' && x.length > 0);
    }
  } catch {
    /* freeform scope — treat as no explicit target */
  }
  return [];
}
