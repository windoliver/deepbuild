import { describe, expect, it } from 'vitest';
import { putEvidence } from '../../1938/helpers.ts';
import { LOOP_VARIANTS, SLIDE_TRAVEL, SPAN_S, TRAVEL, walkerGlb, type WalkClip } from './fixtures.ts';
import {
  AC, STORED_LAYER, TIMEOUT, deepFind, footPath, frameFlicks, isObject, none, rowOf, runShow, scenarioOf, sceneOf, slidesOf, useBins, useDir, verdict,
  type JsonObject, type Row, type Slide,
} from './helpers.ts';
import { angleDeg, channelsOf, nodeIndex, readGlb } from './rig.ts';

const bins = useBins();
const dir = useDir();
const FRAMES = Math.round(SPAN_S * 30);
const DOC = '01JB0526D00000000000000001';
const CLAIM = 'claim:01JB0526C00000000000000001';
const REQ_NUMBERS: Record<string, number> = { 'loop:walker': 1, 'loop:near': 2, 'loop:turned': 3, 'loop:shifted': 4, 'contacts:walker': 5, 'contacts:slider': 6 };
const req = (name: string): string => `req:01JB0526Q${String(REQ_NUMBERS[name]).padStart(17, '0')}`;
const LOOPS: [string, WalkClip][] = [['walker', 'walk'], ['near', 'walk_near'], ['turned', 'walk_turned'], ['shifted', 'walk_shifted']];
const CONTACTS = ['walker', 'slider'];

interface LoopReading { bone: string; deg: number; m: number }
function loopReading(glb: Buffer, clip: WalkClip): LoopReading {
  const g = readGlb(glb);
  const names = (g.json.nodes as { name: string }[]).map((n) => n.name);
  let worst: LoopReading = { bone: '', deg: 0, m: 0 };
  for (const c of channelsOf(g, clip)) {
    if (c.path === 'rotation') {
      const deg = angleDeg(c.values[0]!, c.values[c.values.length - 1]!);
      if (deg > worst.deg) worst = { ...worst, bone: names[c.node]!, deg };
    }
    if (c.path === 'translation' && c.node === nodeIndex(g, 'hips')) {
      const a = c.values[0]!, b = c.values[c.values.length - 1]!;
      worst = { ...worst, m: Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!) };
    }
  }
  return worst;
}

let judged: { rows: Map<string, Row>; glb: Buffer } | null = null;
function judge(): { rows: Map<string, Row>; glb: Buffer } {
  if (judged) return judged;
  const glb = walkerGlb();
  const evidence = dir();
  const sha = putEvidence(evidence, glb);
  const doc = sceneOf('Five walkers', sha, [
    { item: 'walker', clip: 'walk', animation: 'walk', travel: TRAVEL },
    { item: 'near', clip: 'walk_near', animation: 'walk_near', pos: [2, 0, 0] },
    { item: 'turned', clip: 'walk_turned', animation: 'walk_turned', pos: [4, 0, 0] },
    { item: 'shifted', clip: 'walk_shifted', animation: 'walk_shifted', pos: [6, 0, 0] },
    { item: 'slider', clip: 'walk', animation: 'walk', pos: [-2, 0, 0], travel: SLIDE_TRAVEL },
  ], STORED_LAYER);
  const requirements: JsonObject[] = [
    ...LOOPS.map(([item, clip]) => ({ id: req(`loop:${item}`), check: { kind: 'animation.loop', item, placement: `${item}-${clip}` } })),
    ...CONTACTS.map((item) => ({ id: req(`contacts:${item}`), check: { kind: 'animation.contacts', item, bones: ['foot_l', 'foot_r'] } })),
  ];
  const claims = { [CLAIM]: { session: 'sess-alpha', deliverables: [DOC], requirements } };
  const [v] = runShow(bins.show(), scenarioOf(evidence, { [DOC]: doc }, claims, [verdict(CLAIM)]));
  const rows = new Map<string, Row>();
  for (const r of requirements) rows.set(String(r['id']), rowOf(v!, String(r['id']), `the requirement ${String(r['id'])} (${JSON.stringify(r['check'])})`));
  judged = { rows, glb };
  return judged;
}
const issuesOf = (row: Row, code: string): JsonObject[] => row.issues.filter((i) => i.code === code && (i.severity === 'error' || i.severity === 'warning')).map((i) => i.raw);
const actualOf = (issue: JsonObject): JsonObject => (isObject(issue['actual']) ? issue['actual'] : {});

