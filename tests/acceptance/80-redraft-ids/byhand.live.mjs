import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { SPIKE, criterion, findings, lines, onApp, phase, sentBack, session, starts, surface } from './spike.mjs';

const VERDICT = '#80.8c6cf36a';
const WINDOW = '#80.1af2fb72';
const ROUTES = '#80.15c33f50';
const BUDGET = '#80.119fc62b';
const CODEX_HOLD = '#80.014d1b64';
const REFERENCE_MACS = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];
const TYPES = { 'video/mp4': 'mp4', 'video/quicktime': 'mov' };

function reading(rel) {
  const all = lines(rel);
  const exits = all.filter((e) => e.phase === 'exit' && e.role === 'main').map((e) => e.elapsedMs).sort((x, y) => x - y);
  const passing = (id) => all.filter((e) => e.session === id && e.event === 'Stop' && e.phase === 'reply' && !e.reply?.decision).map((e) => phase(all, e.invocation, 'exit')?.elapsedMs).sort((x, y) => x - y);
  const extras = all.filter((e) => e.phase === 'reply' && e.reply?.decision === 'block' && e.checkMs > 0)
    .map((h) => phase(all, h.invocation, 'exit').elapsedMs - h.checkMs - passing(h.session)[Math.floor(passing(h.session).length / 2)]);
  return { exits: exits.length, p95: exits[Math.ceil(0.95 * exits.length) - 1], extras };
}

function kept(f) {
  const folder = process.env.DEEP_SPIKE80_RECORDINGS;
  if (!folder) assert.fail('BLOCKED: set DEEP_SPIKE80_RECORDINGS to the folder that holds the spike\'s recordings');
  const r = f.recording;
  if (!r?.sha256) assert.fail(`BLOCKED: the ${f.surface} finding names no recording`);
  const file = join(folder, `${r.sha256}.${TYPES[r.type] ?? 'mp4'}`);
  if (!existsSync(file)) assert.fail(`BLOCKED: recording ${r.sha256} is not in DEEP_SPIKE80_RECORDINGS`);
  const bytes = readFileSync(file);
  assert.equal(bytes.length, r.bytes, `recording ${r.sha256} is not the size the record gives`);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), r.sha256, `recording ${r.sha256} does not match its hash`);
}

test(`${VERDICT} the verdict line appears in both apps' chats: the Claude desktop transcript, and the Codex Desktop recording the record names`, () => {
  const entry = criterion(VERDICT);
  surface('claude-desktop');
  const [desk] = findings(entry, 'claude-desktop');
  onApp(desk, phase(session(desk), desk.invocation, 'start'));
  const line = phase(session(desk), desk.invocation, 'reply')?.reply?.systemMessage;
  assert.match(String(line), /^DeepBuild spike verdict: [^\n]+$/, `claude-desktop: Stop ${desk.invocation} gave no one-line verdict`);
  const shown = lines(desk.transcript).filter((e) => e.session === desk.session && e.event === 'hook_system_message');
  assert.ok(shown.some((e) => e.payload?.attachment?.content === line), `claude-desktop: the chat transcript doesn't hold "${line}"`);
  surface('codex-desktop');
  const [codex] = findings(entry, 'codex-desktop');
  const { reply } = sentBack(codex);
  assert.match(reply.reply.reason, /^DeepBuild spike verdict: [^\n]+$/, `codex-desktop: Stop ${codex.invocation} sent back no one-line verdict`);
  kept(codex);
});

