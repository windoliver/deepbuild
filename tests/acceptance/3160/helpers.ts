import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { replaySession } from '../../../adapters/index.mjs';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openLedger } from '../../../packages/budget/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { openRunner } from '../../../packages/runner/src/index.ts';
import type { JobSpec, Runner } from '../../../packages/runner/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';

export type Line = Record<string, any>;

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CORPUS = 'adapters/corpus/claude-code';
const DAY = 86_400_000;

const isObject = (value: unknown): value is Line => typeof value === 'object' && value !== null && !Array.isArray(value);
const everyObjectIn = (value: unknown): Line[] => (Array.isArray(value) ? value.flatMap(everyObjectIn) : isObject(value) ? [value, ...Object.values(value).flatMap(everyObjectIn)] : []);
const parsedOrNothing = (text: string): unknown[] => { try { return [JSON.parse(text)]; } catch { return []; } };
const jsonLines = (path: string): Line[] => (existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter((l) => l.trim()).flatMap(parsedOrNothing).filter(isObject) : []);

const made: string[] = [];
const opened: { close(): Promise<void> }[] = [];
afterAll(async () => {
  for (const world of opened.splice(0)) await world.close().catch(() => undefined);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function tempDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'ac3160-')));
  made.push(dir);
  return dir;
}

export const claudeFacts = (): Line => JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as Line;
export const newestCoveredVersion = (): string => [...(claudeFacts().versions as string[])].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1)!;
const setsOfNewestCoveredVersion = (): string[] => {
  const dir = join(REPO, CORPUS, newestCoveredVersion());
  return existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : [];
};

export interface SessionRecording { ref: string; version: string; cases: Line[]; transcript: Line[]; stopAt: number }
const endsOnContextOverflow = (recorded: Line): boolean =>
  ['Stop', 'StopFailure'].includes(String(recorded.payload?.hook_event_name)) && !recorded.payload?.agent_id
  && Array.isArray(recorded.expect) && recorded.expect.some((e: Line) => e?.kind === 'agent.stop' && e.data?.cause === 'context_overflow');
export function contextLimitSessionRecording(): SessionRecording | undefined {
  const version = newestCoveredVersion();
  for (const set of setsOfNewestCoveredVersion()) {
    const cases = jsonLines(join(REPO, CORPUS, version, set, 'events.jsonl'));
    const stopAt = cases.findLastIndex(endsOnContextOverflow);
    if (stopAt >= 0) return { ref: `${CORPUS}/${version}/${set}`, version, cases, transcript: jsonLines(join(REPO, CORPUS, version, set, 'transcript.jsonl')), stopAt };
  }
  return undefined;
}

export interface JobRecording { ref: string; file: string; resultLine: Line }
const isResultLineOfATurnWithNoAnswer = (o: Line): boolean => o.type === 'result' && typeof o.terminal_reason === 'string' && o.terminal_reason !== 'completed';
export function contextLimitJobRecording(): JobRecording | undefined {
  const version = newestCoveredVersion();
  for (const set of setsOfNewestCoveredVersion()) {
    const dir = join(REPO, CORPUS, version, set);
    for (const file of readdirSync(dir).filter((n) => n.endsWith('.jsonl') || n.endsWith('.json')).sort()) {
      const held = file.endsWith('.jsonl') ? jsonLines(join(dir, file)) : parsedOrNothing(readFileSync(join(dir, file), 'utf8'));
      const resultLine = everyObjectIn(held).find(isResultLineOfATurnWithNoAnswer);
      if (resultLine) return { ref: `${CORPUS}/${version}/${set}`, file, resultLine };
    }
  }
  return undefined;
}

