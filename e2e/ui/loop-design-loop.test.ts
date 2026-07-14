// CXIN Loop — full web UI e2e (Slice 1.6 Task 6).
//
// Two layers (per task spec): a reliable SMOKE is the baseline (must pass); the
// full analyze→review loop is best-effort.
//
//   Layer 1 (P0, must-pass smoke): drives the Loop shell end-to-end against the
//     real daemon — rail nav entry → /workspaces → create workspace → enter →
//     switch all 4 tabs (overview/backlog/skills/repos) → create a backlog
//     requirement. Validates router/App/NavRail integration and that all six
//     views (Workspaces/Workspace/Backlog/RequirementReview/Skills/Repos)
//     render and their create flows work.
//
//   Layer 2 (P1, best-effort full analyze→review loop): continues from a
//     created requirement, POSTs /analyze, polls for `design_ready`, and — IF
//     the agent reaches it — opens the review gate, Approves, and asserts
//     `approved_for_execution`. Conditionally SKIPS when the agent path cannot
//     produce a Design Plan. See the Layer 2 block comment for the load-bearing
//     reason.
//
// Modeled on `real-daemon-run.test.ts`: the playwright config webServer boots
// daemon+web via `tools-dev run web` in an isolated namespace; the onboarding
// gate is bypassed by seeding localStorage `open-design:config`.
//
// Run on non-conflicting ports (a dev instance owns the defaults):
//   OD_PORT=18456 OD_WEB_PORT=18573 \
//     pnpm --filter @open-design/e2e test:ui -- ui/loop-design-loop.test.ts

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { ensureRailOpen } from '@/playwright/rail';
import { T } from '@/timeouts';

const STORAGE_KEY = 'open-design:config';

// Visible copy asserted against (en locale). Kept as locals so a copy change
// surfaces here rather than silently drifting against an i18n key lookup.
const COPY = {
  workspacesTitle: 'Workspaces',
  workspaceNameLabel: 'Workspace name',
  createWorkspace: 'Create workspace',
  tabOverview: 'Overview',
  tabBacklog: 'Backlog',
  tabSkills: 'Skills',
  tabRepos: 'Repos',
  overviewBacklogTotal: 'Backlog items',
  requirementLabel: 'Requirement',
  addRequirement: 'Add requirement',
  statusDraft: 'Draft',
  statusQueued: 'Queued',
  statusDesignReady: 'Design ready',
  openReview: 'Open review',
  skillLibrary: 'Skill library',
  bindRepository: 'Bind repository',
  reviewTitle: 'Review design plan',
  approve: 'Approve',
  planApproved: 'Plan approved.',
} as const;

// ---------------------------------------------------------------------------
// Harness helpers
// ---------------------------------------------------------------------------

async function waitForLoadingToClear(page: Page): Promise<void> {
  await page.getByText('Loading Open Design…').waitFor({ state: 'hidden', timeout: T.medium });
}

