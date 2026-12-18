import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, GEAR, PULLEYS, RACK, REPO, TIMEOUT, coupledBy, fixture, isObject, none, physics, prebuild, roomier, show,
  type Coupled, type JsonObject, type JsonValue, type Planted,
} from './helpers.ts';

prebuild(['release']);

interface Refused { what: string; world: JsonObject; names: string[]; field?: string }

const jointsOf = (world: JsonObject): JsonObject => world['joints'] as JsonObject;

function unarticulated(world: JsonObject, joint: string): JsonObject {
  const next = structuredClone(world);
  delete (jointsOf(next)[joint] as JsonObject)['articulated'];
  return next;
}

function onAnotherRoot(world: JsonObject, joint: string): JsonObject {
  const next = roomier(world);
  const bodies = next['bodies'] as JsonObject;
  const root = bodies[String((jointsOf(next)[joint] as JsonObject)['a'])];
  bodies['another_root'] = { kind: 'static', shapes: [], pose: isObject(root) ? structuredClone(root['pose']!) : { pos: [0, 0, 0] } };
  (jointsOf(next)[joint] as JsonObject)['a'] = 'another_root';
  return next;
}

function withLength(world: JsonObject, { id, joint }: Coupled, field: string, length: number): JsonObject {
  const next = structuredClone(world);
  (jointsOf(next)[id] as JsonObject)['pulley'] = { ...(isObject(joint['pulley']) ? joint['pulley'] : {}), [field]: length };
  return next;
}

function withPath(world: JsonObject, body: JsonValue): JsonObject {
  const next = roomier(world);
  jointsOf(next)['track'] = { kind: 'path', a: 'world', b: body, path: { curve: 'rail', rotation: 'free' } };
  return next;
}

const shippedWorlds = (): { gear: JsonObject; rack: JsonObject; pulley: JsonObject } =>
  ({ gear: fixture(GEAR.name).world, rack: fixture(RACK.name).world, pulley: fixture(PULLEYS[0].name).world });

function refusedGears(): Refused[] {
  const { gear: world } = shippedWorlds();
  const { of, names } = coupledBy(world, 'gear');
  return [
    { what: "a gear whose second hinge isn't articulated", world: unarticulated(world, of[1]), names },
    { what: 'a gear whose hinges are in two articulations', world: onAnotherRoot(world, of[1]), names },
  ];
}

function refusedOthers(): Refused[] {
  const { gear, rack, pulley } = shippedWorlds();
  const [racked, hung] = [coupledBy(rack, 'rack'), coupledBy(pulley, 'pulley')];
  return [
    { what: "a rack whose slider isn't articulated", world: unarticulated(rack, racked.of[1]), names: racked.names },
    { what: "a pulley whose second slider isn't articulated", world: unarticulated(pulley, hung.of[1]), names: hung.names },
    { what: 'a pulley with length_min', world: withLength(pulley, hung, 'length_min', 0.5), names: [hung.id], field: 'length_min' },
    { what: 'a pulley with length_max', world: withLength(pulley, hung, 'length_max', 3.5), names: [hung.id], field: 'length_max' },
    { what: 'a path joint', world: withPath(gear, coupledBy(gear, 'gear').first['b']!), names: ['track'] },
  ];
}

function issuesOf(reply: JsonObject): JsonObject[] {
  expect(Array.isArray(reply['issues']), `the check answers with issues: ${show(reply)}`).toBe(true);
  return (reply['issues'] as JsonValue[]).filter(isObject).filter((i) => i['severity'] !== 'warning');
}

function admittedFailures(): string[] {
  return Object.entries(shippedWorlds()).flatMap(([kind, world]) =>
    issuesOf(physics([{ call: 'check', world }])[0]!).map((i) => `the check refuses the kit's own ${kind}: ${show(i)}`));
}

