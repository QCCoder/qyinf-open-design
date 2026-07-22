# Autonomous Development SaaS Design

**Date:** 2026-07-22

**Status:** Approved in product-design discussion

**Implementation strategy:** Fork Open Design as the product codebase and evolve it independently

## 1. Summary

Build a public SaaS product that turns an initial requirement or bug report into a managed, traceable AI development task. Each task starts with the user's original prompt and keeps all clarification, prototype review, debugging, development progress, artifacts, tests, commits, and pull requests in one canonical chat timeline.

The product is an independent fork of Open Design (OD), not a composition of OD plus a separate product. It retains OD's Studio experience, portable Skill model, artifact previews, question forms, and local AI CLI execution approach. It replaces OD's local, single-user assumptions with Workspace isolation, a multi-tenant control plane, persistent task workflows, a queue-backed execution plane, Git-backed resources, and external approval channels.

## 2. Product principles

1. **One task, one canonical conversation.** Background execution may use multiple jobs, stages, or AI CLI processes, but users see one ordered chat timeline.
2. **Workspace is the management and security boundary.** Repositories, knowledge bases, Skills, workflows, members, channels, credentials, policies, and tasks belong to a Workspace.
3. **Requirements and bugs share one task system.** Task type selects dynamic fields and a Workflow Skill; it does not create a second execution engine.
4. **Skills connect workflows to resources.** Resources store durable data. Skills define how that data is discovered, read, changed, reviewed, and delivered.
5. **Git is the source of truth for code and knowledge.** Search indexes are derived caches. Every run records immutable resource revisions.
6. **Rules decide whether work may start; AI decides how to route it.** Deterministic policy gates precede AI triage.
7. **External replies are explicitly correlated.** Enterprise WeChat and email replies resolve through a unique Interaction record, never through model guessing.
8. **Human approval gates irreversible or high-risk actions.** AI may prepare branches and pull requests but cannot merge or deploy to production automatically.
9. **The fork evolves independently.** The product does not promise conflict-free synchronization with OD upstream.

## 3. Scope

### 3.1 In scope

- Public SaaS authentication and Workspace isolation.
- Unified task management for requirements and bugs.
- A Task Studio derived from the OD Project Studio.
- Multiple Git code repositories per Workspace.
- Git-backed knowledge repositories per Workspace.
- Portable `SKILL.md` support, Workspace Skill installation, permissions, and immutable snapshots.
- Workflow Skills for requirement development and bug fixing.
- Automatic task triggering, triage, queuing, retries, and recovery.
- AI execution through installed CLIs such as Codex, Claude Code, or OpenCode.
- Prototype, specification, plan, test report, diff, commit, and pull request artifacts.
- Enterprise WeChat as the primary external approval channel and email as fallback.
- Auditing of resource revisions, Skill versions, commands, approvals, and artifacts.

### 3.2 Non-goals for the first implementation cycle

- Automatic pull request merging or production deployment.
- Cross-Workspace resource access or sharing.
- A general project-management suite with sprints, roadmaps, or portfolio planning.
- An unrestricted autonomous agent developed by this product. The system orchestrates existing AI CLIs.
- Replacing standard Agent Skills with a product-specific DSL.
- Treating unreviewed chat output as trusted knowledge.
- Guaranteed upstream compatibility after the OD fork diverges.

## 4. Product information architecture

The product presents Workspace as the top-level container:

```text
Workspace
├── Overview
├── Task management
│   ├── Requirement tasks
│   └── Bug tasks
├── Execution history
├── Resources
│   ├── Code repositories
│   └── Knowledge repositories
├── Skills
├── Workflows and automations
└── Administration
    ├── Members and permissions
    ├── Enterprise WeChat and email
    └── Credentials and policies
```

Task management uses one list and one search surface. Users filter by task type, state, owner, priority, labels, related resources, or "waiting for me." Opening a task enters its Task Studio.

### 4.1 Task Studio

The Task Studio retains OD's core interaction model:

- The original requirement or bug description is the first user message.
- Every human response, including a response received through Enterprise WeChat or email, appears in the same conversation with source metadata.
- Agent questions, stage progress, blocked reasons, and recovery events appear chronologically.
- Prototype, specification, plan, test report, knowledge proposal, commit, and pull request artifacts render as openable cards.
- A secondary artifact view lists every artifact and version while preserving a link back to its source message.
- Background jobs remain implementation details. They do not create competing user-visible conversations.

## 5. Core domain model

### 5.1 Workspace

