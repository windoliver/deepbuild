import { describe, it } from 'vitest';
import { LIFT_VIEW, SHORT_BY_ONE, SMALL, agentDoc, refusalItems, smallWrites, type Refusal } from './fixtures.ts';
import { AC, CHECKED, assembled, docId, none, runShow, showCall, storedIn, useBins, useOut } from './helpers.ts';
import { presentedFailures, refusalFailures, type JsonObject } from './judges.ts';
import { idle } from './programs.ts';

const ID = AC[3];
const bin = useBins(['deep-show']);
const out = useOut();
const NUMBER: Record<Refusal, number> = { sound: 31, short: 32, unwritten: 33, linear: 34 };

function checked(variants: readonly Refusal[]): JsonObject[] {
  const dir = out();
  const calls = variants.map((variant) => {
    const program = assembled(idle(`idle-${variant}`, smallWrites(variant)));
    return showCall(docId(NUMBER[variant]), agentDoc(`Patch ${variant}`, LIFT_VIEW.size, refusalItems(program.sha, variant), { idle: storedIn(dir, program) }));
  });
  return runShow(bin('deep-show'), { evidence: dir, docs: variants.map((v) => docId(NUMBER[v])), calls }, `the patch (${variants.join(', ')})`);
}

describe(`${ID} a mesh whose arrays don't fit its caps, aren't written or are interpolated is refused at check`, () => {
  it(`${ID} a mesh whose positions array has one element fewer than chunks × max_vertices is refused at check, naming both counts`, () => {
    const [sound, short] = checked(['sound', 'short']);
    none(presentedFailures(sound!, `a mesh whose positions array has ${SMALL.chunks * SMALL.maxVertices} elements`), 'the mesh whose arrays fit its caps is presented');
    none(refusalFailures(short!, [SHORT_BY_ONE, SMALL.chunks * SMALL.maxVertices], `a mesh whose positions array has ${SHORT_BY_ONE} elements`), 'the refusal names both counts');
  }, CHECKED);

  it(`${ID} one that names an array no logic item writes is refused, naming it`, () => {
    const [unwritten] = checked(['unwritten']);
    none(refusalFailures(unwritten!, ['ghost'], 'a mesh whose positions name the array ghost, which idle doesn\'t write'), 'the refusal names the array');
  }, CHECKED);

  it(`${ID} one whose array declares interpolate: linear is refused, naming the array`, () => {
    const [linear] = checked(['linear']);
    none(refusalFailures(linear!, ['verts'], 'a mesh whose positions array verts declares interpolate: linear'), 'the refusal names the array');
  }, CHECKED);
});