function refusalFailures(refused: Refused[], planted?: Planted): string[] {
  const replies = physics(refused.map(({ world }) => ({ call: 'check', world })), planted);
  return refused.flatMap(({ what, names, field }, k) => {
    const issues = issuesOf(replies[k]!);
    const named = issues.some((i) => names.some((n) => `${String(i['path'])}/`.startsWith(`joints/${n}/`)) && (field === undefined || `${String(i['path'])} ${String(i['what'])}`.includes(field)));
    return named ? [] : [`${what}: no issue names ${field ?? `joint ${names.join(' or ')}`}; issues: ${show(issues)}`];
  });
}

describe(`${AC[5]} in dynamic mode the check admits only a coupling inside one articulation`, () => {
  it(`${AC[5]} the check admits the kit's own gear, rack and pulley, and refuses an unarticulated or split coupling, a pulley's length_min or length_max and a path joint, naming each`, () => {
    none([...admittedFailures(), ...refusalFailures([...refusedGears(), ...refusedOthers()])]);
  }, TIMEOUT);

  it(`${AC[5]} (planted: caps_allow_dynamic_gear) a check that accepts every gear in dynamic mode fails both gear refusals, naming the joint`, () => {
    const { id } = coupledBy(fixture(GEAR.name).world, 'gear');
    const failures = refusalFailures(refusedGears(), 'caps_allow_dynamic_gear');
    expect(failures.length, failures.join('\n')).toBe(2);
    for (const f of failures) expect(f).toContain(`no issue names joint ${id} `);
  }, TIMEOUT);
});

const read = (file: string): string => readFileSync(join(REPO, file), 'utf8');
const rapier3d = (): string => /pub const RAPIER3D: Caps = Caps \{[\s\S]*?\n\};/.exec(read('crates/deep-canvas-physics/src/caps.rs'))?.[0] ?? '';

const CAPS_COUPLING = 'It runs a gear, rack or pulley joint in dynamic mode only as a coupling of two coordinates of one articulation, held exactly and never slack, and runs path joints only in kinematic mode.';
const CAPS_DAMPING = "An articulated joint's turning coordinates are damped at 0.1 N·m·s/rad, the engine's own, which no world field sets; a sliding one's aren't, nor is one a gear or rack couples.";
const JOINT_SEMANTICS = "Gear, rack and pulley run in dynamic mode as a coupling of two coordinates of one articulation, which Rapier holds exactly and never slack: a gear's `of` names two articulated hinges, a rack's an articulated hinge and slider, and a pulley's two articulated sliders, all in one articulation; any other gear, rack or pulley, and every path, runs only in kinematic mode, so `caps()` refuses it in dynamic mode, naming the joint.";
const PHYSICS_MODULE = 'Gear, rack and pinion and pulley also work in dynamic mode, as a coupling inside one articulation; path works in kinematic mode only.';

describe(`${AC[6]} caps() and the design say what dynamic mode couples`, () => {
  it(`${AC[6]} RAPIER3D declares the coupling sentence and the coupled coordinates undamped, both design lines read as the spike proposed, and no kinematic-only line is left`, () => {
    const lines = (what: string, text: string, want: string[], gone: string[]): string[] => [
      ...want.filter((s) => !text.includes(s)).map((s) => `${what} doesn't say: ${s}`),
      ...gone.filter((s) => text.includes(s)).map((s) => `${what} still says: ${s}`),
    ];
    none([
      ...lines("RAPIER3D's declared list", rapier3d(), [`"${CAPS_COUPLING}"`, `"${CAPS_DAMPING}"`], ['It runs gear, rack, pulley and path joints only in kinematic mode.', "a sliding one's aren't.\""]),
      ...lines('docs/canvas-primitives.md', read('docs/canvas-primitives.md'), [JOINT_SEMANTICS], ['Gear, rack, pulley and path run only in kinematic mode']),
      ...lines('docs/technical-design.md', read('docs/technical-design.md'), [PHYSICS_MODULE], ['Gear, rack and pinion, pulley and path work in kinematic mode only.']),
    ]);
  });
});
