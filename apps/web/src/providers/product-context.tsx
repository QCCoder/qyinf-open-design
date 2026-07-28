// Product item/task context.
//
// Lightweight context that exposes the membership or workspace the current
// user is acting in. It powers the `X-OD-Membership-Id` / `X-OD-Workspace-Id`
// request headers used by the product-item and product-task endpoints, and
// keeps the surface a single hook (`useProductHeaders`) so view components
// don't reach into localStorage directly.
//
// For now the values come from localStorage keys written by future session
// wiring (I-004 — real session arrives there). The provider is intentionally
// rendered high in the tree so every product view can read it without prop
// drilling.

import {
  createContext,
  useContext,
  useMemo,
  type ReactNode,
} from 'react';

export interface ProductContextValue {
  membershipId: string | null;
  workspaceId: string | null;
}

const ProductContext = createContext<ProductContextValue>({
  membershipId: null,
  workspaceId: null,
});

const MEMBERSHIP_STORAGE_KEY = 'od:membershipId';
const WORKSPACE_STORAGE_KEY = 'od:workspaceId';

interface ProductContextProviderProps {
  children: ReactNode;
  /**
   * Optional explicit overrides for tests. When unset the provider reads
   * from localStorage at mount time so the same view code works in dev
   * (real key set by session wiring later) and in tests (key seeded
   * before mount).
   */
  membershipId?: string | null;
  workspaceId?: string | null;
}

function readStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.localStorage.getItem(key);
    return value && value.length > 0 ? value : null;
  } catch {
    // localStorage may be disabled (privacy mode, sandbox) — fall back to
    // null and let `useProductHeaders` return an empty header set.
    return null;
  }
}

export function ProductContextProvider({
  children,
  membershipId,
  workspaceId,
}: ProductContextProviderProps) {
  const value = useMemo<ProductContextValue>(() => {
    const explicitMembership =
      typeof membershipId === 'string' ? membershipId : null;
    const explicitWorkspace =
      typeof workspaceId === 'string' ? workspaceId : null;
    return {
      membershipId:
        explicitMembership ?? readStorage(MEMBERSHIP_STORAGE_KEY),
      workspaceId:
        explicitWorkspace ?? readStorage(WORKSPACE_STORAGE_KEY),
    };
  }, [membershipId, workspaceId]);
  return (
    <ProductContext.Provider value={value}>
      {children}
    </ProductContext.Provider>
  );
}

/**
 * Resolve the request headers that carry product context to the daemon.
 * Today the daemon accepts either `X-OD-Membership-Id` (personal scope) or
 * `X-OD-Workspace-Id` (shared workspace scope). Membership wins when both
 * are present, mirroring the resolver in `packages/product`.
 *
 * Returns an empty object when no context is available — callers may then
 * decide whether to bail or send the request unscoped.
 */
export function useProductHeaders(): Record<string, string> {
  const ctx = useContext(ProductContext);
  // Memoize so the returned object is referentially stable across renders
  // (it only changes when the membership/workspace actually change).
  // Without this, every consumer's `useCallback`/`useEffect` that depends on
  // the headers re-fires each render and can spiral into an update loop.
  return useMemo<Record<string, string>>(() => {
    const headers: Record<string, string> = {};
    if (ctx.membershipId) {
      headers['X-OD-Membership-Id'] = ctx.membershipId;
    } else if (ctx.workspaceId) {
      headers['X-OD-Workspace-Id'] = ctx.workspaceId;
    }
    return headers;
  }, [ctx.membershipId, ctx.workspaceId]);
}

/**
 * Read the raw context value. Use sparingly: most call sites should reach
 * for `useProductHeaders` so they go through the resolver that picks the
 * right header. Exposed for views that need to render "no membership
 * selected" UI without also constructing a fetch header set.
 */
export function useProductContext(): ProductContextValue {
  return useContext(ProductContext);
}
