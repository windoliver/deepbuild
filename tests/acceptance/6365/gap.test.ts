import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { attemptEnded, blocked, holders, installClaude, launchOf, letGo, midTurn, MIN, must, mustHold, named, openWorld, samplesUntil, SECOND, startRun, stepAt, type World } from './helpers.ts';

const ISSUE = 100;
const GAP_MS = 35 * SECOND;

const triesOf = (w: World): number[] => {
  const log = join(w.agents, 'version-tries');
  return existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => Number(line) * SECOND) : [];
};
function refuseStarts(w: World): () => void {
  const covered = readFileSync(join(w.bin, 'claude'), 'utf8');
  installClaude(w, `#!/bin/sh\ndate +%s >> '${join(w.agents, 'version-tries')}'\necho '99.0.0 (Claude Code)'\n`);
  return () => installClaude(w, covered);
}

test(named(2), async () => {
  const w = await openWorld({ [ISSUE]: ['held', 'held'] });
  const ask = await startRun(w, ISSUE);
  const first = await midTurn(w, ask, ISSUE, 1);
  const samples = [await mustHold(w, `${first.words} is in the middle of its turn`)];

  const allowStarts = refuseStarts(w);
  letGo(w, ISSUE, 1);
  const ending = await samplesUntil(w, async () => (await w.events()).some((e) => e.kind === 'work.attempt' && e.data.ask === ask && e.data.step === 'ended'), 10 * MIN, samples);
  if (!ending.saw) blocked(`${first.words} never ended in the record`);
  const ended = (await attemptEnded(w, ask, ISSUE, 1)).ts;
  const tried = await samplesUntil(w, () => triesOf(w).some((at) => at >= ended + GAP_MS), 10 * MIN, samples);
  if (!tried.saw) blocked(`no start of attempt 2 on #${ISSUE} was tried ${GAP_MS / SECOND} s or more after attempt 1 ended`);
  if (w.on(ISSUE).length > 1) blocked(`attempt 2 on #${ISSUE} started while Claude Code read as a version its facts don't cover`);
  allowStarts();
  const next = await samplesUntil(w, () => stepAt(launchOf(w, ISSUE, 2), 'mid-turn'), 20 * MIN, samples);
  if (next.saw === undefined) blocked(`attempt 2 on #${ISSUE} never started once Claude Code was a covered version again`);

  const bare = samples.filter((s) => s.held.length === 0).map((s) => `${Math.round((s.at - ended) / SECOND)} s after the end`);
  must(bare.length === 0, `from the end of ${first.words} to the start of attempt 2, ${Math.round((next.saw! - ended) / SECOND)} s later, the hub held nothing at ${bare.length} of ${samples.length} pmset reads: ${bare.join(', ')}`);
  const children = holders(samples);
  must(children.length === 1, `one child holds it all the way, so no break fell between two reads: PIDs ${children.join(', ')}`);
}, 90 * MIN);
