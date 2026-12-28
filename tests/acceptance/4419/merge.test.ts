import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, beforeEach, expect, it } from 'vitest';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Doc = { [key: string]: Json };
type Writers = { a: string; b: string };
type Case = { name: string; base: Doc; a: Doc; b: Doc; writers?: Writers };

const REJECTED = '#4419.f88da7fc';
const SYMMETRIC = '#4419.6910f2db';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const BIN = join(TARGET, 'debug', 'deep-canvas');
const YOU = 'you:you';
const ALPHA = 'agent:thread-alpha';
const BRAVO = 'agent:thread-bravo';

let built = '';
beforeAll(() => {
  const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-canvas'], { cwd: REPO, encoding: 'utf8', env: { ...process.env, CARGO_TARGET_DIR: TARGET }, maxBuffer: 64 * 1024 * 1024 });
  built = run.status === 0 ? '' : `cargo build --bin deep-canvas failed: ${run.error?.message ?? run.stderr.slice(-3000)}`;
}, 900_000);
beforeEach(() => {
  expect(built, 'deep-canvas builds').toBe('');
});

function canvasLines(subcommand: string, inputs: Json[]): string[] {
  const run = spawnSync(BIN, [subcommand], { cwd: REPO, input: `${inputs.map((i) => JSON.stringify(i)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 120_000, killSignal: 'SIGKILL' });
  expect(run.status, `deep-canvas ${subcommand} exits 0: ${run.stderr}`).toBe(0);
  const out = run.stdout.split('\n').filter((line) => line !== '');
  expect(out.length, `deep-canvas ${subcommand}: one line out per line in`).toBe(inputs.length);
  return out;
}

const mergeInput = (base: Doc, a: Doc, b: Doc, writers?: Writers): Json => (writers ? { base, a, b, writers } : { base, a, b });
const merged = (c: Case): Doc => JSON.parse(canvasLines('merge', [mergeInput(c.base, c.a, c.b, c.writers)])[0]!) as Doc;
const errorCodes = (doc: Doc): string[] => {
  const result = JSON.parse(canvasLines('check', [{ doc }])[0]!) as Doc;
  return (result['issues'] as Doc[]).filter((i) => i['severity'] === 'error').map((i) => String(i['code']));
};
const issuesOf = (out: Doc, code: string): Doc[] => ((out['issues'] ?? []) as Doc[]).filter((i) => i['code'] === code);
const idsOf = (issues: Doc[]): string[] => issues.flatMap((i) => (i['ids'] ?? []) as string[]);
const shown = (value: Json): string => JSON.stringify(value).slice(0, 1500);

const rect = (id: string, layer: string, pos: [number, number], extra: Doc = {}): Doc => ({
  id, kind: 'rect@1', layer, name: id, order: 'a0',
  params: { box: [0, 0, 120, 48], paint: { fill: { role: 'muted' } } },
  at: { pos: [pos[0], pos[1], 0] },
  ...extra,
});
const fillLight = (id: string, x: number): Doc => ({
  id, kind: 'light.point@1', layer: 'you-main', name: id, order: 'a0',
  params: { power: 10, color: [1, 1, 1], shadow: false, fill: true, range: 1 },
  at: { pos: [x, 0, 0] },
});
const board = (items: Doc[], extra: Doc = {}): Doc => ({
  format: 1, profile: 'board', title: 'Merge board', size: [640, 360],
  layers: {
    'you-main': { writer: YOU, title: 'You', order: 'a0' },
    'alpha-main': { writer: ALPHA, title: 'Alpha', order: 'a1' },
    'bravo-main': { writer: BRAVO, title: 'Bravo', order: 'a2' },
  },
  items: Object.fromEntries(items.map((item) => [String(item['id']), item])),
  ...extra,
});
const withItems = (doc: Doc, change: (items: { [id: string]: Doc }) => void): Doc => {
  const out = JSON.parse(JSON.stringify(doc)) as Doc;
  change(out['items'] as { [id: string]: Doc });
  return out;
};

const X = rect('you.x', 'you-main', [40, 40]);
const Y = rect('you.y', 'you-main', [40, 200]);
const ALPHA_S = rect('alpha.s', 'alpha-main', [300, 200]);
const BRAVO_T = rect('bravo.t', 'bravo-main', [300, 40]);
const BASE = board([X, Y, ALPHA_S, BRAVO_T]);

const CYCLE: Case = {
  name: 'parent cycle',
  base: BASE,
  a: withItems(BASE, (items) => { items['you.x']!['parent'] = 'you.y'; }),
  b: withItems(BASE, (items) => { items['you.y']!['parent'] = 'you.x'; }),
};
const DANGLING: Case = {
  name: 'delete and reference',
  base: BASE,
  a: withItems(BASE, (items) => { delete items['you.y']; }),
  b: withItems(BASE, (items) => { items['you.child'] = rect('you.child', 'you-main', [80, 220], { parent: 'you.y' }); }),
};
const FIGURE = board([X], { budget: { class: 'figure' } });
const OVER_BUDGET: Case = {
  name: 'budget overflow',
  base: FIGURE,
  a: withItems(FIGURE, (items) => { for (let k = 0; k < 20; k++) items[`a.fill${k}`] = fillLight(`a.fill${k}`, k); }),
  b: withItems(FIGURE, (items) => { for (let k = 0; k < 20; k++) items[`b.fill${k}`] = fillLight(`b.fill${k}`, -k); }),
};
const CROSS_LAYER: Case = {
  name: 'cross-layer overwrite',
  base: BASE,
  a: withItems(BASE, (items) => { items['bravo.t']!['at'] = { pos: [500, 40, 0] }; }),
  b: withItems(BASE, (items) => { items['bravo.u'] = rect('bravo.u', 'bravo-main', [500, 200]); }),
  writers: { a: ALPHA, b: BRAVO },
};
const OWN_LAYERS: Case = {
  name: 'each agent in its own layer',
  base: BASE,
  a: withItems(BASE, (items) => { items['alpha.s']!['at'] = { pos: [300, 300, 0] }; }),
  b: withItems(BASE, (items) => { items['bravo.t']!['at'] = { pos: [500, 40, 0] }; }),
  writers: { a: ALPHA, b: BRAVO },
};
const YOU_TAKE: Case = {
  name: 'you take an agent\'s item',
  base: BASE,
  a: withItems(BASE, (items) => { items['bravo.t'] = rect('bravo.t', 'you-main', [500, 40]); }),
  b: withItems(BASE, (items) => { items['alpha.s']!['at'] = { pos: [300, 300, 0] }; }),
  writers: { a: YOU, b: ALPHA },
};
const CORE_BASE = { ...BASE, requires: { core: '1.0.0' } };
const REQUIRES_CONFLICT: Case = {
  name: 'requires conflict',
  base: CORE_BASE,
  a: { ...CORE_BASE, requires: { core: '1.0.1' } },
  b: { ...CORE_BASE, requires: { core: '1.0.2' } },
};
const REQUIRES_FIELDS: Case = {
  name: 'requires fields one side each',
  base: CORE_BASE,
  a: { ...CORE_BASE, requires: { core: '1.0.1' } },
  b: { ...CORE_BASE, requires: { core: '1.0.0', preview: ['plot@1'] } },
};
const FIELDS: Case = {
  name: 'disjoint params and at fields',
  base: board([rect('you.x', 'you-main', [40, 40], { at: { pos: [40, 40, 0], scale: [1, 1, 1] } })]),
  a: board([rect('you.x', 'you-main', [40, 40], { params: { box: [0, 0, 200, 48], paint: { fill: { role: 'muted' } } }, at: { pos: [90, 40, 0], scale: [1, 1, 1] } })]),
  b: board([rect('you.x', 'you-main', [40, 40], { params: { box: [0, 0, 120, 48], paint: { fill: { role: 'accent' } } }, at: { pos: [40, 40, 0], scale: [2, 2, 1] } })]),
};

it(`${REJECTED} merges the document check refuses are invalid, never merged: disjoint parent edits x->y and y->x give cycle, a delete beside a new reference to it gives ref_unresolved, two fill-light additions past the figure class give over_budget; each side alone merges`, () => {
  for (const [c, code, names] of [[CYCLE, 'cycle', ['you.x', 'you.y']], [DANGLING, 'ref_unresolved', ['you.child']], [OVER_BUDGET, 'over_budget', []]] as const) {
    for (const [side, doc] of [['a', c.a], ['b', c.b]] as const) {
      expect(errorCodes(doc), `${c.name}: side ${side} alone has no ${code} error`).not.toContain(code);
      expect(merged({ ...c, a: doc, b: c.base })['outcome'], `${c.name}: side ${side} alone merges`).toBe('merged');
    }
    const out = merged(c);
    expect(out['outcome'], `${c.name}: the merge is invalid: ${shown(out)}`).toBe('invalid');
    expect(issuesOf(out, code).length, `${c.name}: the merge's issues carry ${code}: ${shown(out)}`).toBeGreaterThan(0);
    if (names.length) expect(idsOf(issuesOf(out, code)).some((id) => (names as readonly string[]).includes(id)), `${c.name}: the ${code} issue names ${names.join(' or ')}: ${shown(out)}`).toBe(true);
  }
});

