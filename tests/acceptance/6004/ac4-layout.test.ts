import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { logicBin, prebuild } from '../190/helpers.ts';
import { TIMEOUT, assemble, deepShow, holds, installPack, runShow, scenario, sha256, show, sub, useTemp, validate, writePack, type JsonObject, type PackDir } from '../416/layouts/helpers.ts';
import { trustGraph } from './fixtures.ts';
import { choiceToOffset, encode, nodeOffset, sourceOffset, type Graph } from './graph.ts';
import { AC, GRAPH_LAYOUT, story } from './helpers.ts';

prebuild(() => { logicBin(); });
const temp = useTemp();

interface Twin { name: string; bytes: Buffer; offset: number; field: string }
const broken = (name: string, change: (g: Graph) => void, offset: (g: Graph) => number, field: string): Twin => {
  const g = trustGraph();
  change(g);
  return { name, bytes: encode(g), offset: offset(g), field };
};
const ORPHAN = 12;
const TWINS: Twin[] = [
  broken('an objective with no source', (g) => { g.objectives[1]!.source = 'none'; }, (g) => sourceOffset(g, 1), 'objectives[1].source'),
  broken('a node no start, bark or edge reaches', (g) => { g.nodes.push({ speaker: 0, line: 22, length: 1 }); }, (g) => nodeOffset(g, ORPHAN), `nodes[${ORPHAN}]`),
  broken('a choice to a node past the graph\'s end', (g) => { g.nodes[3]!.choices![1]!.to = g.nodes.length; g.nodes[4]!.next = 5; }, (g) => choiceToOffset(g, 3, 1), 'nodes[3].choices[1].to'),
];

const acceptsAll = (): Buffer => assemble('s6004_accepts_all', `(module
  (memory (export "memory") 64 64)
  (global (export "in_at") i32 (i32.const 0))
  (func (export "validate") (param i64) (result i64) (i64.const -1)))`).bytes;
function graphPack(root: string, name: string, validator: Buffer): PackDir {
  return writePack(root, 'test', {
    name, version: '1.0.0', license: 'MIT', description: 'A test pack of the #6004 acceptance tests: a story graph layout, its validator and its twins.',
    requires: { core: '>=0.0.0', modules: { sandbox: '>=0.0.0' } },
    layouts: { [`${name}.story.graph@1`]: { validator: sha256(validator), max_bytes: story().layout.maxBytes, twins: TWINS.map((t) => sha256(t.bytes)), doc: 'A story graph, little-endian. A refusal names the first bad byte.' } },
  }, { 'validator.wasm': validator, ...Object.fromEntries(TWINS.map((t, i) => [`twin_${i}.bin`, t.bytes])) });
}

describe(`${AC[4]} the graph's validator names the row and its offset, and a validator that accepts a twin is refused with its pack`, () => {
  it(`${AC[4]} it refuses an objective with no source, a node nothing reaches and a choice past the graph's end, and admits the graph without them`, () => {
    const files = sub(temp(), 'files');
    const paths = [encode(trustGraph()), ...TWINS.map((t) => t.bytes)].map((bytes, i) => { const p = join(files, `${i}.stg`); writeFileSync(p, bytes); return p; });
    const [whole, ...refused] = runShow(deepShow(), scenario(sub(temp(), 'evidence'), [], paths.map((p) => validate(GRAPH_LAYOUT, p))));
    expect(whole!['outcome'], `the 12-node graph is admitted: ${show(whole)}`).toBe('admitted');
    expect(refused.map((r) => ({ outcome: r['outcome'], code: r['code'], offset: r['offset'], field: r['field'] })), 'each refusal names its row and offset')
      .toEqual(TWINS.map((t) => ({ outcome: 'refused', code: 'layout_refused', offset: t.offset, field: t.field })));
  }, TIMEOUT);

  it(`${AC[4]} a pack with the story's own validator installs, and one whose planted validator accepts a twin is refused, naming the twin`, () => {
    const packs = sub(temp(), 'packs');
    const calls: JsonObject[] = [installPack(graphPack(packs, 'storykept', story().layout.validator)), installPack(graphPack(packs, 'storyplanted', acceptsAll()))];
    const [kept, planted] = runShow(deepShow(), scenario(sub(temp(), 'evidence'), [], calls));
    expect(kept!['outcome'], `the story's validator refuses all three twins, so its pack installs: ${show(kept)}`).toBe('installed');
    expect(planted!['outcome'], `the accepting validator's pack: ${show(planted)}`).toBe('refused');
    expect(TWINS.filter((t) => holds(planted!['issues'], 'twin', sha256(t.bytes))).length, `the refusal names a twin it accepted: ${show(planted!['issues'])}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
