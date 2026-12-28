import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinned } from '../3429/run.ts';

type Line = { [key: string]: any };
const REPO = fileURLToPath(new URL('../../../', import.meta.url));

export const AC = {
  run: '#3427.6f835c93',
  copilot: '#3427.2a955e6e',
  claude: '#3427.6895fcf9',
  quiet: '#3427.2f1d9c3c',
} as const;

export { pinned };
export const SCENARIO = 'steer-mid-turn';
export const PASEO_OWN_PROVIDERS = ['claude', 'codex', 'copilot', 'opencode', 'pi', 'omp', 'acp'];

export interface Recorded { at: string; problems: string[]; hooks: string[]; outcomes: string[]; provider: string | undefined; ranOn: boolean }
const parsed = (text: string): Line | undefined => { try { const value = JSON.parse(text) as unknown; return value && typeof value === 'object' ? value as Line : undefined; } catch { return undefined; } };

export function recordedRun(): Recorded {
  const version = pinned();
  const at = `adapters/corpus/paseo/${version}/${SCENARIO}`;
  const problems: string[] = [];
  const text = (name: string): string | undefined => {
    if (existsSync(join(REPO, at, name))) return readFileSync(join(REPO, at, name), 'utf8');
    problems.push(`the corpus holds no ${at}/${name}`);
    return undefined;
  };
  const jsonLines = (name: string): Line[] | undefined => text(name)?.split('\n').filter((l) => l.trim()).map((l) => parsed(l) ?? {});

  const session = text('session.json');
  const meta = session === undefined ? undefined : parsed(session) ?? {};
  if (meta && !(meta.schema === 'corpus.session@1' && meta.agent === 'paseo' && meta.version === version && meta.scenario === SCENARIO)) {
    problems.push(`${at}/session.json must read schema corpus.session@1, agent paseo, version ${version}, scenario ${SCENARIO}: it reads ${JSON.stringify(meta).slice(0, 300)}`);
  }
  const payloads = (jsonLines('events.jsonl') ?? []).map((l) => (l.payload ?? {}) as Line);
  const hooks = payloads.map((p) => String(p.hook_event_name));
  const outcomes = payloads.filter((p) => p.hook_event_name === 'agent.turn.after').map((p) => String(p.outcome));
  const providers = [...new Set(payloads.map((p) => String(p.provider)))];
  if (existsSync(join(REPO, at, 'events.jsonl'))) {
    const sessions = new Set(payloads.map((p) => String(p.session_id)));
    if (sessions.size !== 1) problems.push(`${at}/events.jsonl must hold one session, the turn a steer was sent into, alone: it holds ${sessions.size}`);
    if (hooks[0] !== 'agent.turn.before' || hooks.at(-1) !== 'agent.turn.after' || hooks.filter((h) => h === 'agent.turn.before').length !== outcomes.length) {
      problems.push(`${at}/events.jsonl must hold the session from its first agent.turn.before to the agent.turn.after of each turn that began: it holds ${hooks.join(', ') || 'no payload'}`);
    }
    if (providers.length !== 1 || PASEO_OWN_PROVIDERS.includes(providers[0]!)) problems.push(`${at}/events.jsonl must be of one scripted ACP agent added to paseo as a custom provider, none of paseo's own (${PASEO_OWN_PROVIDERS.join(', ')}): its providers are ${providers.join(', ') || 'none'}`);
  }
  const transcript = jsonLines('transcript.jsonl');
  if (transcript && !transcript.some((entry) => typeof entry.Provider === 'string' && entry.Provider === providers[0])) problems.push(`${at}/transcript.jsonl, paseo's own record of the agent (paseo inspect), must name the provider its turns ran on`);
  return { at, problems, hooks, outcomes, provider: providers[0], ranOn: outcomes.length === 1 && outcomes[0] === 'completed' };
}

export function needRun(tag: string): void {
  const run = recordedRun();
  if (run.problems.length) {
    throw Error(`BLOCKED: ${tag} holds on this program, and reads BLOCKED, never PASS, until ${AC.run}'s run exists: ${run.problems.join('; ')}. Record it on the pinned paseo's real daemon and add it to the corpus (tests/acceptance/3427/README.md, The recorded run)`);
  }
  if (run.ranOn) {
    throw Error(`BLOCKED: ${tag} isn't to be built: the run recorded at ${run.at} shows paseo's steer joining the running turn of ${run.provider} (${run.hooks.join(', ')}; outcomes ${run.outcomes.join(', ')}), so such an agent steers and #3427 closes on that run`);
  }
}