export function sessionRecordingOrBlocked(criterion: string): SessionRecording {
  const found = contextLimitSessionRecording();
  if (!found) throw Error(`BLOCKED: ${criterion}: ${CORPUS}/${newestCoveredVersion()}/ holds no recording of a session with hooks whose turn ended on its context limit: no set there stores a Stop or StopFailure payload of the session's own with an expected agent.stop whose cause is context_overflow. The recording is live, made once on the reference Mac; this is not a pass`);
  return found;
}
export function jobRecordingOrBlocked(criterion: string): JobRecording {
  const found = contextLimitJobRecording();
  if (!found) throw Error(`BLOCKED: ${criterion}: ${CORPUS}/${newestCoveredVersion()}/ holds no recording of a -p job whose turn ended on its context limit: no set there holds a result line (type result) whose terminal_reason is set and is not completed. The recording is live, made once on the reference Mac; this is not a pass`);
  return found;
}

export interface ReplayedStop { ref: string; line: number; hook: string; values: string[]; cause: unknown; outcome: unknown; verified: boolean }
export function replayedContextLimitStop(criterion: string): ReplayedStop {
  const s = sessionRecordingOrBlocked(criterion);
  const mapped = replaySession({ facts: claudeFacts(), version: s.version, payloads: s.cases.map((c) => c.payload as Line), transcript: s.transcript });
  const payload = s.cases[s.stopAt]!.payload as Line;
  const got = mapped.payloads[s.stopAt]!;
  const stop = got.events.find((e) => e.kind === 'agent.stop');
  const entryErrors = s.transcript.filter((e) => e.isApiErrorMessage === true && typeof e.error === 'string').map((e) => String(e.error));
  const values = [...new Set([...(typeof payload.error === 'string' ? [payload.error] : []), ...entryErrors])];
  return { ref: s.ref, line: s.stopAt + 1, hook: String(payload.hook_event_name), values, cause: stop?.data.cause ?? null, outcome: stop?.data.outcome ?? null, verified: got.verified };
}

export const REFERENCE_STOP_FAILURE_ERRORS = [
  'rate_limit', 'authentication_failed', 'oauth_org_not_allowed', 'account_on_hold', 'billing_error', 'invalid_request',
  'model_not_found', 'server_error', 'max_output_tokens', 'cloud_credential_error', 'unknown',
] as const;
export const hasRowFor = (node: unknown, value: string): boolean =>
  Array.isArray(node) ? node.some((item) => item === value || (isObject(item) && Object.values(item).includes(value)) || hasRowFor(item, value))
    : isObject(node) ? Object.hasOwn(node, value) || Object.values(node).some((child) => hasRowFor(child, value))
      : false;
const withoutRowFor = (node: unknown, value: string): unknown =>
  Array.isArray(node) ? node.filter((item) => item !== value && !(isObject(item) && Object.values(item).includes(value))).map((item) => withoutRowFor(item, value))
    : isObject(node) ? Object.fromEntries(Object.entries(node).filter(([key]) => key !== value).map(([key, child]) => [key, withoutRowFor(child, value)]))
      : node;
export function factsFolderWhoseStopEntryHasNoRowFor(value: string): string {
  const dir = tempDir();
  for (const name of readdirSync(join(REPO, 'adapters')).filter((n) => n.endsWith('.facts.json'))) copyFileSync(join(REPO, 'adapters', name), join(dir, name));
  const facts = claudeFacts();
  writeFileSync(join(dir, 'claude-code.facts.json'), `${JSON.stringify({ ...facts, stop: withoutRowFor(facts.stop, value) }, null, 2)}\n`);
  return dir;
}
export function corpusCheck(factsFolder: string): { code: number | null; fails: string[] } {
  const ran = spawnSync(process.execPath, ['scripts/corpus.mjs', 'check', '--facts', factsFolder], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 120_000 });
  return { code: ran.status, fails: ran.stdout.split('\n').filter((l) => l.startsWith('FAIL')) };
}
export const namesAsAWord = (value: string) => (line: string): boolean => new RegExp(`(?<![\\w-])${value}(?![\\w-])`).test(line);

