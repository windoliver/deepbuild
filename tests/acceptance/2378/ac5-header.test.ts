import { describe, expect, it } from 'vitest';
import { codesAt } from './compose.ts';
import { COLORS, GROUPS_COMPOSITE, OPACITY_VALID, PROBES, STACK, STACK_GROUPS_APART, STACK_NO_OPACITY, TAG, mergeExpected, type Sprite } from './fixtures.ts';
import { TIMEOUT, frameImage, imported, namedIn, none, probeProblems } from './helpers.ts';

const at = (s: Sprite, n: number): number[] => codesAt(mergeExpected(s, 0), s.width, PROBES[n - 1]!.x, PROBES[n - 1]!.y);
const changes = (a: number[], b: number[]): boolean => a.some((v, i) => Math.abs(v - b[i]!) > 1);
const changedProbes = (a: Sprite, b: Sprite): number[] => PROBES.filter((p) => changes(at(a, p.n), at(b, p.n))).map((p) => p.n);
const merged = (s: Sprite, plant?: 'group_opacity_always' | 'layer_opacity_always') => frameImage(imported(s, 'merge', plant), TAG, 0);

describe('AC5 #2378.ae8ae663 the header says whether layers hold an opacity and whether groups composite', () => {
  it('AC5 #2378.ae8ae663 the first criterion\'s layers in a file whose header says groups don\'t composite merge as if the group weren\'t there: its 80% applies to nothing, and probe 3 is the probe that changes', () => {
    expect([STACK.flags, STACK_GROUPS_APART.flags], 'the fixture: the first file\'s header says both, this one only that layers hold an opacity').toEqual([OPACITY_VALID | GROUPS_COMPOSITE, OPACITY_VALID]);
    expect(changedProbes(STACK, STACK_GROUPS_APART), 'the fixture states probe 3 as the probe that changes').toEqual([3]);
    none(probeProblems(STACK_GROUPS_APART, merged(STACK_GROUPS_APART), mergeExpected(STACK_GROUPS_APART, 0), PROBES), 'each probe equals the fixture\'s value with the group\'s 80% applied to nothing');
  }, TIMEOUT);

  it('AC5 #2378.ae8ae663 in a file whose header says layers hold no opacity, the 50% layer half draws fully opaque', () => {
    expect(STACK_NO_OPACITY.flags & OPACITY_VALID, 'the fixture: the header says layers hold no opacity').toBe(0);
    expect(at(STACK_NO_OPACITY, 2).map(Math.round), 'the fixture: probe 2 shows half\'s own color').toEqual(COLORS.half);
    none(probeProblems(STACK_NO_OPACITY, merged(STACK_NO_OPACITY), mergeExpected(STACK_NO_OPACITY, 0), PROBES), 'each probe equals the fixture\'s value with half fully opaque');
  }, TIMEOUT);

  it('AC5 #2378.ae8ae663 planted group_opacity_always applies the group\'s 80% where the header says groups don\'t composite, and the probe check fails at probe 3', () => {
    const frame = merged(STACK_GROUPS_APART, 'group_opacity_always');
    none(probeProblems(STACK, frame, mergeExpected(STACK, 0), PROBES.slice(2, 3)), 'the planted importer draws probe 3 as if the group composited');
    namedIn(probeProblems(STACK_GROUPS_APART, frame, mergeExpected(STACK_GROUPS_APART, 0), PROBES), [/^probe 3\b/, /\bshade\b/], 'the probe check on planted group_opacity_always');
    none(probeProblems(STACK_GROUPS_APART, merged(STACK_GROUPS_APART), mergeExpected(STACK_GROUPS_APART, 0), PROBES), 'the right importer passes the check the planted one fails');
  }, TIMEOUT);

  it('AC5 #2378.ae8ae663 planted layer_opacity_always reads half\'s 50% where the header says layers hold no opacity, and the probe check fails at probe 2 naming half', () => {
    const frame = merged(STACK_NO_OPACITY, 'layer_opacity_always');
    const read = { ...STACK_NO_OPACITY, flags: OPACITY_VALID };
    none(probeProblems(read, frame, mergeExpected(read, 0), PROBES.slice(1, 2)), 'the planted importer draws half at 50% at probe 2');
    namedIn(probeProblems(STACK_NO_OPACITY, frame, mergeExpected(STACK_NO_OPACITY, 0), PROBES), [/^probe 2\b/, /\bhalf\b/], 'the probe check on planted layer_opacity_always');
    none(probeProblems(STACK_NO_OPACITY, merged(STACK_NO_OPACITY), mergeExpected(STACK_NO_OPACITY, 0), PROBES), 'the right importer passes the check the planted one fails');
  }, TIMEOUT);
});