A Workspace owns members, roles, resource connections, Skills, workflows, automation rules, channel configuration, secrets, budgets, concurrency limits, and tasks. Every API operation is authorized against a Workspace before data access.

### 5.2 Task

A Task is the unified work item. Shared fields include:

- ID, title, original prompt, type, priority, owner, reviewers, labels, and timestamps.
- Canonical conversation ID.
- Workflow Skill and current workflow stage.
- Common execution state.
- Resource bindings and Skill snapshots.
- Current open Interaction, if any.

Supported initial types are `requirement` and `bug`.

Requirement-only fields include acceptance criteria, target user, prototype reviewer, and requested delivery date. Bug-only fields include severity, environment, reproduction steps, logs, and screenshots.

Common execution states are:

```text
pending → queued → running → waiting_for_human → queued
                         ↘ blocked
                         ↘ failed
                         ↘ cancelled
running → pull_request_open → completed
```

Workflow-specific stages remain separate from these common states. A requirement may be at `prototype_review` while its common state is `waiting_for_human`; a bug may be at `reproduction` while its common state is `running`.

### 5.3 Run and Stage checkpoint

A Run is one attempt to execute a Task stage. It records the Worker, AI CLI profile, model, timestamps, input snapshot, event stream, outputs, cost, and final classification. A successful stage creates a checkpoint. Recovery starts from the most recent successful checkpoint instead of replaying completed side effects.

### 5.4 Artifact

An Artifact is a versioned output linked to its Task, source message, Run, Stage, Skill snapshot, and resource revisions. Artifact types include prototype, specification, development plan, test report, diff, pull request, and knowledge proposal.

### 5.5 Interaction

An Interaction represents one unresolved question or approval request. It records:

- Task, conversation, Stage, and Run IDs.
- Prompt, response schema, allowed responders, expiry, and status.
- Channel deliveries and provider message IDs.
- The accepted answer, responder identity, channel, and timestamp.

Only the first valid answer atomically completes an Interaction.

### 5.6 Execution Job

An Execution Job is a queue record for one Task stage attempt. Its idempotency key derives from Task, Stage, and input resource snapshot. A lease ensures that only one Worker executes the same stage at a time.

## 6. Resources and Skills

### 6.1 Resource model

Code repositories and knowledge repositories are both Git-backed Workspace resources.

A code repository stores provider, clone URL, default branch, credential reference, webhook status, and default access policy. A knowledge repository stores the same Git identity plus owners, content scope, index revision, and knowledge-write policy.

A Task binds resources through immutable Resource Bindings:

- Resource ID and Commit SHA.
- Role such as primary code, related code, or knowledge.
- Access mode: `read-only`, `read-write`, or `propose-only`.
- Worker mount path and derived index revision.

A multi-repository task may change multiple repositories. Each writable repository receives its own task branch and pull request. Read-only related repositories are available for cross-service understanding but cannot be modified unless a policy-approved permission upgrade occurs.

### 6.2 Knowledge repository

A knowledge repository is an ordinary versioned directory, not a separate proprietary content store. It may contain product rules, API documentation, architecture decision records, runbooks, code conventions, glossaries, and incident retrospectives.

Full-text and vector indexes are derived per knowledge Commit and always filtered by Workspace and resource authorization. Search results must return file and revision citations. Indexes may be deleted and rebuilt without data loss.

Task completion does not directly write trusted knowledge. The knowledge Skill extracts evidence-backed candidate rules, decisions, or retrospectives and creates a knowledge change proposal containing a diff, sources, and affected scope. An authorized reviewer merges the proposal. The merged Commit triggers index refresh and becomes available to future tasks.

### 6.3 Skill model

The product retains the standard portable `SKILL.md` format. A Skill may include scripts, assets, references, and capability declarations. Workspace administrators install, upgrade, disable, and authorize Skills from built-in sources, a registry, an uploaded directory, or Git.

Workflow determines **when** work occurs. Skill determines **how** it occurs.

The initial capability set includes:

- `repo`: checkout, branch, diff, commit, and pull request preparation.
- `knowledge`: search, cite, propose changes, and refresh derived indexes.
- `prototype`: use code and knowledge context to create and revise prototypes.
- `coding`: implement, test, debug, and summarize source changes.
- `delivery`: publish commits, create pull requests, and notify stakeholders.
- `auto-development`: orchestrate the preceding Skills as a Workflow Skill.
- `triage`: classify the Task, select a Workflow Skill, suggest resources, and assess risk.