test(`${BUDGET} hook overhead p95 in both desktop apps and each held stop's cost beyond its check, read from local preflight logs on a reference Mac on mains power, against merge-base logs`, () => {
  const b = criterion(BUDGET).budgets ?? {};
  const missing = [];
  for (const name of ['claude-desktop', 'codex-desktop']) {
    const recorded = b.hookOverheadMs?.[name]?.p95;
    const run = b.preflight?.[name];
    if (typeof run !== 'string' || !existsSync(join(SPIKE, run))) { missing.push(`${name}: no local preflight log for its readings (the spike's own log gives p95 ${reading(`logs/${name}.jsonl`).p95} ms, the record says ${recorded})`); continue; }
    const r = reading(run);
    const m = lines(run).find((e) => e.machine)?.machine;
    if (!REFERENCE_MACS.includes(m?.model) || m.power !== 'mains' || m.lowPowerMode !== false || m.thermal !== 'nominal') missing.push(`${name}: ${run} shows no reference Mac on mains power, Low Power Mode off, thermal nominal`);
    if (r.p95 !== recorded) missing.push(`${name}: ${run} gives p95 ${r.p95} ms, the record says ${recorded}`);
    if (!r.extras.length || r.extras.some((ms) => ms >= 20)) missing.push(`${name}: ${run} shows no held stop, or one that adds 20 ms or more beyond its check`);
    const base = b.base?.[name];
    if (typeof base?.log !== 'string' || !existsSync(join(SPIKE, base.log)) || !reading(base.log).exits) missing.push(`${name}: no merge-base log to compare with`);
    else if (reading(base.log).p95 !== base.p95) missing.push(`${name}: the merge-base log gives p95 ${reading(base.log).p95} ms, the decision records ${base.p95}`);
  }
  if (missing.length) assert.fail(`INCONCLUSIVE: ${missing.join('; ')}`);
});

test(`${CODEX_HOLD} a Codex stop held under a 45-minute Stop timeout continues with its reason past 45 minutes in the CLI and Codex Desktop, or a logged cut sits above the slow lane's hold`, () => {
  const entry = criterion(CODEX_HOLD);
  const timeoutMs = 45 * 60 * 1000;
  const holdMs = entry.decision?.slowLaneHoldMs;
  assert.ok(Number.isFinite(holdMs) && holdMs <= timeoutMs - 5000, `the slow lane's hold ${holdMs} ms does not end 5 s before the 45-minute timeout`);
  const missing = [];
  for (const name of ['codex-cli', 'codex-desktop']) {
    const [f] = findings(entry, name);
    const all = session(f);
    const start = phase(all, f.invocation, 'start');
    const app = (() => { try { onApp(f, start); return ''; } catch (error) { return error.message.replace(/^INCONCLUSIVE: /, ''); } })();
    if (app) { missing.push(app); continue; }
    const reply = phase(all, f.invocation, 'reply');
    if (start && reply && reply.at - start.at > timeoutMs) { sentBack(f); continue; }
    const log = lines(f.log);
    const cut = log.find((e) => /timed out/i.test(JSON.stringify(e)));
    const from = cut && starts(log).filter((e) => e.event === 'Stop' && e.session === cut.session && e.at < cut.at).at(-1);
    const cutMs = from ? cut.at - from.at : undefined;
    const recorded = entry.decision?.cutMs;
    if (cutMs && Number.isFinite(recorded) && Math.abs(recorded - cutMs) <= 1000 && holdMs < cutMs) continue;
    missing.push(`${name}: Stop ${f.invocation} was held ${reply && start ? reply.at - start.at : 'no'} ms, not past 45 minutes, and ${cutMs ? `the decision records ${recorded} ms for the logged cut at ${cutMs} ms` : 'no log line shows where Codex cut a hold'}`);
  }
  if (missing.length) assert.fail(`INCONCLUSIVE: ${missing.join('; ')}`);
});

