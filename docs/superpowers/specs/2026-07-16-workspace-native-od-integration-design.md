# Workspace-Native OD Integration Design

Date: 2026-07-16
Status: Approved for implementation planning

## Context

Workspace currently appears inside the Open Design shell, but it is still modeled as a feature area adjacent to native OD capabilities. Earlier product direction requires Workspace to become the native operating scope for OD, not a standalone surface outside Projects, Chat, Artifacts, Design Systems, Skills, Plugins, Backlog, Repositories, and Automations.

The current codebase has partial visual shell integration, but the product and data model still allow OD objects to exist without a Workspace boundary. This design replaces that split with a Workspace-first architecture.

The user confirmed there is no old data that must be preserved. Therefore this design does not include legacy data migration, compatibility layers, or long-term redirects for old workspace-less routes.

## Goals

- Make Workspace the top-level OD operating scope.
- Ensure every work-producing OD object belongs to exactly one Workspace.
- Keep OD native capabilities visibly available in the main shell.
- Treat Design Systems, Skills, and Plugins as global reusable library objects that must be linked or installed into a Workspace before use.
- Remove old workspace-less project, chat, and artifact entry points.
- Keep UI and CLI surfaces aligned through shared daemon HTTP APIs and shared contracts.

## Non-Goals

- No legacy data migration.
- No long-term adaptor layer between old Project-first and new Workspace-first models.
- No standalone Workspace island that duplicates OD navigation.
- No hiding OD native capabilities under bottom-only Library or Settings navigation.

## Product Model

Workspace is not a module. It is the active OD context.

The OD shell should always make the current Workspace visible through a Workspace switcher. Within the active Workspace, the user can access native OD capabilities such as Chat, Projects, Files, Artifacts, Backlog, Repositories, Automations, Design Systems, Skills, Plugins, Library, and Marketplace.

OD global capabilities remain visible in the main navigation. Settings can remain a lower-priority shell item, but Design Systems, Skills, Plugins, Library, and Marketplace should not be hidden there.

Design Systems, Skills, and Plugins should use a two-level experience:

- Current Workspace: installed or linked capabilities available to the active Workspace.
- Global Library: reusable capabilities that can be added to the active Workspace.

## Domain Model

Workspace is the root business container for generated work.

Required ownership:

- Project must have `workspaceId`.
- Chat, Conversation, and Run must have `workspaceId`; they may also have `projectId`.
- File workspace records must have `workspaceId`; project-specific files may also have `projectId`.
- Artifact must have `workspaceId`; it may reference a Project, Chat, Run, or Automation as source.
- Backlog items must have `workspaceId`.
- Repositories must have `workspaceId`.
- Automations must have `workspaceId`.

Reusable capability objects remain global:

- Design System definitions are global library objects.
- Skill definitions are global library objects.
- Plugin definitions are global library objects.

Workspace usage is represented through explicit binding records:

- `workspace_design_systems`
- `workspace_skills`
- `workspace_plugins`

A Workspace may define defaults such as default Design System, default Skill set, or default Plugin policy. Chat, Project generation, and Automation flows should resolve these defaults from the active Workspace.

On a fresh environment, the daemon should create a `Main Workspace` if no Workspace exists. This is initialization only, not migration.

Core rule: OD work results must belong to a Workspace. OD reusable capabilities may exist globally, but they must be linked or installed before a Workspace can use them.

## Web Routing

Workspace-scoped routes become the canonical web surface:

- `/workspaces/:workspaceId`
- `/workspaces/:workspaceId/chat`
- `/workspaces/:workspaceId/projects`
- `/workspaces/:workspaceId/projects/:projectId`
- `/workspaces/:workspaceId/artifacts`
- `/workspaces/:workspaceId/design-systems`
- `/workspaces/:workspaceId/skills`
- `/workspaces/:workspaceId/plugins`
- `/workspaces/:workspaceId/backlog`
- `/workspaces/:workspaceId/repos`
- `/workspaces/:workspaceId/automations`

Workspace-less business routes should be removed as user-facing entry points:

- `/projects`
- `/projects/:projectId`
- `/chat`
- `/artifacts`

Because there is no old data, these routes do not need compatibility redirects.

## API and Contracts