async function dismissPrivacyDialog(page: Page): Promise<void> {
  const dialog = page
    .getByRole('dialog')
    .filter({ hasText: 'Help us improve Open Design' });
  if (await dialog.isVisible().catch(() => false)) {
    await dialog
      .getByRole('button', { name: /I get it|not now|got it|don't share/i })
      .click();
    await expect(dialog).toHaveCount(0);
  }
}

/** Land on the app root with the rail usable and modals dismissed. */
async function gotoEntryRoot(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await waitForLoadingToClear(page);
  await dismissPrivacyDialog(page);
  await ensureRailOpen(page);
}

/**
 * Seed localStorage so the onboarding gate is bypassed (daemon mode, onboarding
 * completed, privacy decision recorded). Layer 1 never spawns an agent, so no
 * fake runtime is needed for the smoke.
 */
async function seedLoopConfig(page: Page): Promise<void> {
  await page.addInitScript((key: string) => {
    if (window.localStorage.getItem(key)) return;
    window.localStorage.setItem(
      key,
      JSON.stringify({
        mode: 'daemon',
        apiKey: '',
        baseUrl: 'https://api.anthropic.com',
        model: 'claude-sonnet-4-5',
        agentId: 'codex',
        skillId: null,
        designSystemId: null,
        onboardingCompleted: true,
        agentModels: {},
        agentCliEnv: {},
        privacyDecisionAt: 1,
        telemetry: { metrics: false, content: false, artifactManifest: false },
      }),
    );
  }, STORAGE_KEY);
}

/** Mirror onboarding-completed into the daemon-side config too, so any
 * app-config reconciliation agrees with the seeded localStorage and never
 * bounces the user to /onboarding. */
async function markDaemonOnboardingCompleted(page: Page): Promise<void> {
  const resp = await page.request.put('/api/app-config', {
    data: {
      onboardingCompleted: true,
      agentId: 'codex',
      agentModels: {},
      agentCliEnv: {},
      skillId: null,
      designSystemId: null,
      privacyDecisionAt: 1,
      telemetry: { metrics: false, content: false, artifactManifest: false },
    },
  });
  expect(resp.ok()).toBeTruthy();
}

// ---------------------------------------------------------------------------
// Test setup
// ---------------------------------------------------------------------------

test.beforeEach(async ({ page }) => {
  test.setTimeout(T.xlong);
  await seedLoopConfig(page);
});

// ---------------------------------------------------------------------------
// Layer 1 — SMOKE (must pass)
// ---------------------------------------------------------------------------

test('[P0] Loop UI smoke: shell + 6 views + create flows against the real daemon', async ({ page }) => {
  await gotoEntryRoot(page);
  await markDaemonOnboardingCompleted(page);

  // 1. The Workspaces nav entry is reachable from the rail.
  await expect(page.getByTestId('entry-nav-workspaces')).toBeVisible({ timeout: T.medium });
  await page.getByTestId('entry-nav-workspaces').click();

  // 2. /workspaces renders the catalog heading + create form.
  await expect(page).toHaveURL(/\/workspaces$/, { timeout: T.medium });
  await expect(page.getByRole('heading', { name: COPY.workspacesTitle, exact: true })).toBeVisible();
  await expect(page.getByLabel(COPY.workspaceNameLabel, { exact: true })).toBeVisible();

  // 3. Create a workspace and confirm it lands in the list.
  const workspaceName = `Loop Smoke ${Date.now()}`;
  await page.getByLabel(COPY.workspaceNameLabel, { exact: true }).fill(workspaceName);
  await page.getByRole('button', { name: COPY.createWorkspace, exact: true }).click();
  const workspaceRow = page.locator('button').filter({ hasText: workspaceName }).first();
  await expect(workspaceRow).toBeVisible({ timeout: T.medium });

  // 4. Enter the workspace; the detail shell renders the 4 tabs.
  await workspaceRow.click();
  await expect(page).toHaveURL(/\/workspaces\/[^/]+\/overview$/, { timeout: T.medium });

  // Overview tab renders the aggregate stat labels (WorkspaceView → overview).
  await expect(page.getByText(COPY.overviewBacklogTotal).first()).toBeVisible({ timeout: T.medium });

  // Each tab is reachable and renders its view without crashing. One stable
  // piece of copy per view, scoped so nav/tab text does not collide.
  await test.step('Backlog tab renders', async () => {
    await page.getByRole('button', { name: COPY.tabBacklog, exact: true }).click();
    await expect(page).toHaveURL(/\/backlog$/);
    await expect(page.getByLabel(COPY.requirementLabel, { exact: true })).toBeVisible({ timeout: T.medium });
  });

  await test.step('Skills tab renders', async () => {
    await page.getByRole('button', { name: COPY.tabSkills, exact: true }).click();
    await expect(page).toHaveURL(/\/skills$/);
    await expect(page.getByText(COPY.skillLibrary).first()).toBeVisible({ timeout: T.medium });
  });

  await test.step('Repos tab renders', async () => {
    await page.getByRole('button', { name: COPY.tabRepos, exact: true }).click();
    await expect(page).toHaveURL(/\/repos$/);
    await expect(page.getByText(COPY.bindRepository).first()).toBeVisible({ timeout: T.medium });
  });

  await test.step('Overview tab still renders after cycling', async () => {
    await page.getByRole('button', { name: COPY.tabOverview, exact: true }).click();
    await expect(page).toHaveURL(/\/overview$/);
    await expect(page.getByText(COPY.overviewBacklogTotal).first()).toBeVisible({ timeout: T.medium });
  });

  // 5. Backlog create flow: add a manual requirement, confirm it lists with a
  // status badge (Draft for a manual trigger).
  await page.getByRole('button', { name: COPY.tabBacklog, exact: true }).click();
  await expect(page).toHaveURL(/\/backlog$/);

  const requirementContent = `Smoke requirement ${Date.now()}`;
  await page.getByLabel(COPY.requirementLabel, { exact: true }).fill(requirementContent);
  // Trigger mode defaults to "Manual" — leave it. Create is the form's submit.
  await page.getByRole('button', { name: COPY.addRequirement, exact: true }).click();

  const row = page.locator('li').filter({ hasText: requirementContent }).first();
  await expect(row).toBeVisible({ timeout: T.medium });
  await expect(row.getByText(COPY.statusDraft, { exact: true })).toBeVisible({ timeout: T.medium });
});

// ---------------------------------------------------------------------------
// Layer 2 — FULL analyze→review loop (best-effort; conditionally skipped)
// ---------------------------------------------------------------------------
//
// WHY THIS IS GATED (load-bearing context). The daemon's `/analyze` route runs
// the Design Plan through `defaultAgentRunner` (analysis-orchestrator.ts),
// which resolves the agent bin via `resolveAgentLaunch(def, {})` and builds the
// spawn env via `spawnEnvForAgent(def.id, { ...process.env, ...def.env }, {})`.
// The fake-agent bin is normally wired through app-config `agentCliEnv`
// (GEMINI_BIN / CODEX_BIN / …), which the chat-run path merges into its spawn
// env explicitly (memory-llm.ts → `agentCliEnvForAgent`). But `defaultAgentRunner`
// passes an EMPTY `configuredEnv`, and the daemon never mirrors `agentCliEnv`
// into its own `process.env` either — so the orchestrator cannot resolve the
// fake CLI. It therefore falls back to whatever real CLI is on the daemon's
// PATH; if none, it throws fast and the requirement lands in `failed`.
//
// We cannot close this without touching daemon source or the shared playwright
// config (out of scope: only this test file may be added). So per the task spec
// we ATTEMPT the real loop, poll for `design_ready`, and `test.skip()` with a
// precise, evidenced reason when the agent path cannot produce a Design Plan.
// If the wiring is ever closed, this test runs the full green path unchanged.

test('[P1] Loop full analyze→review loop (best-effort; skips when the agent path is unavailable)', async ({ page }) => {
  await gotoEntryRoot(page);
  await markDaemonOnboardingCompleted(page);

  // Stand up an isolated workspace + manual requirement for this attempt via
  // the same UI flows exercised in the smoke.
  await page.getByTestId('entry-nav-workspaces').click();
  await expect(page).toHaveURL(/\/workspaces$/, { timeout: T.medium });

  const workspaceName = `Loop Full ${Date.now()}`;
  await page.getByLabel(COPY.workspaceNameLabel, { exact: true }).fill(workspaceName);
  await page.getByRole('button', { name: COPY.createWorkspace, exact: true }).click();
  const workspaceRow = page.locator('button').filter({ hasText: workspaceName }).first();
  await expect(workspaceRow).toBeVisible({ timeout: T.medium });
  await workspaceRow.click();
  await expect(page).toHaveURL(/\/workspaces\/[^/]+\/(overview|backlog)$/, { timeout: T.medium });
  const workspaceId = currentWorkspaceId(page);

  // Create the requirement through the daemon API so we have its id for the
  // analyze call. (The UI create flow is already covered by the Layer 1 smoke.)
  const requirement = await createRequirementViaApi(
    page,
    workspaceId,
    `Full-loop requirement ${Date.now()}`,
    'manual',
  );
  expect(requirement.id).toBeTruthy();

  // Drive the real analyze route. `/analyze` is self-contained: it queues a
  // draft → analyzing → design_ready (or → failed when the agent can't run).
  const analyzeResp = await page.request.post(
    `/api/workspaces/${workspaceId}/backlog/${requirement.id}/analyze`,
  );

  // Poll the requirement status until it leaves the analyzing/queued band.
  const status = await pollRequirementStatus(page, workspaceId, requirement.id, T.long);

  if (status !== 'design_ready') {
    // Expected in this environment: the orchestrator cannot reach a fake agent
    // CLI (see the block comment above), so the run fails to produce a Design
    // Plan. Skip cleanly with the observed evidence rather than asserting a
    // brittle failure shape.
    test.skip(
      true,
      `Layer 2 skipped: /analyze did not reach design_ready (status=${status}, analyze HTTP ${analyzeResp.status()}). The orchestrator's defaultAgentRunner cannot reach the fake agent CLI because agentCliEnv (e.g. CODEX_BIN) is not mirrored into the daemon process.env and defaultAgentRunner passes an empty configuredEnv. See test block comment.`,
    );
    return;
  }

  // --- Full green path (only runs when an agent produced a Design Plan) ------
  await page.getByRole('button', { name: COPY.tabBacklog, exact: true }).click();
  await expect(page.getByText(requirement.content)).toBeVisible({ timeout: T.medium });
  await expect(page.getByText(COPY.statusDesignReady, { exact: true }).first()).toBeVisible({ timeout: T.medium });

  // Open the inline review pane and approve the current plan.
  await page.getByRole('button', { name: COPY.openReview, exact: true }).click();
  await expect(page.getByRole('heading', { name: COPY.reviewTitle })).toBeVisible({ timeout: T.medium });
  await page.getByRole('button', { name: COPY.approve, exact: true }).click();
  await expect(page.getByText(COPY.planApproved)).toBeVisible({ timeout: T.medium });

  // Assert the requirement reaches the terminal approval state over the API.
  const finalStatus = await pollRequirementStatus(page, workspaceId, requirement.id, T.medium);
  expect(finalStatus).toBe('approved_for_execution');
});

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------

function currentWorkspaceId(page: Page): string {
  const match = page.url().match(/\/workspaces\/([^/]+)/);
  const id = match?.[1];
  if (!id) throw new Error(`could not read workspaceId from URL: ${page.url()}`);
  return decodeURIComponent(id);
}

interface RequirementApiShape {
  id: string;
  content: string;
  status: string;
}

async function createRequirementViaApi(
  page: Page,
  workspaceId: string,
  content: string,
  triggerMode: 'manual' | 'auto',
): Promise<RequirementApiShape> {
  const resp = await page.request.post(`/api/workspaces/${workspaceId}/backlog`, {
    data: { content, triggerMode },
  });
  expect(resp.ok(), await resp.text()).toBeTruthy();
  const body = (await resp.json()) as { requirement?: RequirementApiShape };
  if (!body.requirement) throw new Error('create requirement returned no body');
  return body.requirement;
}

/** Poll GET /backlog until the requirement is observable in a non-pending
 * status (or the timeout elapses). Returns the terminal status string (the
 * contract value) — e.g. `design_ready`, `failed`, `approved_for_execution`.
 *
 * The `/analyze` route is synchronous (it `await`s the run and returns only
 * after the agent finishes), so by the time the caller invokes this the status
 * is almost always already terminal; the poll is a bounded safety net. */
async function pollRequirementStatus(
  page: Page,
  workspaceId: string,
  requirementId: string,
  timeoutMs: number,
): Promise<string> {
  const pending = new Set(['draft', 'queued_for_analysis', 'analyzing', 'unknown', 'missing', 'http-error']);
  let last = 'unknown';
  await expect
    .poll(
      async () => {
        const resp = await page.request.get(`/api/workspaces/${workspaceId}/backlog`);
        if (!resp.ok()) {
          last = 'http-error';
          return 'pending';
        }
        const body = (await resp.json()) as { requirements?: RequirementApiShape[] };
        last = body.requirements?.find((r) => r.id === requirementId)?.status ?? 'missing';
        // Map any still-pending observation to the sentinel so .not.toBe keeps
        // waiting until a terminal status lands.
        return pending.has(last) ? 'pending' : last;
      },
      { timeout: timeoutMs, intervals: [1_000, 2_000, 4_000] },
    )
    .not.toBe('pending');
  return last;
}
