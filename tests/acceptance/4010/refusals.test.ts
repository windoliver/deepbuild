import { it } from 'vitest';
import {
  AC, LIT_FACE, TIMEOUT, call, check, faceFillingTheFrame, failsSaying, group, none, notAdmitted, notRefused, operator, paintedMetal, sceneDoc, step, useDir, useGpu,
  type JsonObject, type Planted, type Size,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const SIZE: Size = [1000, 1000];
const DEEPEST = 4;
const WITHIN_THE_FIGURE_CLASS = 0.9;
const MORE_THAN_THE_GROUPS_COST = 100;

const SOCKETS = { p: 'vec3<f32>' };
const VALUE = { value: 'f32' };
function wornBy(id: string, outermost: string, groups: Record<string, JsonObject>, nsPerPx: number): JsonObject {
  const finish = operator({
    place: step('position@1', { space: 'world' }), pattern: call(outermost, { p: 'place' }), faint: step('mul@1', { a: 'pattern.value', b: 0.002 }), shade: step('clamp@1', { x: 'faint', lo: 0, hi: 1 }),
    color: step('compose@1', { x: 'shade', y: 'shade', z: 'shade' }),
  }, { base_color: 'color' }, nsPerPx);
  return sceneDoc(id, SIZE, 'figure', { ...LIT_FACE, ...groups, layered_wear: finish, painted_metal: paintedMetal('layered_wear'), face: faceFillingTheFrame('painted_metal') });
}
const sumOf = (terms: string[]): Record<string, JsonObject> => Object.fromEntries(terms.map((term, k) => {
  const total = (n: number): string => (n === terms.length - 1 ? 'value' : `total_${n}`);
  return [total(k), step('add@1', { a: term, b: k === 0 ? 0 : total(k - 1) })];
}));
const callId = (level: number, n: number): string => `calls_${level}${'abc'[n]!}`;
function nested(depth: number, callsEach: number, cellsInTheDeepest: number): Record<string, JsonObject> {
  return Object.fromEntries(Array.from({ length: depth }, (_, k) => {
    const level = k + 1;
    const parts: [string, JsonObject][] = level === depth
      ? Array.from({ length: cellsInTheDeepest }, (_, n) => [`cell_${n}`, step('voronoi_3d@1', { p: 'p', seed: n + 1, feature: 'f1' })])
      : Array.from({ length: callsEach }, (_, n) => [callId(level + 1, n), call(`level_${level + 1}`, { p: 'p' })]);
    return [`level_${level}`, group(SOCKETS, VALUE, { ...Object.fromEntries(parts), ...sumOf(parts.map(([id]) => (level === depth ? id : `${id}.value`))) })];
  }));
}
const chain = (depth: number): JsonObject => wornBy(`nested-${depth}-deep`, 'level_1', nested(depth, 1, 1), WITHIN_THE_FIGURE_CLASS);
const passesOn = (stepId: string, to: string): JsonObject => group(SOCKETS, VALUE, { [stepId]: call(to, { p: 'p' }), value: step('add@1', { a: `${stepId}.value`, b: 0.5 }) });
const CYCLE = wornBy('cycle', 'g1', { g1: passesOn('g1_calls_g2', 'g2'), g2: passesOn('g2_calls_g1', 'g1') }, WITHIN_THE_FIGURE_CLASS);
const heavy = (nsPerPx: number): JsonObject => wornBy(`heavy-groups-declaring-${nsPerPx}`, 'level_1', nested(DEEPEST, 3, 16), nsPerPx);

function pastTheRules(): string[] {
  return [
    ...notRefused('G1 -> G2 -> G1', check(bin(), dir(), CYCLE), 'op.group_cycle', ['g1_calls_g2', 'g2_calls_g1']),
    ...notRefused('a group at depth 5', check(bin(), dir(), chain(DEEPEST + 1)), 'op.group_depth', [callId(DEEPEST + 1, 0)]),
    ...notAdmitted('a group at depth 4', check(bin(), dir(), chain(DEEPEST))),
  ];
}
function pastTheBudget(planted?: Planted): string[] {
  return [
    ...notRefused('4 heavy groups that declare a cost within the class', check(bin(), dir(), heavy(WITHIN_THE_FIGURE_CLASS), planted), 'cost_understated', ['layered_wear']),
    ...notRefused('4 heavy groups that declare more than the class has', check(bin(), dir(), heavy(MORE_THAN_THE_GROUPS_COST), planted), 'over_budget', ['layered_wear']),
  ];
}

it(`${AC[2]} G1 -> G2 -> G1 is refused at check with op.group_cycle and a group at depth 5 with op.group_depth, each naming the call's step, while depth 4 is admitted`, () => {
  none(pastTheRules(), 'the check of a cycle and of depth 5');
}, TIMEOUT);

it(`${AC[2]} 4 nested heavy groups past the figure class's 1 ms are refused at check whatever they declare: cost_understated within the class and over_budget past it, naming the operator`, () => {
  none(pastTheBudget(), 'the check of 4 heavy groups');
}, TIMEOUT);

it(`${AC[4]} planted group_steps_uncounted counts only the operator's own steps, admits 4 heavy groups that declare a cost within the class and fails criterion 2's budget check`, () => {
  failsSaying(pastTheBudget('group_steps_uncounted'), ['the check leaves 4 heavy groups that declare a cost within the class live'], 'a check that ignores nested steps');
}, TIMEOUT);