it(`${REJECTED} an agent's side writing an item of another writer's layer is invalid with not_your_layer, while agents in their own layers and your side taking an agent's item merge; both sides changing requires.core differently is a conflict on requires core, and one side's field beside the other's is kept`, () => {
  const cross = merged(CROSS_LAYER);
  expect(cross['outcome'], `cross-layer overwrite is invalid: ${shown(cross)}`).toBe('invalid');
  expect(issuesOf(cross, 'not_your_layer').length, `cross-layer overwrite carries not_your_layer: ${shown(cross)}`).toBeGreaterThan(0);
  expect(merged(OWN_LAYERS)['outcome'], 'agents each in their own layer merge').toBe('merged');
  const take = merged(YOU_TAKE);
  expect(take['outcome'], `your side taking bravo.t into your layer merges: ${shown(take)}`).toBe('merged');
  expect(((take['doc'] as Doc)['items'] as { [id: string]: Doc })['bravo.t']!['layer'], 'bravo.t is in your layer').toBe('you-main');

  const clash = merged(REQUIRES_CONFLICT);
  expect(clash['outcome'], `conflicting requires.core is a conflict: ${shown(clash)}`).toBe('conflict');
  expect(clash['conflicts'], 'the conflict names requires core').toContainEqual({ map: 'requires', id: 'core' });
  const kept = merged(REQUIRES_FIELDS);
  expect(kept['outcome'], `requires.core on one side and requires.preview on the other merge: ${shown(kept)}`).toBe('merged');
  const requires = (kept['doc'] as Doc)['requires'] as Doc;
  expect(requires?.['core'], 'side a\'s core is kept').toBe('1.0.1');
  expect(requires?.['preview'], 'side b\'s preview is kept').toEqual(['plot@1']);
});

