import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCommandCheck } from '../../../packages/checks-command/src/index.ts';
import { LINUX_READERS, SPIN_RUNNER, check, noReadingEntry, onPath, openWorld, readingProblems, readingText, spinningProject, titlePrefix, type World } from './helpers.ts';

const ID = titlePrefix(2);
let world: World;
beforeAll(async () => { world = await openWorld(); });
afterAll(async () => { await world?.close(); });

describe(`${ID} a Rust test spinning in an empty loop is read at its deadline`, () => {
  it(`${ID} on macOS the reading's stack names the test's function spins, and the run ends overran`, async () => {
    if (process.platform !== 'darwin') throw Error(`BLOCKED: this half reads sample on macOS; this machine is ${process.platform}`);
    const r = await runCommandCheck(check(world.host, spinningProject(), SPIN_RUNNER));
    expect(r.outcome, r.output.stderr.slice(0, 1200)).toBe('overran');
    expect(readingProblems(r), 'the run keeps a reading by its hash').toEqual([]);
    expect(readingText(r), 'the stack names the test\'s function').toMatch(/spins/);
  }, 900_000);

  it(`${ID} on a Linux host with none of ${LINUX_READERS.join(', ')} the reading is no_reading naming each, and the run still ends overran`, async () => {
    if (process.platform !== 'linux') throw Error(`BLOCKED: this half needs a Linux host with none of ${LINUX_READERS.join(', ')}; this machine is ${process.platform}`);
    const present = LINUX_READERS.filter((reader) => onPath(reader) !== null);
    if (present.length) throw Error(`BLOCKED: this Linux host has ${present.join(', ')} on PATH`);
    const r = await runCommandCheck(check(world.host, spinningProject(), SPIN_RUNNER));
    expect(r.outcome).toBe('overran');
    const entry = noReadingEntry(r);
    expect(entry, `a no_reading among ${JSON.stringify(r.evidence)}`).toBeDefined();
    for (const reader of LINUX_READERS) expect(entry).toContain(reader);
  }, 900_000);
});
