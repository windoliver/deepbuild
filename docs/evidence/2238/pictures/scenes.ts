import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import {
  DROP_STEPS, PLAIN_STEPS, RAY_DOWN, STEPS, TIMEOUT, ask, askBase, ballDrop, bake, check, hashesOf, oneBody, plainWorld, prebuild, query, raisedTile,
  rowsOf, scratch, slide, statesOf, steppedTops, twoBodies, withBase, type Asked, type Floor, type JsonObject, type Planted,
} from '../../tests/acceptance/2238/helpers.ts';

prebuild(['release']);
withBase();

const stores = { base: scratch(), shipped: scratch(), seam_contacts_name_first_part: scratch() };
const out: Record<string, unknown> = {};
const save = () => writeFileSync(new URL('./scenes.json', import.meta.url), JSON.stringify(out));
const r5 = (x: number) => Number(x.toFixed(5));
type Side = 'base' | 'shipped' | Planted;
const run = (side: Side, calls: JsonObject[]): Asked => {
  const a = side === 'base' ? askBase(calls) : side === 'shipped' ? ask(calls) : ask(calls, side);
  if (a.problem) throw Error(a.problem);
  return a;
};
const states = (reply: JsonObject, id: string, steps: number) => {
  const s = statesOf(reply, id, steps, id);
  if (typeof s === 'string') throw Error(s);
  return s.map((q) => [r5(q.pos[0]), r5(q.pos[1]), r5(q.linear[0])]);
};
const rows = (reply: JsonObject) => {
  const r = rowsOf(reply, 'rows');
  if (typeof r === 'string') throw Error(r);
  return r.filter((x) => x.kind !== 'sleep' && x.kind !== 'wake');
};

function slides() {
  const floors: [Floor, Side[]][] = [
    ['slab', ['shipped']],
    ['tiles', ['base', 'shipped', 'seam_separate_colliders', 'seam_compound_box_parts']],
    ['mesh', ['base', 'shipped', 'seam_edges_untreated']],
    ['heightfield', ['base', 'shipped', 'seam_edges_untreated']],
  ];
  out['slides'] = Object.fromEntries(floors.map(([floor, sides]) => [floor, Object.fromEntries(sides.map((side) => {
    const [reply] = run(side, [bake(slide(floor), STEPS, { read: ['box'] })]).replies;
    return [side, states(reply!, 'box', STEPS)];
  }))]));
}

function raised() {
  out['raised'] = Object.fromEntries((['base', 'shipped', 'seam_up_normal_everywhere'] as Side[]).map((side) => {
    const [reply] = run(side, [bake(raisedTile(), STEPS, { read: ['box'] })]).replies;
    return [side, { box: states(reply!, 'box', STEPS), hits: rows(reply!).filter((r) => r.kind === 'hit').map((r) => ({ step: r.step, a: r.a, b: r.b, aUse: r.aUse, bUse: r.bUse })) }];
  }));
}

function lint() {
  const worlds = { two: twoBodies(), one: oneBody(), stepped: steppedTops() };
  const issues = (side: Side) => Object.fromEntries(Object.entries(worlds).map(([name, w]) => {
    const [reply] = run(side, [check(w)]).replies;
    return [name, { ok: reply!['ok'], issues: reply!['issues'] }];
  }));
  out['lint'] = { base: issues('base'), shipped: issues('shipped'), seam_lint_one_body: issues('seam_lint_one_body') };
}

function names() {
  const one = (side: keyof typeof stores) => {
    const store = stores[side];
    const [drop, ray] = run(side, [bake(ballDrop(), DROP_STEPS, { store, read: ['ball'] }), query(ballDrop(), DROP_STEPS, store, RAY_DOWN)]).replies;
    return { ball: states(drop!, 'ball', DROP_STEPS), rows: rows(drop!).filter((r) => r.kind === 'contact_begin'), ray: ray!['result'] ?? ray };
  };
  out['names'] = { base: one('base'), shipped: one('shipped'), seam_contacts_name_first_part: one('seam_contacts_name_first_part') };
}

function hashes() {
  const of = (side: Side) => {
    const [reply] = run(side, [bake(plainWorld(), PLAIN_STEPS, { read: [] })]).replies;
    const h = hashesOf(reply!, side);
    if (typeof h === 'string') throw Error(h);
    return h;
  };
  const [here, there] = [of('shipped'), of('base')];
  out['hashes'] = { count: here.length, baseCount: there.length, firstDiffering: here.findIndex((h, k) => h !== there[k]), first: [here[0], there[0]], last: [here.at(-1), there.at(-1)] };
}

it('bakes the #2238 evidence scenes', () => {
  slides();
  raised();
  lint();
  names();
  hashes();
  save();
}, 4 * TIMEOUT);
