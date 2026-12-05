import { describe, expect, it } from 'vitest';
import { AC, TENSOR, TIMEOUT, ask, body, couple, inertiaLengths, onLane, prebuild, wasm32, world, type JsonObject, type JsonValue } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[5];
const STEPS = 240;
const LEG_TIMEOUT = 3 * TIMEOUT;

interface Tilted { name: string; call: JsonObject }

function tiltedCalls(): Tilted[] {
  const { problem, replies } = ask([{ call: 'behavior_fixtures' }]);
  expect(problem).toBe('');
  const fixtures = (replies[0]!['fixtures'] as JsonValue[] | undefined ?? []) as JsonObject[];
  const tilted = fixtures.filter((f) => inertiaLengths(f['world'] as JsonObject).includes(6));
  expect(tilted.map((f) => f['name']), 'the behavior kit holds a fixture whose world carries a six-entry inertia').not.toEqual([]);
  return [
    ...tilted.map((f) => ({ name: `kit fixture ${String(f['name'])}`, call: { call: 'bake', world: f['world'] as JsonObject, steps: STEPS, track: Array.isArray(f['track']) ? f['track'] : [] } })),
    { name: 'the cross-coupling body', call: { call: 'bake', world: world(body(TENSOR)), steps: STEPS, track: couple() } },
  ];
}

function hashesHere(tilted: Tilted[]): string[][] {
  const { problem, replies } = ask(tilted.map((t) => t.call));
  expect(problem).toBe('');
  return replies.map((r) => (r['step_hashes'] as string[]));
}

function differences(tilted: Tilted[], here: string[][], there: JsonObject[], leg: string): string[] {
  return tilted.flatMap((t, i) => {
    const a = here[i]!;
    const b = there[i]?.['step_hashes'];
    if (there[i]?.['ok'] !== true || !Array.isArray(b)) return [`${t.name}: ${leg} answers ${JSON.stringify(there[i]).slice(0, 400)}`];
    if (a.length !== STEPS + 1) return [`${t.name}: this Mac bakes ${a.length} step hashes, not ${STEPS + 1}`];
    const k = a.findIndex((h, j) => h !== b[j]);
    return k < 0 && b.length === a.length ? [] : [`${t.name}: step ${k} hashes ${a[k]} on this Mac and ${String(b[k])} ${leg}`];
  });
}

describe(`${ID} the tilted-body fixture steps to the same hashes on macOS arm64, wasm32 and x86_64`, () => {
  it(`${ID} the tilted-body fixture and the cross-coupling body bake ${STEPS} steps to the same step hashes in wasm32 as on this Mac`, () => {
    const tilted = tiltedCalls();
    const here = hashesHere(tilted);
    const failures = differences(tilted, here, wasm32(tilted.map((t) => t.call)), 'in wasm32');
    expect(failures, failures.join('\n')).toEqual([]);
  }, LEG_TIMEOUT);

  it(`${ID} the tilted-body fixture and the cross-coupling body bake ${STEPS} steps to the same step hashes on Linux x86_64 as on this Mac`, () => {
    const tilted = tiltedCalls();
    const here = hashesHere(tilted);
    const failures = differences(tilted, here, onLane('linux/amd64', tilted.map((t) => t.call)), 'on Linux x86_64');
    expect(failures, failures.join('\n')).toEqual([]);
  }, LEG_TIMEOUT);
});