it(`${SYMMETRIC} merge(base, a, b) and merge(base, b, a), writers swapped with their sides, give the same outcome and output bytes on each new case, and disjoint params and at fields of one item merge with every field kept`, () => {
  const cases = [CYCLE, DANGLING, OVER_BUDGET, CROSS_LAYER, YOU_TAKE, REQUIRES_CONFLICT, REQUIRES_FIELDS, FIELDS];
  const swapped = (w?: Writers): Writers | undefined => (w ? { a: w.b, b: w.a } : undefined);
  const out = canvasLines('merge', cases.flatMap((c) => [mergeInput(c.base, c.a, c.b, c.writers), mergeInput(c.base, c.b, c.a, swapped(c.writers))]));
  for (const [k, c] of cases.entries()) expect(out[2 * k + 1], `${c.name}: merge(base, b, a) answers merge(base, a, b)'s bytes`).toBe(out[2 * k]);
  const fields = JSON.parse(out[2 * cases.indexOf(FIELDS)]!) as Doc;
  expect(fields['outcome'], `disjoint params and at fields merge: ${shown(fields)}`).toBe('merged');
  const x = ((fields['doc'] as Doc)['items'] as { [id: string]: Doc })['you.x']!;
  expect(x['params'], 'a\'s box and b\'s paint are both kept').toEqual({ box: [0, 0, 200, 48], paint: { fill: { role: 'accent' } } });
  expect(x['at'], 'a\'s pos and b\'s scale are both kept').toEqual({ pos: [90, 40, 0], scale: [2, 2, 1] });
});
