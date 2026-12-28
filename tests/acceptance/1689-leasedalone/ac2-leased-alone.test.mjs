import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, HEAVY, allEvents, callOf, claudeShaped, codexShaped, lateHeavyLine, piShaped, recorded, shown, spooled, startedLive, startHub, unleasedOf } from './helpers.mjs';

test(`${AC2} AC2: fake adapters with Codex's and Claude Code's facts and caps get no "ran unleased" reading for a late replayed heavy command, as Codex and Claude Code get none, where one with pi's facts and caps gets it`, async (t) => {
  const hub = await startHub(t);
  const sessions = {
    codex: codexShaped(hub, 'codex'),
    'claude-code': claudeShaped(hub, 'claude-code'),
    velmorrow: codexShaped(hub, 'velmorrow'),
    tarnquill: claudeShaped(hub, 'tarnquill'),
    brisvane: piShaped(hub, 'brisvane'),
  };
  for (const s of Object.values(sessions)) {
    const refused = await startedLive(hub, s);
    if (refused) throw Error(`BLOCKED: the hub refused ${s.agent}'s ${s.start}, registered through DEEP_HUB_TEST_FACTS where a fake: ${shown(hub, refused)}`);
  }
  const late = Object.fromEntries(Object.entries(sessions).map(([name, s]) => [name, lateHeavyLine(hub, s)]));
  spooled(hub, Object.values(late).map((l) => l.line));
  for (const [name, l] of Object.entries(late)) {
    if (!(await recorded(hub, callOf(l.call), 60_000))) throw Error(`BLOCKED: ${name}'s spooled late PreToolUse ${l.call} was not replayed into the record as a tool.before within 60 s`);
  }
  const record = await allEvents(hub);
  const readings = (s) => record.filter((e) => e.kind === 'session.reading' && JSON.stringify(e).includes(s.id)).map((e) => e.data);
  for (const [name, s] of Object.entries(sessions)) t.diagnostic(`${name}: ${shown(hub, readings(s))}`);
  const reads = (name) => record.some(unleasedOf(sessions[name]));
  assert.equal(reads('codex'), false, `Codex's late replayed \`${HEAVY}\`, which deep-hook leased itself, was read as ran unleased: ${shown(hub, readings(sessions.codex))}`);
  assert.equal(reads('claude-code'), false, `Claude Code's late replayed \`${HEAVY}\`, which deep-hook leased itself, was read as ran unleased: ${shown(hub, readings(sessions['claude-code']))}`);
  assert.equal(reads('brisvane'), true, `the fake adapter brisvane, with pi's facts and caps, had its late replayed \`${HEAVY}\` not read as ran unleased, unlike pi's: ${shown(hub, readings(sessions.brisvane))}`);
  assert.equal(reads('velmorrow'), false, `the fake adapter velmorrow, with Codex's facts and caps, had its late replayed \`${HEAVY}\` read as ran unleased, unlike Codex's: ${shown(hub, readings(sessions.velmorrow))}`);
  assert.equal(reads('tarnquill'), false, `the fake adapter tarnquill, with Claude Code's facts and caps, had its late replayed \`${HEAVY}\` read as ran unleased, unlike Claude Code's: ${shown(hub, readings(sessions.tarnquill))}`);
});
