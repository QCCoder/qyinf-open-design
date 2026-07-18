# Workspace / Loop Closure Design

## Purpose

Close the current Workspace / Loop product path across contracts, daemon,
CLI, web UI, automated tests, local runtime verification, and documentation.
The work builds on the Workspace foundation already shipped in the repository;
it does not recreate the superseded multi-step onboarding flow.

## Current State

The repository already has Workspace resource contracts, persistence, routes,
overview providers, CLI commands, Workspace-scoped project creation, canonical
web routes, and Workspace skill/plugin installation routes. Recent changes also
embed Workspace views in the native Open Design entry shell.

The remaining closure gaps are:

- Workspace Chat, Artifacts, and Automations are placeholder panels.
- Design Systems and Plugins use transitional raw-JSON panels rather than
  product UI.
- Some work-producing paths still infer or hard-code the Main Workspace.
- Workspace capability installation is not consistently enforced when a
  project uses a skill, plugin, or design system.
- Cross-Workspace negative coverage is incomplete.
- Project, Artifact, and Design System CLI parity is not fully demonstrated.
- Main Workspace auto-initialization currently breaks an existing Workspace
  ordering test.
- The two implementation plans do not distinguish completed work from product
  decisions that superseded their original steps.

## Product Decisions

1. Workspace is the ownership boundary for user-created work.
2. Compatibility entry points may resolve the Main Workspace, but core services
   receive an explicit `workspaceId` and do not guess ownership.
3. Project-scoped endpoints may remain under `/api/projects/:id/*` when they
   validate Workspace ownership. URL shape alone does not define isolation.
4. Cross-Workspace access returns `404` so the API does not reveal that a
   foreign object exists.
5. The current automatic Main Workspace onboarding is canonical. The older
   multi-step runtime/resource onboarding proposal is superseded.
6. Workspace product panels consume typed DTOs and purpose-built providers;
   raw JSON is only a development diagnostic, not a finished user surface.

## Architecture

### Workspace Context

Web and CLI callers provide a Workspace ID or enter through a documented
compatibility route that resolves the Main Workspace. Route handlers validate
input and construct a Workspace context. Service functions receive that context
explicitly.

Shared ownership helpers verify that a Project, Artifact, Run, installation,
or other Workspace-owned object belongs to the active Workspace. Callers must
use these helpers before reading or mutating the object.

### Capability Enforcement

A Project may select a skill, plugin, or design system only when that capability
is installed or bound to the same Workspace. Validation occurs in the daemon,
not only in the UI. Web and CLI surfaces present the same daemon error contract.

### Product Panels

Workspace panels are completed as independent vertical slices:

- Chat: list and open Workspace conversations and start Workspace-scoped work.
- Artifacts: list, inspect, and open Workspace-owned artifacts.
- Automations: list and operate Workspace-relevant automations through the
  existing automation API model.
- Design Systems and Plugins: replace raw JSON output with typed cards, empty
  states, loading states, errors, and installation or navigation actions.

Each panel stays focused and uses existing shared components from
`@open-design/components` where available. Component-owned styling uses
colocated CSS Modules.

## Data Flow

1. The router resolves the active Workspace.
2. The provider or CLI includes the Workspace identifier in its request.
3. The route validates request data and resolves the Workspace context.
4. The service checks ownership and capability bindings.
5. The daemon returns a typed DTO or a shared structured error.
6. The UI renders an explicit loading, success, empty, or error state.

Compatibility routes resolve Main Workspace once at their boundary and then
enter the same service flow. No downstream component introduces a new fallback.

## Error Handling

- Missing required Workspace context returns `WORKSPACE_REQUIRED`.
- A foreign Workspace object behaves as not found and returns `404`.
- An uninstalled capability returns
  `WORKSPACE_CAPABILITY_NOT_INSTALLED` with non-sensitive details sufficient
  for the caller to offer an installation action.
- Main Workspace creation is idempotent and has explicit list/order semantics.
- UI panels keep prior usable state during refresh where appropriate and expose
  actionable retry states for recoverable failures.

## Implementation Slices

Work proceeds one slice at a time. Each slice is delegated to a sub-agent; the
primary agent reviews the diff and independently verifies the result before the
next slice begins.

1. Fix the Main Workspace initialization test regression and document ordering
   semantics.
2. Inventory fallback sites and establish the shared Workspace-context and
   ownership helpers.
3. Enforce Workspace capability installation during capability use.
4. Add systematic cross-Workspace access isolation and negative tests.
5. Complete Project, Artifact, and Design System CLI parity.
6. Complete Workspace Chat.
7. Complete Workspace Artifacts.
8. Complete Workspace Automations.
9. Replace Design Systems and Plugins JSON panels with product UI.
10. Run cross-surface verification and a real local runtime smoke.
11. Update the two historical plans with completed and superseded decisions.

Slices may be narrowed further during implementation planning, but their order
must preserve the boundary-first dependency chain.

## Testing and Verification

Each behavior change starts with a falsifiable failing test at the cheapest
layer that observes the behavior. Applicable slices cover shared contracts,
daemon routes/services, CLI behavior, and web components.

Isolation coverage creates at least two Workspaces and verifies that Projects,
Artifacts, Runs, and capability installations cannot be read or mutated across
the boundary.

Before declaring closure, run:

- focused tests for every changed package;
- package-level typechecks for every changed package;
- `pnpm guard`;
- `pnpm typecheck`;
- a real `pnpm tools-dev` Workspace flow covering Web and CLI entry points.

Failures must be classified with evidence as a change regression, a pre-existing
failure, or an environment/sandbox limitation.

## Documentation Closure

The historical Loop onboarding and Workspace-native implementation plans are
updated after verification. Their checklists must distinguish:

- implemented and verified work;
- remaining work moved into this closure stream;
- steps superseded by the automatic Main Workspace decision;
- obsolete path or locale assumptions that must not be implemented.

The stale repository-wide roadmap is outside this design's implementation
scope, except that follow-up documentation must not use it as current completion
evidence.

## Acceptance Criteria

Workspace / Loop closure is complete only when:

1. No Workspace Chat, Artifacts, Automations, Design Systems, or Plugins panel
   relies on a placeholder or raw JSON product surface.
2. Core work-producing services receive explicit Workspace context.
3. Capability use is rejected unless installed in the owning Workspace.
4. Cross-Workspace access tests cover Projects, Artifacts, Runs, and
   capabilities.
5. Relevant Workspace features are available through both Web UI and `od` CLI.
6. Focused tests, package checks, repository checks, and real local smoke pass,
   or any unrelated environmental limitation is recorded with reproducible
   evidence.
7. Historical plans accurately label implemented, remaining, and superseded
   work.

## Non-Goals

- Restoring the superseded multi-step onboarding wizard.
- Mechanically moving every Project endpoint under a Workspace URL prefix.
- Replacing unrelated global product pages.
- Redesigning the overall Open Design information architecture.
- Addressing unrelated plugin marketplace, updater, observability, or daemon
  maintainability roadmap work.
