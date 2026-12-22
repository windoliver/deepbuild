import { join } from 'node:path';
import { describe, it } from 'vitest';
import { REPO, arr, failsNaming, isObject, none, runShow, scenario, show, shown, useDir, useShow, type JsonObject, type JsonValue, type Pack } from '../433/helpers.ts';

const SOURCE = 'ported from tests/scene/test_box_container.cpp lines 535 to 600 (the VBoxContainer subcase "Expanding children") of godotengine/godot at commit ed1daf0bf001b61586d9930840f2f1394092c079, MIT License; no upstream code is copied';

const SLOW = 3_600_000;
const TOLERANCE = 1;
const PACK: Pack = { id: 'deepbuild/scene_m', version: '1.3.0', dir: join(REPO, 'packs', 'scene_m-1.3.0') };
const PLANTED = 'scene2d_expand_dropped';
const SESSION = 'sess-alpha';
const COLUMN = 'column';
const FIRST = 'first';
const SECOND = 'second';
const EXPAND = { size_flags_vertical: 'SIZE_EXPAND_FILL' };

interface Placed { at: [number, number]; height: number }
interface Step { title: string; first: JsonObject; second: JsonObject; want: { first: Placed; second: Placed } }

const STEPS: Step[] = [
  {
    title: 'the first child expands beside a sibling with no height',
    first: EXPAND, second: {},
    want: { first: { at: [0, 0], height: 100 }, second: { at: [0, 100], height: 0 } },
  },
  {
    title: 'the first child expands beside a sibling 20 u tall',
    first: EXPAND, second: { size: [0, 20] },
    want: { first: { at: [0, 0], height: 80 }, second: { at: [0, 80], height: 20 } },
  },
  {
    title: 'both children expand',
    first: EXPAND, second: EXPAND,
    want: { first: { at: [0, 0], height: 50 }, second: { at: [0, 50], height: 50 } },
  },
];

const docId = (n: number): string => `01JB2038R${String(n).padStart(17, '0')}`;
const frameOf = (instance: string): string => `${instance}.frame`;
const boundsPath = (instance: string): string => `items/${frameOf(instance)}/bounds`;

function columnDoc(step: Step): JsonObject {
  const written: [string, JsonObject][] = [
    [COLUMN, { kind: 'VBoxContainer', params: { position: [0, 0], size: [100, 100], separation: 0 } }],
    [FIRST, { kind: 'Control', parent: COLUMN, params: step.first }],
    [SECOND, { kind: 'Control', parent: COLUMN, params: step.second }],
  ];
  const items: JsonObject = {};
  written.forEach(([id, item], i) => { items[id] = { id, name: id, order: `a${String(i).padStart(3, '0')}`, ...item }; });
  return {
    format: 1, profile: 'figure', title: `A column where ${step.title}`, description: 'A VBoxContainer word 100 by 100 u with separation 0 holding two Control words.',
    size: [1920, 1080], packs: [`${PACK.id}@${PACK.version}`], items,
  };
}

const boundsCall = (doc: string): JsonObject => ({ call: 'deep_query', session: SESSION, doc, paths: [boundsPath(FIRST), boundsPath(SECOND)], at: ['0s'] });

function placedOf(reply: JsonObject, instance: string): Placed | null {
  const values = reply['values'];
  const sampled = isObject(values) ? values[boundsPath(instance)] : undefined;
  const box = Array.isArray(sampled) ? sampled[0] : undefined;
  if (!Array.isArray(box) || box.length !== 2) return null;
  const corner = (v: JsonValue | undefined): number[] | null => (Array.isArray(v) && v.length >= 2 && v.every((x) => typeof x === 'number') ? (v as number[]) : null);
  const lo = corner(box[0]);
  const hi = corner(box[1]);
  return lo && hi ? { at: [lo[0]!, lo[1]!], height: hi[1]! - lo[1]! } : null;
}

function childProblems(step: Step, instance: string, want: Placed, shownReply: JsonObject, queried: JsonObject): string[] {
  const got = placedOf(queried, instance);
  if (!got) return [`${step.title}: ${frameOf(instance)} has no evaluated bounds: deep_query answered ${shown(queried)}; deep_show answered ${shown({ outcome: shownReply['outcome'] ?? null, issues: shownReply['issues'] ?? null, notices: shownReply['notices'] ?? null })}`];
  const out: string[] = [];
  if (Math.abs(got.height - want.height) > TOLERANCE) out.push(`${step.title}: ${frameOf(instance)} is ${got.height} u tall, not ${want.height} u within ${TOLERANCE} u`);
  if (Math.abs(got.at[0] - want.at[0]) > TOLERANCE || Math.abs(got.at[1] - want.at[1]) > TOLERANCE) out.push(`${step.title}: ${frameOf(instance)} starts at (${got.at[0]}, ${got.at[1]}) u, not (${want.at[0]}, ${want.at[1]}) u within ${TOLERANCE} u`);
  return out;
}

function unknownKindProblems(step: Step, reply: JsonObject): string[] {
  const rows = [...arr(reply['issues'] ?? [], 'issues'), ...arr(reply['notices'] ?? [], 'notices')];
  return rows.filter((r) => isObject(r) && (r['code'] === 'unknown_kind' || r['severity'] === 'error')).map((r) => `${step.title}: deep_show raises ${shown(r)}`);
}

function expandingChildrenProblems(bin: string, evidence: string, planted?: string): string[] {
  const ids = STEPS.map((_, i) => docId(i + 1));
  const calls = STEPS.flatMap((step, i) => [show(ids[i]!, columnDoc(step)), boundsCall(ids[i]!)]);
  const sc = scenario(evidence, ids, calls, [PACK]);
  if (planted) sc['planted'] = planted;
  const replies = runShow(bin, sc);
  return STEPS.flatMap((step, i) => {
    const shownReply = replies[2 * i]!;
    const queried = replies[2 * i + 1]!;
    return [
      ...unknownKindProblems(step, shownReply),
      ...childProblems(step, FIRST, step.want.first, shownReply, queried),
      ...childProblems(step, SECOND, step.want.second, shownReply, queried),
    ];
  });
}

const bin = useShow();
const dir = useDir();

describe('#2038.f45c7be2 oracle: a VBoxContainer word gives its expanding children the height the others leave', () => {
  it('#2038.f45c7be2 in a VBoxContainer word 100 u tall with separation 0, an expanding Control word is 100 u tall beside a sibling of no height, 80 u beside one 20 u tall which starts at y 80, and 50 u when both expand', () => {
    none(expandingChildrenProblems(bin(), dir()), `the evaluated bounds of the two children, ${SOURCE}`);
  }, SLOW);

  it('#2038.f45c7be2 the planted scene2d_expand_dropped leaves the expanding child at its hug height and fails, naming that child', () => {
    failsNaming(expandingChildrenProblems(bin(), dir(), PLANTED), [frameOf(FIRST)], `the planted ${PLANTED}`);
  }, SLOW);
});