describe(`${AC[2]} animation.loop and animation.contacts on the walk`, () => {
  it(`${AC[2]} animation.loop finds the walk's last pose equal to its first within 2 degrees and 1 cm, and raises animation.loop naming the bone and the numbers past them`, () => {
    const { rows, glb } = judge();
    const failures: string[] = [];
    for (const [item, clip] of LOOPS) {
      const row = rows.get(req(`loop:${item}`))!;
      const want = loopReading(glb, clip);
      expect([want.deg, want.m].map((x) => Number(x.toFixed(4))), `the fixture: ${clip}'s last key differs from its first by ${LOOP_VARIANTS[clip].deg} degrees and ${LOOP_VARIANTS[clip].m} m`).toEqual([LOOP_VARIANTS[clip].deg, LOOP_VARIANTS[clip].m]);
      const passes = want.deg <= 2 && want.m <= 0.01;
      const raised = issuesOf(row, 'animation.loop');
      if (passes) {
        if (row.result !== 'PASS' || raised.length) failures.push(`${item} (${clip}, ${want.deg} degrees, ${want.m} m): ${row.result} with ${raised.length} animation.loop issues, not PASS`);
        const reading = deepFind(row.raw, (o) => o['item'] === item && 'pose_deg' in o);
        if (!reading) failures.push(`${item} (${clip}): the row holds no reading {item, placement, pose_deg, root_m}: ${JSON.stringify(row.raw).slice(0, 400)}`);
        else if (!(Math.abs(Number(reading['pose_deg']) - want.deg) <= 1e-3 && Math.abs(Number(reading['root_m']) - want.m) <= 1e-6)) failures.push(`${item} (${clip}): reads pose_deg ${String(reading['pose_deg'])} and root_m ${String(reading['root_m'])}, not ${want.deg} and ${want.m}`);
      } else {
        if (row.result !== 'FAIL') failures.push(`${item} (${clip}, ${want.deg} degrees, ${want.m} m): ${row.result}, not FAIL`);
        const hit = raised.map(actualOf).find((a) => (want.deg > 2 ? a['bone'] === want.bone && Math.abs(Number(a['deg']) - want.deg) <= 1e-3 : Math.abs(Number(a['m']) - want.m) <= 1e-6));
        if (!hit) failures.push(`${item} (${clip}): no animation.loop issue whose actual is ${want.deg > 2 ? `{bone: ${want.bone}, deg: ${want.deg}}` : `{m: ${want.m}}`}; raised: ${JSON.stringify(raised).slice(0, 600)}`);
      }
    }
    none(failures, 'animation.loop on the walk and its three variants');
  }, TIMEOUT);

  it(`${AC[2]} animation.contacts reports each run of a foot sliding faster than 5 cm/s while its bone is below 3 cm, and the walk whose planted feet hold still passes`, () => {
    const { rows, glb } = judge();
    const clean = footPath(glb, 'walk', TRAVEL, FRAMES);
    const sliding = footPath(glb, 'walk', SLIDE_TRAVEL, FRAMES);
    expect([...slidesOf(clean, 'back'), ...slidesOf(clean, 'forward')], 'the fixture: the walk travelling 0.5 m/s never slides').toEqual([]);
    const want: Slide[] = slidesOf(sliding, 'back');
    expect(slidesOf(sliding, 'forward').map((s) => `${s.bone}@${s.frame}`), 'the fixture: the slides start on the same frames whichever way speed is read').toEqual(want.map((s) => `${s.bone}@${s.frame}`));
    expect(want.map((s) => `${s.bone}@${s.frame}`), 'the fixture: each stance of the walk travelling 0.42 m/s slides, from frames 2, 20, 38 and 56').toEqual(['foot_r@2', 'foot_l@20', 'foot_r@38', 'foot_l@56']);
    const failures: string[] = [];
    const walker = rows.get(req('contacts:walker'))!;
    if (walker.result !== 'PASS' || issuesOf(walker, 'animation.contacts').length) failures.push(`the walk travelling 0.5 m/s: ${walker.result}, raising ${JSON.stringify(issuesOf(walker, 'animation.contacts')).slice(0, 400)}, not PASS`);
    const slider = rows.get(req('contacts:slider'))!;
    if (slider.result !== 'FAIL') failures.push(`the walk travelling 0.42 m/s: ${slider.result}, not FAIL`);
    const got = issuesOf(slider, 'animation.contacts').map(actualOf);
    const named = got.map((a) => `${String(a['bone'])} at t ${String(a['t'])}`);
    const expected = want.map((s) => `${s.bone} at t ${frameFlicks(s.frame)}`);
    if (JSON.stringify([...named].sort()) !== JSON.stringify([...expected].sort())) failures.push(`animation.contacts raises [${named.join('; ')}], not one per run of sliding frames [${expected.join('; ')}]`);
    for (const s of want) {
      const a = got.find((x) => x['bone'] === s.bone && Number(x['t']) === frameFlicks(s.frame));
      if (a && !(Math.abs(Number(a['speed']) - s.speed) <= 1e-3 && Math.abs(Number(a['height']) - s.height) <= 1e-5)) failures.push(`${s.bone} from frame ${s.frame}: actual speed ${String(a['speed'])} m/s and height ${String(a['height'])} m, not ${s.speed.toFixed(5)} and ${s.height.toFixed(6)}`);
    }
    none(failures, 'animation.contacts on the walk and the sliding walk');
  }, TIMEOUT);
});