const ACCOUNT = '0a0a0a0a-3160-4222-8333-444444444444';
const SESSION = '00000000-0000-4000-8000-000000003160';
export const ANSWERING_MODEL = 'gpt-5-codex';

export interface RunnerWorld { runner: Runner; close(): Promise<void> }
function installClaudeStandInThatPrintsTheStreamLinesOfItsPrompt(bin: string): void {
  mkdirSync(bin);
  writeFileSync(join(bin, 'claude'), `#!/bin/sh
for a in "$@"; do [ "$a" = --version ] && { echo "${newestCoveredVersion()} (Claude Code)"; exit 0; }; done
grep '^{"type":'
exit 0
`, { mode: 0o755 });
}
export async function openRunnerWorldOnTheFakeAgent(): Promise<RunnerWorld> {
  for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key.startsWith('ANTHROPIC_') || key === 'AI_AGENT') delete process.env[key];
  const dir = tempDir();
  const home = join(dir, 'h');
  const bin = join(dir, 'bin');
  mkdirSync(join(home, '.claude'), { recursive: true });
  process.env.HOME = home;
  writeFileSync(join(home, '.claude.json'), `${JSON.stringify({ oauthAccount: { accountUuid: ACCOUNT, emailAddress: 'ac3160@example.invalid' }, mcpServers: {}, projects: {} })}\n`);
  writeFileSync(join(home, '.claude', '.credentials.json'), `${JSON.stringify({ claudeAiOauth: { accessToken: 'made-up', refreshToken: 'made-up', expiresAt: 4102444800000, scopes: ['user:inference'], subscriptionType: 'max' } })}\n`, { mode: 0o600 });
  writeFileSync(join(home, '.claude', 'settings.json'), '{}\n');
  installClaudeStandInThatPrintsTheStreamLinesOfItsPrompt(bin);
  const now = Date.now;
  const record = await openRecord({ path: join(dir, 'ledger.db'), now });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const ledger = await openLedger({ record, asks, now, price: async () => 0.5 });
  const supervisor = await openSupervisor({ record, asks, now, settings: { asks: { unblock: { deadline_ms: 2 * DAY } } } });
  const runner = await openRunner({
    record, asks, supervisor, ledger, now, root: join(home, '.deepbuild'), loginPath: `${bin}:/usr/bin:/bin`,
    env: { HOME: home, PATH: '/usr/bin:/bin', LANG: 'en_US.UTF-8' },
    settings: { plan: { reserve_pct: 10 }, asks: { unblock: { deadline_ms: 2 * DAY } } },
  });
  const seconds = Math.floor(Date.now() / 1000);
  await runner.report({ agent: 'claude-code', account: ACCOUNT, rate_limits: { five_hour: { used_percentage: 5, resets_at: seconds + 3 * 3600 }, seven_day: { used_percentage: 20, resets_at: seconds + 5 * 86_400 } } });
  const world: RunnerWorld = { runner, close: async () => { await runner.close(); await supervisor.close(); await record.close(); } };
  opened.push(world);
  return world;
}

export interface ResultLine { is_error: boolean; terminal_reason?: string; result: string }
export function jobOnTheFakeAgentWhoseResultLineIs(kind: 'read' | 'review', line: ResultLine): JobSpec {
  const usage = { input_tokens: 4, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 12 };
  const stream = [
    { type: 'system', subtype: 'init', session_id: SESSION, model: ANSWERING_MODEL },
    { type: 'assistant', message: { id: 'msg_ac3160', type: 'message', role: 'assistant', model: ANSWERING_MODEL, content: [{ type: 'text', text: line.result }], usage }, session_id: SESSION },
    { type: 'result', subtype: 'success', ...line, total_cost_usd: 0.01, session_id: SESSION, modelUsage: { [ANSWERING_MODEL]: { inputTokens: 4, outputTokens: 12, costUSD: 0.01 } } },
  ];
  return { kind, agent: 'claude-code', prompt: `${stream.map((l) => JSON.stringify(l)).join('\n')}\n` };
}
