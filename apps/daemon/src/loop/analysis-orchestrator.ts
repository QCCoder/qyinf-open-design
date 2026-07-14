import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { composeSystemPrompt } from '../prompts/system.js';
import { detectAgents } from '../runtimes/detection.js';
import { getAgentDef } from '../runtimes/registry.js';
import { resolveAgentLaunch, applyAgentLaunchEnv } from '../runtimes/launch.js';
import { spawnEnvForAgent } from '../runtimes/env.js';
import { createJsonEventStreamHandler } from '../runtimes/json-event-stream.js';
import { readAppConfig } from '../app-config.js';
import {
  insertAnalysisRun,
  setAnalysisRunStatus,
  listRepos,
  listInstallations,
  getLibraryItem,
  getVersion,
} from './persistence.js';

type SqliteDb = Database.Database;

export interface DesignPlanJsonShape {
  scope: unknown;
  dependencies: unknown;
  risks: unknown;
  acceptance: unknown;
}

export type AgentRunner = (o: {
  agentId: string;
  systemPrompt: string;
  userPrompt: string;
  cwd?: string;
  model?: string;
}) => Promise<string>;

const DESIGN_PLAN_DIRECTIVE = `You are a senior software designer. Read the backlog requirement and the provided repository/knowledge/skill context.
Produce a Design Plan as a STRICT JSON object with EXACTLY these keys, no prose, no markdown fences:
{
  "scope": object,            // what to build / the problem + boundaries
  "dependencies": array,      // libs, services, modules relied on
  "risks": array,             // risks + unknowns
  "acceptance": object        // acceptance criteria / how to verify
}
Output JSON only.`;

const RUNNER_TIMEOUT_MS = 120_000;
/** Cap stored raw_text so a runaway agent can't bloat the analysis_runs row. */
const MAX_STORED_RAW_TEXT = 64 * 1024;
/** Cap stored error_message for the same reason. */
const MAX_STORED_ERROR = 1000;

/**
 * Parse an agent's free-form output into a Design Plan JSON object.
 *
 * Tolerant of the two common failure modes: the agent wrapping the JSON in a
 * ``` fence, and the agent prefixing/suffixing prose around a single {...}
 * block. Throws if the output has no parseable object or is missing any of the
 * four required keys.
 */
export function parseDesignPlanJson(raw: string): DesignPlanJsonShape {
  let text = raw.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1]) text = fence[1].trim();
  // fall back to the first {...} block if prose still wraps the JSON
  if (!text.startsWith('{')) {
    const m = text.match(/\{[\s\S]*\}/);
    if (m && m[0]) text = m[0];
  }
  const obj = JSON.parse(text) as Partial<DesignPlanJsonShape>;
  if (
    obj.scope === undefined ||
    obj.dependencies === undefined ||
    obj.risks === undefined ||
    obj.acceptance === undefined
  ) {
    throw new Error('design plan JSON missing required keys (scope/dependencies/risks/acceptance)');
  }
  return { scope: obj.scope, dependencies: obj.dependencies, risks: obj.risks, acceptance: obj.acceptance };
}

/** Resolve which agent to run, honoring the persisted default then any detected CLI. */
export async function resolveAgentId(dataDir: string): Promise<string> {
  try {
    const cfg = await readAppConfig(dataDir);
    if (typeof cfg.agentId === 'string' && cfg.agentId) return cfg.agentId;
  } catch {
    /* no config yet — fall through to detection */
  }
  const agents = await detectAgents({}).catch(() => []);
  const first = agents.find((a) => a.available)?.id;
  if (!first) throw new Error('No available agent is configured. Choose an agent in Settings first.');
  return first;
}

