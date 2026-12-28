import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const SPIKE = join(ROOT, 'spikes', '80');

export function decision() {
  const file = join(SPIKE, 'decision.json');
  if (!existsSync(file)) assert.fail('BLOCKED: the spike left no decision record at spikes/80/decision.json');
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function criterion(id) {
  const entry = decision().criteria?.[id];
  if (!entry) assert.fail(`BLOCKED: spikes/80/decision.json records nothing for ${id}`);
  return entry;
}

export function surface(name) {
  const entry = decision().surfaces?.[name];
  if (!entry?.agentVersion) assert.fail(`BLOCKED: the record names no tested version for ${name}`);
  return entry;
}

export function lines(rel) {
  const file = join(SPIKE, rel ?? '');
  if (!rel || !existsSync(file)) assert.fail(`BLOCKED: no hook log at spikes/80/${rel}`);
  return readFileSync(file, 'utf8').split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line))
    .map((entry, index) => ({ ...entry, index })).sort((a, b) => a.at - b.at || a.index - b.index);
}

export function findings(entry, name, test = () => true) {
  const found = (entry.findings ?? []).filter((f) => f.surface === name && test(f));
  if (!found.length) assert.fail(`BLOCKED: the record has no finding on ${name}`);
  return found;
}

export const session = (f) => lines(f.log).filter((e) => e.session === f.session);
export const phase = (all, invocation, name) => all.find((e) => e.invocation === invocation && e.phase === name);
export const starts = (all) => all.filter((e) => e.phase === 'start' && e.role === 'main');
export const nextStop = (all, at) => starts(all).find((e) => e.event === 'Stop' && e.at > at);
export const said = (stop) => String(stop?.payload?.last_assistant_message ?? '').trim();

export function onApp(f, start) {
  const entry = { 'claude-desktop': 'claude-desktop', 'claude-terminal': 'cli' }[f.surface];
  if (entry) assert.equal(start?.entrypoint, entry, `${f.surface}: session ${f.session} is not shown to run there`);
  if (f.surface !== 'codex-desktop') return;
  const tested = surface('codex-desktop').agentVersion;
  const rollout = lines('logs/codex-desktop-rollout.jsonl').filter((e) => e.session === f.session);
  if (!rollout.some((e) => e.source?.originator === 'Codex Desktop' && e.source.cli_version === tested)) assert.fail(`INCONCLUSIVE: no rollout line shows session ${f.session} ran in Codex Desktop ${tested}`);
}

export function sentBack(f) {
  const all = session(f);
  const start = phase(all, f.invocation, 'start');
  const reply = phase(all, f.invocation, 'reply');
  assert.equal(start?.event, 'Stop', `${f.surface}: invocation ${f.invocation} is no Stop of session ${f.session}`);
  onApp(f, start);
  assert.equal(reply?.reply?.decision, 'block', `${f.surface}: Stop ${f.invocation} sent nothing back`);
  assert.ok(reply.nonce && reply.reply.reason.includes(reply.nonce), `${f.surface}: Stop ${f.invocation} gave no reason the agent could answer`);
  const next = nextStop(all, reply.at);
  assert.equal(next?.payload?.stop_hook_active, true, `${f.surface}: no continued stop after ${f.invocation}`);
  assert.equal(said(next), reply.nonce, `${f.surface}: the agent's next reply doesn't carry the reason's code word ${reply.nonce}`);
  return { all, start, reply };
}