Each Run stores an immutable Skill snapshot. Skill upgrades do not alter historical Tasks. Capabilities such as shell execution, network access, Git writes, and connector access are explicitly declared and authorized by Workspace policy.

## 7. Architecture

The OD fork evolves into two logical planes within one product codebase.

### 7.1 SaaS control plane

The control plane contains:

- Web application and Task Studio.
- Authentication, Workspace membership, and authorization.
- Task, conversation, artifact, workflow, Interaction, and automation APIs.
- PostgreSQL for transactional state.
- Object storage for attachments, prototypes, logs, and reports.
- A durable job queue and scheduler.
- A secret store for Git, model, and channel credentials.
- Git provider, Enterprise WeChat, and email adapters.

The control plane never executes customer code.

### 7.2 Execution plane

The execution plane contains a Worker pool. A Worker claims a leased Job, creates an isolated temporary environment, checks out only the authorized resource revisions, resolves immutable Skill snapshots, injects short-lived credentials, invokes the selected AI CLI, and streams normalized events back to the control plane.

The OD daemon's CLI discovery, launch, stream parsing, prompt construction, Skill handling, question-form protocol, and artifact protocol provide the starting implementation. Local SQLite, Electron, loopback trust, local folder picker, and local data-root assumptions are replaced rather than exposed as SaaS contracts.

Worker files are disposable. Durable business state remains in the control plane.

## 8. Primary flows

### 8.1 Automatic task start

1. A user creates a Task with an original prompt and Task type.
2. The creation event evaluates Workspace automation rules.
3. Deterministic checks verify state, labels, time window, concurrency, budget, credentials, and disabled-task markers.
4. The triage Skill selects a Workflow Skill, suggests resource bindings, and classifies risk.
5. The Policy Gate chooses one result:
   - auto-start;
   - ask for missing information or approval;
   - block with a visible reason.
6. An eligible stage creates an idempotent Execution Job.
7. A periodic scanner finds eligible-but-unstarted, stuck, or safely retryable Tasks. It is a recovery mechanism, not the primary trigger.

### 8.2 Requirement workflow

```text
intake → clarification → prototype → prototype_review
       → specification → development_plan → implementation
       → validation → pull_request → completed
```

Prototype approval is a mandatory human gate before specification and development.

### 8.3 Bug workflow

```text
intake → reproduce → red_test → fix_plan → implementation
       → validation → pull_request → completed
```

The workflow asks for human input when reproduction evidence is missing, the intended behavior is ambiguous, or permissions must be upgraded. UI-affecting bugs may insert an optional prototype review stage.

### 8.4 External approval

1. A Stage creates an Interaction.
2. Channel adapters deliver the same Interaction to the Task Studio, Enterprise WeChat, and optionally email.
3. Enterprise WeChat actions use signed tokens. Email uses a unique reply address or signed action link.
4. Inbound requests are signature-verified, mapped to a Workspace identity, authorized against allowed responders, and deduplicated.
5. The first valid response atomically completes the Interaction.
6. The response becomes a user message in the canonical Task conversation with channel metadata.
7. The blocked Stage is re-queued and resumes from its checkpoint.

A free-text group message such as "可以" is never guessed into a Task. It is accepted only when it replies to a known bot message, carries an Interaction token, uses a unique reply route, or explicitly names a Task ID. Otherwise, the bot offers a list of pending Interactions.

## 9. Automation policy

Workspace automation rules configure:

- Eligible Task types, labels, priorities, and states.
- Immediate or scheduled execution windows.
- Maximum concurrent Tasks and per-Task time/cost budgets.
- Allowed AI CLI profiles and models.
- Automatically granted capabilities.
- Mandatory approval gates.
- Prohibited actions.

The initial prohibited actions are pull request merge, production deployment, cross-Workspace reads, and use of undeclared credentials.

## 10. Security and isolation

- Every control-plane query and mutation is scoped and authorized by Workspace.
- Each Task stage runs in an isolated disposable environment.
- Workers receive only required resources and short-lived secrets.
- Network egress is restricted by policy to required Git, package, model, and connector endpoints.
- Repository write access is granted per Resource Binding, not inherited from broad Workspace access.
- Skill capabilities are checked before Worker launch and enforced by mounts, credentials, and network policy.
- The audit trail records Skill and resource snapshots, commands, approvals, artifacts, commits, and external channel events.
- AI cannot merge pull requests, deploy to production, or silently promote knowledge.

## 11. Failure handling