/** Read bounded repo context: knowledge repo content (files ≤ budget) + code repos as a tree listing. */
async function assembleContext(db: SqliteDb, workspaceId: string): Promise<string> {
  const repos = listRepos(db, workspaceId);
  const KB_BUDGET = 24 * 1024;
  let knowledge = '';
  let codeTree = '';
  for (const repo of repos) {
    if (!fs.existsSync(repo.localRoot)) continue;
    if (repo.kind === 'knowledge') {
      knowledge += walkAndRead(repo.localRoot, KB_BUDGET);
    } else {
      codeTree += `\n# repo ${repo.sourceRef} (${repo.localRoot})\n` + walkTreeListing(repo.localRoot, 2, 200);
    }
  }
  const installs = listInstallations(db, workspaceId).filter((i) => i.enabled === 1);
  let skills = '';
  for (const inst of installs) {
    const item = getLibraryItem(db, inst.libraryItemId);
    if (!item) continue;
    const ver = getVersion(db, inst.installedVersionId);
    if (!ver) continue;
    skills += `\n## skill: ${item.name} (v${ver.version})\n${ver.definitionSnapshot}\n`;
  }
  return `# Knowledge\n${knowledge || '(none)'}\n\n# Code repos\n${codeTree || '(none)'}\n\n# Enabled skills\n${skills || '(none)'}`;
}

function walkTreeListing(root: string, maxDepth: number, maxEntries: number): string {
  const lines: string[] = [];
  let count = 0;
  const walk = (dir: string, depth: number) => {
    if (depth > maxDepth || count >= maxEntries) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const de of entries) {
      if (count >= maxEntries) break;
      if (
        de.isSymbolicLink() ||
        de.name === '.git' ||
        de.name === 'node_modules' ||
        de.name.startsWith('.')
      )
        continue;
      const full = path.join(dir, de.name);
      const rel = path.relative(root, full);
      lines.push(`${de.isDirectory() ? 'dir ' : 'file'} ${rel}`);
      count += 1;
      if (de.isDirectory()) walk(full, depth + 1);
    }
  };
  walk(root, 0);
  return lines.join('\n');
}

function walkAndRead(root: string, budget: number): string {
  const parts: string[] = [];
  let used = 0;
  const walk = (dir: string) => {
    if (used >= budget) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const de of entries) {
      if (used >= budget) return;
      if (de.isSymbolicLink() || de.name.startsWith('.')) continue;
      const full = path.join(dir, de.name);
      if (de.isDirectory()) {
        walk(full);
        continue;
      }
      if (!de.name.endsWith('.md') && !de.name.endsWith('.txt')) continue;
      try {
        const content = fs.readFileSync(full, 'utf8').slice(0, budget - used);
        used += content.length;
        parts.push(`\n## ${path.relative(root, full)}\n${content}`);
      } catch {
        /* skip unreadable file */
      }
    }
  };
  walk(root);
  return parts.join('\n');
}

type TextDeltaEvent = { type: 'text_delta'; delta: string };

/**
 * Default agent runner: spawns the configured agent CLI, drains its JSON event
 * stream, and returns the concatenated `text_delta` text. Mirrors the spawn
 * shape used by `callLocalCli` in `memory-llm.ts` (which is `@ts-nocheck`), so
 * this is the canonical typed transcription. Not exercised by the unit tests —
 * they inject a fake `agentRunner` — but kept here so production wiring can
 * reach a real agent without a second implementation site.
 */