Shared contract types must model Workspace scope explicitly before web or CLI callers are updated.

API requirements:

- Creating Project, Chat, Artifact, Backlog item, Repository, and Automation records requires `workspaceId`.
- Listing work-producing objects filters by `workspaceId`.
- Reading a single object validates that it belongs to the requested Workspace.
- Workspace-less create and list semantics are removed.
- Global library APIs may list Design Systems, Skills, and Plugins without Workspace scope, but installation or use requires a Workspace-scoped endpoint.

Expected endpoint shape should favor explicit Workspace scope, for example:

- `GET /api/workspaces`
- `POST /api/workspaces`
- `GET /api/workspaces/:workspaceId/projects`
- `POST /api/workspaces/:workspaceId/projects`
- `GET /api/workspaces/:workspaceId/artifacts`
- `POST /api/workspaces/:workspaceId/design-systems/install`
- `POST /api/workspaces/:workspaceId/skills/install`
- `POST /api/workspaces/:workspaceId/plugins/install`

Exact endpoint names can follow existing daemon route conventions during implementation, but the contract must preserve Workspace ownership.

## CLI

Every user-facing capability must remain reachable through `od` and the web UI.

Workspace commands:

- `od workspace list --json`
- `od workspace create <name> --json`
- `od workspace use <id|name>`

Workspace-scoped commands:

- `od project create --workspace <id|name> --json`
- `od chat --workspace <id|name> --prompt-file <path|-> --json`
- `od artifact list --workspace <id|name> --json`
- `od design-system install --workspace <id|name> <design-system> --json`
- `od skill install --workspace <id|name> <skill> --json`
- `od plugin install --workspace <id|name> <plugin> --json`

The CLI may support a locally remembered current Workspace for human convenience, but machine-composable commands must accept explicit `--workspace` and support `--json`. Long prompts must continue to support `--prompt-file <path|->`.

## Implementation Order

This is a one-shot architecture change, not a gradual compatibility rollout.

Recommended order:

1. Update contracts and daemon persistence models so work-producing DTOs and records require `workspaceId`.
2. Update daemon HTTP routes to enforce Workspace scope and remove workspace-less creation/listing.
3. Add Workspace installation/binding APIs for Design Systems, Skills, and Plugins.
4. Update `od` CLI commands with explicit `--workspace`, `--json`, and shared endpoint usage.
5. Update the web shell so the Workspace switcher is the active OD context.
6. Replace standalone Workspace pages with native OD pages scoped to `/workspaces/:workspaceId/...`.
7. Remove old workspace-less Projects, Chat, and Artifacts entry points.
8. Add focused tests for Workspace ownership and cross-Workspace isolation.

## Acceptance Criteria

- Fresh startup creates `Main Workspace` when no Workspace exists.
- Project creation requires and persists `workspaceId`.
- Chat-created Run and Artifact records persist the active `workspaceId`.
- Artifact lists are isolated by Workspace.
- Backlog, Repository, and Automation lists are isolated by Workspace.
- Design System, Skill, and Plugin use inside Chat or Project flows requires Workspace installation or linking.
- Switching Workspace changes visible Projects, Artifacts, Backlog, Repositories, and Automations.
- Web and CLI use the same `/api/*` endpoints and shared contract types.
- Workspace-less Project, Chat, and Artifact business entry points are removed.
- `pnpm guard` and `pnpm typecheck` pass.
- Package-scoped tests or e2e checks cover Workspace scope enforcement where behavior crosses web, CLI, daemon, and contracts.

## Open Questions for Implementation Planning

- Which existing persistence tables should be renamed versus extended with `workspaceId`?
- Should the default Workspace preference live in daemon config, user settings, or CLI-local state?
- Which Workspace-scoped route names best match the current daemon route organization without creating duplicate API concepts?
- Which existing UI pages can be moved under Workspace scope directly, and which should be split into global library plus Workspace-installed views?

## Visual Notes

During brainstorming, two shell/navigation directions were explored. The approved direction is:

- Workspace is a scope switcher.
- OD capabilities remain visible in the primary navigation.
- Design Systems, Skills, and Plugins expose both Workspace-installed and global-library states.

The visual companion sketches are stored under `.superpowers/brainstorm/63602-1784212743/content/`.