- Stage checkpoints make execution resumable.
- Transient infrastructure failures use bounded exponential-backoff retries.
- Deterministic failures such as missing information, failed tests, denied capability, or invalid credentials transition the Task to `blocked` with a visible explanation.
- Queue redelivery is safe because Jobs use idempotency keys and leases.
- Cancellation terminates the Worker, revokes temporary credentials, releases leases, and records a terminal event.
- Multi-repository changes remain on separate task branches. Validation failure prevents a ready pull request; policy may allow a clearly marked draft pull request for inspection.
- Enterprise WeChat delivery failure does not block the Task Studio. The notification adapter retries and may fall back to email.
- Duplicate or late Interaction replies return the existing accepted result and never resume the Task twice.

## 12. Validation strategy

### 12.1 Unit tests

- Task and Workflow state transitions.
- Policy evaluation, resource authorization, and capability gates.
- Job idempotency, leases, retry classification, and checkpoints.
- Interaction validation, identity mapping, deduplication, and expiry.
- Skill snapshot resolution and Resource Binding construction.

### 12.2 Integration tests

- Use OD's mock CLI approach to replay deterministic Agent event streams.
- Verify Git checkout, branch, diff, commit, and multi-repository behavior against fixtures.
- Verify knowledge indexing, citations, proposals, merge events, and index refresh.
- Verify Enterprise WeChat and email adapters with signed callback fixtures.
- Verify artifact storage and canonical chat event ordering.

### 12.3 End-to-end and security tests

- Requirement: prompt → clarification → prototype approval → specification → implementation → pull request.
- Bug: report → reproduction → red test → fix → validation → pull request.
- Simultaneous Tasks with replies arriving through different channels.
- Worker crash and checkpoint recovery without duplicated messages or pull requests.
- Cross-Workspace attempts to read repositories, knowledge, artifacts, logs, or secrets must fail.
- Queue redelivery, duplicate webhooks, expired Interactions, and channel outages.

## 13. Delivery decomposition

The full product is too large for one implementation plan. Deliver it through five ordered milestones, each with its own specification, implementation plan, and acceptance tests.

### Milestone 1: SaaS foundation and Task Studio

- Establish the independent OD fork and product identity.
- Add authentication and Workspace membership.
- Replace local project persistence with PostgreSQL-backed Tasks, messages, and artifacts.
- Implement unified Task management and the canonical Task Studio.
- Support manual task creation and manual stage execution.

### Milestone 2: Resources, Skills, and Worker execution

- Add Git code and knowledge resources.
- Implement Resource Bindings and immutable snapshots.
- Retain and govern standard Skills.
- Split disposable Worker execution from the control plane.
- Run one manually selected Workflow Skill through an AI CLI.

### Milestone 3: Workflow automation

- Implement common Task states, Workflow stages, checkpoints, Jobs, leases, and retries.
- Add requirement and bug Workflow Skills.
- Add automation rules, triage, Policy Gate, immediate triggers, and recovery scanning.

### Milestone 4: External interactions

- Implement persistent Interactions.
- Add Enterprise WeChat delivery and callbacks.
- Add email fallback.
- Resume a waiting Stage from an externally supplied answer.

### Milestone 5: Delivery and knowledge growth

- Add multi-repository branches, validation, commits, and pull requests.
- Add evidence-backed knowledge proposals and reviewer merge flow.
- Complete auditing, budgets, security tests, and failure-injection coverage.

## 14. OD fork and licensing

The repository is Apache-2.0 licensed. The fork must preserve the root license and applicable copyright notices, mark modified files where required, and retain the separate licenses of bundled Skills, templates, and vendored assets. The product should inventory third-party content before redistribution.

The fork is the sole product codebase. It does not call an externally deployed OD service and does not maintain a second application that embeds fragments of OD. Upstream changes may be evaluated and manually ported, but upstream compatibility is not an architectural requirement.

## 15. Accepted decisions

- The product is a public SaaS.
- It is an independent, diverging fork of OD rather than a composed system.
- Workspace is the resource, permission, Skill, workflow, automation, and task boundary.
- Requirements and bugs share one Task management surface and engine.
- One Task has one canonical chat timeline.
- Code repositories and knowledge bases are Git-backed Workspace resources.
- Skills mediate how workflows use resources and remain standard, portable `SKILL.md` packages.
- New Tasks trigger immediately after deterministic rule checks; periodic scanning provides recovery.
- Enterprise WeChat and email answers resolve through explicit Interactions.
- Human review is required before prototype approval, irreversible Git actions, and knowledge promotion.
- The implementation is decomposed into five milestones.
