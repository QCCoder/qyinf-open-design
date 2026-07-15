// apps/daemon/src/loop/validation-policy.ts
import { execFile as execFileCb } from 'node:child_process';
import { promisify } from 'node:util';

const execFile = promisify(execFileCb);

const VALIDATION_TIMEOUT_MS = 120_000;
const MAX_OUT = 16 * 1024;

// ---- command sources -------------------------------------------------------

export function extractPlanValidationCandidates(acceptanceJson: string): string[] {
  try {
    const a = JSON.parse(acceptanceJson) as { testing?: { commands?: unknown }; commands?: unknown };
    const fromTesting = Array.isArray(a.testing?.commands) ? a.testing!.commands : undefined;
    const fromTop = Array.isArray(a.commands) ? a.commands : undefined;
    const list = fromTesting ?? fromTop ?? [];
    return list.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
  } catch {
    return [];
  }
}

export function parseAgentSuggestedCommands(rawAgentText: string): string[] {
  let text = rawAgentText.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1]) text = fence[1].trim();
  if (!text.startsWith('{')) {
    const m = text.match(/\{[\s\S]*\}/);
    if (m && m[0]) text = m[0];
  }
  try {
    const obj = JSON.parse(text) as { validationCommands?: unknown };
    if (Array.isArray(obj.validationCommands)) {
      return obj.validationCommands.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
    }
  } catch {
    /* not JSON */
  }
  return [];
}

// ---- allowlist -------------------------------------------------------------

// First-token families that are permitted. Everything else is rejected.
const ALLOWED_PREFIXES: ReadonlyArray<readonly string[]> = [
  ['pnpm', 'guard'],
  ['pnpm', 'typecheck'],
  ['pnpm', 'test'],
  ['pnpm', '--filter'],     // pnpm --filter <pkg> test|typecheck|build
  ['npm', 'test'],
  ['npm', 'run', 'test'],
  ['node'],                 // node <repo-owned-script> — script must be a path, enforced below
  ['git', 'status'],
  ['git', 'diff'],
  ['git', 'diff', '--stat'],
];

const FORBIDDEN_TOKEN = /[;|&$<>`\n\r]/;
const DANGEROUS_SUBSTRINGS = ['rm ', 'rm -', 'sudo', 'install', 'curl ', 'wget ', 'cat ', 'chmod', 'chown'];

export type PlannedCommand =
  | { rejected: false; argv: string[]; cwd: string }
  | { rejected: true; reason: string };

/**
 * Parse a free-form command string into an allowlisted argv pinned to the
 * worktree, or reject it with a reason. No shell: argv is executed via
 * execFile. Rejects pipes/redirects/separators/substitution/chaining and
 * dangerous tokens.
 */
export function planValidationCommand(command: string, worktreePath: string): PlannedCommand {
  const trimmed = command.trim();
  if (!trimmed) return { rejected: true, reason: 'empty command' };
  if (FORBIDDEN_TOKEN.test(trimmed)) {
    return { rejected: true, reason: 'command contains shell metacharacters or chaining' };
  }
  const argv = trimmed.split(/\s+/);
  if (argv.length === 0) return { rejected: true, reason: 'empty command' };

  const lower = trimmed.toLowerCase();
  if (DANGEROUS_SUBSTRINGS.some((d) => lower.includes(d))) {
    return { rejected: true, reason: 'command matches a dangerous or install pattern' };
  }
  if (!matchesAllowedPrefix(argv)) {
    return { rejected: true, reason: `command family not allowed: ${argv[0]}` };
  }
  // `node` must run a repo-owned script path, never -e / network / REPL.
  if (argv[0] === 'node') {
    const rest = argv.slice(1).join(' ');
    if (/(^|\s)-e(\s|$)/.test(rest) || !/\.(?:m?js|cjs|ts)/.test(rest)) {
      return { rejected: true, reason: 'node may only run a repo-owned script file' };
    }
  }
  return { rejected: false, argv, cwd: worktreePath };
}

function matchesAllowedPrefix(argv: string[]): boolean {
  return ALLOWED_PREFIXES.some((prefix) => {
    if (argv.length < prefix.length) return false;
    return prefix.every((tok, i) => argv[i] === tok);
  });
}

// ---- runner ----------------------------------------------------------------

export interface RunValidationResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

/** Execute an allowlisted argv in cwd via execFile (no shell), with timeout
 *  and output truncation. Never throws — callers record exitCode + excerpts. */
export async function runValidation(argv: string[], cwd: string): Promise<RunValidationResult> {
  try {
    const { stdout, stderr } = await execFile(argv[0]!, argv.slice(1), {
      cwd,
      timeout: VALIDATION_TIMEOUT_MS,
      maxBuffer: MAX_OUT,
      shell: false,
    });
    return { exitCode: 0, stdout: stdout.slice(0, MAX_OUT), stderr: stderr.slice(0, MAX_OUT), timedOut: false };
  } catch (err) {
    const e = err as { code?: number | string; stdout?: string; stderr?: string; signal?: string; message?: string; timedOut?: boolean };
    const timedOut = e.signal === 'SIGTERM' || e.timedOut === true;
    const exitCode = typeof e.code === 'number' ? e.code : 1;
    return {
      exitCode,
      stdout: (e.stdout ?? '').slice(0, MAX_OUT),
      stderr: (e.stderr ?? (e.message ?? '')).slice(0, MAX_OUT),
      timedOut,
    };
  }
}