export const defaultAgentRunner: AgentRunner = async ({ agentId, systemPrompt, userPrompt, cwd, model }) => {
  const def = getAgentDef(agentId);
  if (!def?.bin) throw new Error(`agent ${agentId} unavailable`);
  const launch = resolveAgentLaunch(def, {});
  const launchPath = launch.launchPath;
  if (!launchPath) throw new Error(`${def.name} not on PATH`);

  const buildOptions = model ? { model } : {};
  const runtimeContext = cwd ? { cwd } : {};
  const args = def.buildArgs('', [], [], buildOptions, runtimeContext);
  const env = applyAgentLaunchEnv(
    spawnEnvForAgent(def.id, { ...process.env, ...(def.env ?? {}) }, {}, undefined, {
      resolvedBin: launch.selectedPath,
    }),
    launch,
  );
  const prompt = `${systemPrompt}\n\n${userPrompt}`;

  return await new Promise<string>((resolve, reject) => {
    const child = spawn(launchPath, args, {
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      ...(cwd ? { cwd } : {}),
      shell: false,
    });
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      setTimeout(() => child.kill('SIGKILL'), 2000);
    }, RUNNER_TIMEOUT_MS);
    child.once('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    const events: Record<string, unknown>[] = [];
    const handler = createJsonEventStreamHandler(def.eventParser ?? def.id, (e: Record<string, unknown>) => {
      events.push(e);
    });
    let stderr = '';
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: Buffer | string) => {
      handler.feed(typeof chunk === 'string' ? chunk : chunk.toString('utf8'));
    });
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk: Buffer | string) => {
      stderr += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      handler.flush();
      if (code !== 0) {
        reject(new Error(`${def.name} exit ${code}: ${stderr.slice(0, MAX_STORED_ERROR)}`));
        return;
      }
      const errEvent = events.find((e) => e.type === 'error');
      if (errEvent) {
        const m =
          typeof errEvent.message === 'string' && errEvent.message.trim()
            ? errEvent.message.trim()
            : 'agent error';
        reject(new Error(m));
        return;
      }
      const text = events
        .filter(
          (e): e is TextDeltaEvent =>
            e.type === 'text_delta' && typeof e.delta === 'string',
        )
        .map((e) => e.delta)
        .join('')
        .trim();
      resolve(text);
    });
    child.stdin?.on('error', (e: Error) => {
      if ((e as NodeJS.ErrnoException).code !== 'EPIPE') reject(e);
    });
    child.stdin?.end(prompt);
  });
};

/**
 * Run a Design Plan analysis for a backlog requirement: assemble the workspace
 * context (knowledge + code repos + enabled skills), invoke the agent, parse
 * its output into a Design Plan, and record the outcome as an `analysis_runs`
 * row (running → succeeded|failed). The agent invocation is behind the injected
 * `agentRunner` (default `defaultAgentRunner`); tests pass a fake so no real
 * agent is spawned.
 */
export async function runAnalysis(opts: {
  db: SqliteDb;
  dataDir: string;
  workspaceId: string;
  requirement: { id: string; workspaceId: string; content: string };
  agentRunner?: AgentRunner;
  agentId?: string;
  model?: string;
}): Promise<{ analysisRunId: string; planJson: DesignPlanJsonShape; rawText: string }> {
  const agentId = opts.agentId ?? (await resolveAgentId(opts.dataDir));
  const context = await assembleContext(opts.db, opts.workspaceId);
  const systemPrompt = composeSystemPrompt({ agentId, skillBody: DESIGN_PLAN_DIRECTIVE });
  const userPrompt = `# Requirement\n${opts.requirement.content}\n\n# Context\n${context}`;
  const runner = opts.agentRunner ?? defaultAgentRunner;
  const analysisRunId = randomUUID();

  insertAnalysisRun(opts.db, {
    id: analysisRunId,
    workspaceId: opts.workspaceId,
    requirementId: opts.requirement.id,
    agentId,
    status: 'running',
    rawText: null,
  });

  const runnerInput: { agentId: string; systemPrompt: string; userPrompt: string; model?: string } = {
    agentId,
    systemPrompt,
    userPrompt,
  };
  if (opts.model) runnerInput.model = opts.model;

  let rawText: string;
  try {
    rawText = await runner(runnerInput);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setAnalysisRunStatus(opts.db, analysisRunId, 'failed', { errorMessage: msg.slice(0, MAX_STORED_ERROR) });
    throw err;
  }

  const planJson = parseDesignPlanJson(rawText);
  setAnalysisRunStatus(opts.db, analysisRunId, 'succeeded', { rawText: rawText.slice(0, MAX_STORED_RAW_TEXT) });
  return { analysisRunId, planJson, rawText };
}
