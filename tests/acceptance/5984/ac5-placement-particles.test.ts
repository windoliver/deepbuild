import { describe, expect, it } from 'vitest';
import {
  AC, FLICKS, LOGIC, TIMEOUT, at, camera, docId, evalCall, failsSomeNaming, logicItem, logicRemap, markBox, none, num, presentedFailures,
  putEvidence, rulesProgram, runShow, scenario, sceneDoc, showCall, useBin, useFolders, v3Of, valuesOf, type JsonObject, type Planted, type Program,
} from './helpers.ts';

const SLOWED = 'slowed';
const PLAIN = 'plain';
const SPARKS = 'sparks';
const SLOWED_PLAY = 'slowed_ruler';
const PLAIN_PLAY = 'plain_ruler';
const PLACE_REMAP = 'slowmo_ruler';
const SPARKS_REMAP = 'slowmo_sparks';
const LIVE = `items/${SPARKS}/live`;
const TOL = 1e-6;
const xOf = (id: string): string => `items/${id}/at/pos`;

const show = useBin('deep-show');
const folders = useFolders();

function rulerDoc(p: Program): JsonObject {
  return sceneDoc({
    title: 'A ruler and a spark slowed to 1/4 beside a ruler that is not', span: 20, programs: [p], effects: true,
    items: {
      cam: camera([0, 1, 8], [0, 0.5, 0]),
      [SLOWED]: markBox([0.2, 0.2, 0.2], [0, 1, 0]),
      [PLAIN]: markBox([0.2, 0.2, 0.2], [0, 0, 0]),
      [SPARKS]: {
        kind: 'particles@1', at: { pos: [0, 0.5, 0] },
        params: { count: 1, life: 1, emit: { rate: 1, span: 0.5 }, motion: { ballistic: { v0: [1, 1], gravity: [0, 0, 0], drag: 0 } }, draw: 'dot', size: 4, opacity: 1, color: [{ at: 0, role: 'accent' }, { at: 1, role: 'accent' }] },
      },
      [LOGIC]: logicItem(p),
    },
    clips: { ruler: { channels: { x: { target: 'slot:it/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '20s', value: 20, interp: 'linear' } } } } } },
    placements: {
      [SLOWED_PLAY]: { clip: 'ruler', slots: { it: SLOWED }, start: '0s', span: '20s' },
      [PLAIN_PLAY]: { clip: 'ruler', slots: { it: PLAIN }, start: '0s', span: '20s' },
    },
    remaps: { [PLACE_REMAP]: logicRemap(SLOWED_PLAY), [SPARKS_REMAP]: logicRemap(SPARKS) },
  });
}

interface Read { t: number; slowed: number; plain: number; live: number }
const TIMES = [at(1), at(4) - 1, at(4), at(3)];
function rulerRun(planted?: Planted): Read[] {
  const p = rulesProgram({ name: 'quarter', rates: [[0, 0.25]] });
  const ev = folders();
  putEvidence(ev, [p]);
  const doc = docId(51);
  const r = runShow(show(), scenario(ev, [doc], [showCall(doc, rulerDoc(p)), ...TIMES.map((t) => evalCall(doc, t, [xOf(SLOWED), xOf(PLAIN), LIVE]))], planted), 'the rulers and the spark');
  none(presentedFailures(r[0]!, 'the rulers and the spark'), 'the document is presented');
  return TIMES.map((t, i) => {
    const v = valuesOf(r[1 + i]!, `t = ${t} flicks`);
    return { t, slowed: v3Of(v, xOf(SLOWED), `t = ${t}`)[0], plain: v3Of(v, xOf(PLAIN), `t = ${t}`)[0], live: num(v[LIVE], `t = ${t}: ${LIVE}`) };
  });
}

function rulerFailures(reads: Read[]): string[] {
  const out: string[] = [];
  const want = new Map<number, { slowed: number; plain: number; live: number }>([
    [at(1), { slowed: 0.25, plain: 1, live: 1 }],
    [at(4) - 1, { slowed: (at(4) - 1) / 4 / FLICKS, plain: (at(4) - 1) / FLICKS, live: 1 }],
    [at(4), { slowed: 1, plain: 4, live: 0 }],
    [at(3), { slowed: 0.75, plain: 3, live: 1 }],
  ]);
  for (const r of reads) {
    const w = want.get(r.t)!;
    const when = `t = ${(r.t / FLICKS).toFixed(9)} s`;
    if (!(Math.abs(r.slowed - w.slowed) <= TOL)) out.push(`${SLOWED} (placement ${SLOWED_PLAY}) at ${when}: local ${r.slowed} s, not ${w.slowed} s`);
    if (!(Math.abs(r.plain - w.plain) <= TOL)) out.push(`${PLAIN} (placement ${PLAIN_PLAY}, under no remap) at ${when}: local ${r.plain} s, not the document's ${w.plain} s`);
    if (r.live !== w.live) out.push(`${SPARKS} at ${when}: ${r.live} particles live, not ${w.live}: the one born at 0 with a life of 1 s ${w.live ? 'is live before local 1.0 s' : 'dies at local 1.0 s, at 4.0 s'}`);
  }
  return out;
}

describe(`${AC[5]} a placement and a particles item under a remap at 1/4 show local 1.0 s at 4.0 s and 0.75 s on a seek to 3.0 s, while a placement under no remap keeps the document's time`, () => {
  it(`${AC[5]} at t = 4.0 s the slowed ruler reads 1.0 s and the spark born at 0 with a life of 1 s has just died, a seek to 3.0 s reads 0.75 s, and the unremapped ruler reads the document's time throughout`, () => {
    expect(TIMES.map((t) => t / FLICKS).slice(2), 'the reads at 4.0 s and then a seek back to 3.0 s').toEqual([4, 3]);
    none(rulerFailures(rulerRun()), 'the rulers and the spark');
  }, TIMEOUT);

  it(`${AC[5]} a planted remap that slows every placement (remap_slows_every_placement) slows the unremapped one and fails, naming the item`, () => {
    failsSomeNaming(rulerFailures(rulerRun('remap_slows_every_placement')), new RegExp(`^${PLAIN} \\(placement ${PLAIN_PLAY}, under no remap\\)`), 'the remap that slows every placement');
  }, TIMEOUT);
});
