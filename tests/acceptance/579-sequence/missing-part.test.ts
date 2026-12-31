import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CLEAN, CRITERIA, MISSING, READS_NEIGHBOUR, TIMEOUT, checkCall, cleanRebuild, deleteMissingPart, exportCall, passedBeforeRebuild,
  playedFailures, readCall, rebuiltPartFailures, removalFailures, restart, tableFailures, useEvidence, useShows, writeSequence, type Runner,
} from './helpers.ts';

const ID = CRITERIA.missingPart;
const shows = useShows([CLEAN, READS_NEIGHBOUR]);
const evidence = useEvidence();

function restartWithoutPart(bin: string, runner: Runner) {
  const ev = evidence();
  const clean = cleanRebuild(shows.bin(CLEAN), ev);
  const store = join(ev, 'store');
  const committed = writeSequence(bin, ev, store);
  const setup = [...tableFailures(committed), ...deleteMissingPart(store, committed)];
  const { key } = committed;
  const replies = restart(bin, ev, [checkCall(store, key, runner), exportCall(store, key, runner, join(ev, 'out')), readCall(store, key, runner)]);
  return { clean, store, committed, setup, replies };
}

describe(`${ID} a 240-frame sequence missing frame 73's density part is removed after a restart and nothing that needs it passes before its rebuild`, () => {
  it(`${ID} with the runner on the entry is removed naming the entry, density and frame 73, no check or export passes before the rebuild, and the rebuild plays as a clean one`, () => {
    const { clean, store, committed, setup, replies } = restartWithoutPart(shows.bin(CLEAN), 'on');
    const read = replies[2]!;
    expect([
      ...setup,
      ...removalFailures(replies, committed.entry),
      ...passedBeforeRebuild(replies, committed.entry),
      ...replies.filter((r) => r.verdict !== 'PASS').map((r) => `${r.call} reads ${r.verdict} with the runner on`),
      ...playedFailures('the read after the restart', read.frames, clean.frames),
      ...rebuiltPartFailures(store, committed, clean.committed),
    ]).toEqual([]);
  }, TIMEOUT);

  it(`${ID} with the runner off the check, the export and the read are BLOCKED with one unblock ask, and no frame is filled`, () => {
    const { committed, setup, replies } = restartWithoutPart(shows.bin(CLEAN), 'off');
    const asks = new Set(replies.map((r) => r.ask?.id));
    expect([
      ...setup,
      ...removalFailures(replies, committed.entry),
      ...replies.filter((r) => r.verdict !== 'BLOCKED').map((r) => `${r.call} reads ${r.verdict} with the runner off, not BLOCKED`),
      ...replies.filter((r) => r.ask?.kind !== 'unblock' || r.ask.entry !== committed.entry).map((r) => `${r.call} carries no unblock ask naming ${committed.entry}: ${JSON.stringify(r.ask)}`),
      ...(asks.size === 1 ? [] : [`the BLOCKED calls raised ${asks.size} asks, not one: ${JSON.stringify([...asks])}`]),
      ...replies.filter((r) => r.frames.length > 0).map((r) => `${r.call} played ${r.frames.length} frames with the entry removed and the runner off`),
      ...replies.filter((r) => r.rebuilt.length > 0).map((r) => `${r.call} rebuilt ${JSON.stringify(r.rebuilt)} with the runner off`),
    ]).toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted reader that plays frame 72's density at frame 73 differs from the clean rebuild and fails, naming the frame`, () => {
    const { clean, replies } = restartWithoutPart(shows.bin(READS_NEIGHBOUR), 'on');
    const failures = playedFailures('the read after the restart', replies[2]!.frames, clean.frames);
    expect(failures.some((f) => f.includes(`frame ${MISSING.frame} ${MISSING.part} played`)), `a failure naming frame ${MISSING.frame}; the failures are ${JSON.stringify(failures).slice(0, 3000)}`).toBe(true);
  }, TIMEOUT);
});
