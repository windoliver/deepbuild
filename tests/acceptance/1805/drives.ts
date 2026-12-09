import { expect } from 'vitest';
import { show } from '../190/helpers.ts';
import { bakeOne, behave, linkOf, moduleOf, offsets, piece, series, type Use } from './helpers.ts';
import { ANSWER, treeProgram, treeWrites, type FlagEvent } from './programs.ts';
import { COOLDOWN_NODES, GUARD_NODES, GUARD_TREE, cooldownTree, guardTree } from './trees.ts';

export const SEEN_ON = 1.0, SEEN_OFF = 4.0, ARRIVE = 1.5;
export const at = (seconds: number, rate: number): number => Math.round(seconds * rate);

export function leafRun(tree: Buffer, rate: number, events: FlagEvent[], answers: number[], steps: number, use: Use, what: string): number[] {
  const writes = treeWrites(1);
  const program = treeProgram({ agents: 1, rate, treeLength: tree.length, events, hashedFlags: 0, answers }, moduleOf(use), offsets(writes));
  const b = bakeOne(piece({ ai: { program, writes, links: [linkOf(use)], assets: [tree], stepRate: rate } }, behave().assets), steps, what);
  expect(series(b, 'ai.ret')[0], `${what}: bt_init accepts the tree`).toEqual([0]);
  return series(b, 'ai.leaf').map((v) => v[0]!);
}

export function guardLeaves(rate: number, use: Use): number[] {
  const answers = Array<number>(32).fill(ANSWER.running);
  answers[GUARD_TREE.goA] = at(ARRIVE, rate);
  answers[GUARD_TREE.goB] = at(ARRIVE, rate);
  const events = [{ step: at(SEEN_ON, rate), flag: GUARD_TREE.seen, value: 1 }, { step: at(SEEN_OFF, rate), flag: GUARD_TREE.seen, value: 0 }];
  return leafRun(guardTree().bytes, rate, events, answers, at(6, rate), use, `the guard tree at ${rate} Hz`);
}

export function guardMisses(leaves: number[], rate: number): string[] {
  const out: string[] = [];
  leaves.forEach((leaf, k) => {
    const chasing = k >= at(SEEN_ON, rate) && k < at(SEEN_OFF, rate);
    const ok = chasing ? leaf === GUARD_NODES.chase : (GUARD_NODES.patrol as readonly number[]).includes(leaf);
    if (!ok) out.push(`node ${chasing ? GUARD_NODES.chase : 'patrol'} step ${k}: the tick ran node ${leaf}`);
  });
  return out;
}

export function cooldownRuns(rate: number, use: Use): number[] {
  const answers = Array<number>(32).fill(ANSWER.running);
  answers[0] = ANSWER.success;
  const leaves = leafRun(cooldownTree().bytes, rate, [], answers, at(5, rate) + 1, use, `the cooldown tree at ${rate} Hz`);
  const bad = leaves.filter((l) => l !== COOLDOWN_NODES.leaf && l !== -1);
  expect(bad, `the cooldown tree ticks only its leaf or nothing: ${show(bad)}`).toEqual([]);
  return leaves.flatMap((l, k) => (l === COOLDOWN_NODES.leaf ? [k] : []));
}
export const cooldownMisses = (runs: number[], want: number[]): string[] =>
  JSON.stringify(runs.slice(0, want.length)) === JSON.stringify(want) ? [] : [`node ${COOLDOWN_NODES.cooldown}: its leaf ran at steps ${JSON.stringify(runs.slice(0, 6))}, not ${JSON.stringify(want)}`];