test(`${ROUTES} a line during a 60 s tool call and anything fired before a deletion agree with the logs for the terminal and each app, and each route outside the Claude desktop app is on its recording`, () => {
  const entry = criterion(ROUTES);
  for (const name of ['claude-terminal', 'claude-desktop', 'codex-desktop']) findings(entry, name, (f) => f.kind === 'line');
  for (const name of ['claude-desktop', 'codex-desktop']) findings(entry, name, (f) => f.kind === 'delete' && f.action === 'delete');
  for (const f of entry.findings) {
    surface(f.surface);
    const all = session(f);
    onApp(f, starts(all)[0]);
    if (f.kind === 'delete') {
      const ends = starts(all).filter((e) => e.event === 'SessionEnd');
      if (f.route) assert.ok(ends.some((e) => e.at <= f.deletedAt), `${f.surface}: no ${f.route} before session ${f.session} was removed at ${f.deletedAt}`);
      else assert.equal(ends.length, 0, `${f.surface}: SessionEnd fired for ${f.session}, yet the record names no route`);
      continue;
    }
    const hooks = starts(all);
    const calls = hooks.flatMap((pre) => {
      const post = pre.event === 'PreToolUse' && hooks.find((e) => e.event === 'PostToolUse' && e.at > pre.at);
      return post && post.at - pre.at >= 60000 ? [{ pre, post }] : [];
    });
    if (f.route) {
      const call = calls.find((c) => c.pre.invocation === f.call && c.post.invocation === f.callEnd);
      assert.ok(call, `${f.surface}: ${f.call} to ${f.callEnd} is no tool call of 60 s or more`);
      const line = phase(all, f.invocation, 'reply');
      assert.ok(line?.reply?.systemMessage && line.at > call.pre.at && line.at < call.post.at, `${f.surface}: hook ${f.invocation} put no line out while the call ran`);
      continue;
    }
    assert.ok(calls.length, `${f.surface}: session ${f.session} ran no tool call of 60 s or more`);
    const during = calls.flatMap((c) => all.filter((e) => e.phase === 'reply' && e.at > c.pre.at && e.at < c.post.at && e.invocation !== c.pre.invocation));
    const transcript = entry.findings.find((x) => x.surface === f.surface && x.transcript)?.transcript;
    if (transcript) {
      const shown = new Set(lines(transcript).filter((e) => e.session === f.session && e.event === 'hook_system_message').map((e) => e.payload?.attachment?.content));
      assert.ok(during.every((e) => !shown.has(e.reply?.systemMessage)), `${f.surface}: a line from during the call is in the chat, yet the record names no route`);
    } else assert.equal(during.length, 0, `${f.surface}: a hook replied while the call ran, yet the record names no route`);
  }
  for (const issue of ['#120', '#88']) assert.ok(String(entry.decision?.issues).includes(issue), `the decision says nothing for ${issue}`);
  for (const f of entry.findings.filter((x) => x.route && x.surface !== 'claude-desktop')) kept(f);
});

test(`${WINDOW} with the status line shown installed for a desktop session, whether the Claude desktop app runs the status line and Codex Desktop writes rate_limits agrees with the logs, and an app that does neither has its first window reading named`, () => {
  const entry = criterion(WINDOW);
  assert.ok(lines('logs/claude-terminal.jsonl').some((e) => e.event === 'statusLine'), 'the status line command never ran in the terminal either, so its absence in the app shows nothing');
  const [desk] = findings(entry, 'claude-desktop');
  const all = session(desk);
  onApp(desk, starts(all)[0]);
  const installed = all.find((e) => e.settings?.statusLine?.command);
  if (!installed || !starts(all).some((e) => e.event === 'SessionStart' && e.at > installed.at)) assert.fail(`INCONCLUSIVE: no logged settings snapshot shows the status line installed before desktop session ${desk.session} started`);
  const ran = all.some((e) => e.event === 'statusLine');
  assert.equal(desk.observed, ran, `claude-desktop: the record says the status line ran: ${desk.observed}; the log says ${ran}`);
  const tested = surface('codex-desktop').agentVersion;
  const [codex] = findings(entry, 'codex-desktop');
  onApp(codex);
  const counts = lines(codex.log).filter((e) => e.session === codex.session && e.event === 'token_count');
  assert.ok(counts.length && counts.every((e) => e.source?.originator === 'Codex Desktop' && e.source.cli_version === tested), `codex-desktop: no token events from Codex Desktop ${tested}`);
  const wrote = counts.some((e) => e.payload?.rate_limits !== null && typeof e.payload?.rate_limits === 'object');
  assert.equal(codex.observed, wrote, `codex-desktop: the record says rate_limits were written: ${codex.observed}; the rollout says ${wrote}`);
  for (const f of [desk, codex]) {
    if (f.observed) continue;
    const reading = entry.decision?.firstWindowReading?.[f.surface];
    assert.ok(typeof reading === 'string' && reading.trim(), `${f.surface} gives no window reading, and the decision names no first reading for its account`);
  }
});
