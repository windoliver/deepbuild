import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateRust, listSchemas } from '../../../packages/contracts/src/index.ts';
import {
  cargoBuild, compactFixture, exportMergeBase, loadNow, OWN, REPO, repeatedLines, serializationBodies, timeRoundtrip, type Build,
} from './helpers.ts';

const CONTRACTS_BUILD = ['build', '--locked', '-q', '--release', '-p', 'deep-contracts', '--bin', 'deep-contracts'];
const SPEEDUP = 3;
const BENCHES = [
  { schema: 'hook.request@3', lines: 100_000 },
  { schema: 'adapter.facts@14', lines: 1_000 },
];
const ALLOCATING_CONSTANT = /\b(?:parse(?:_lossy)?\s*\(|String::from\s*\(\s*"|"[^"\n]*"\s*\.\s*(?:to_string|to_owned|into)\s*\(\s*\)|format!\s*\(\s*"[^"{}\n]*"\s*\))/;

let change: Build;
let base: Build;
beforeAll(() => {
  change = cargoBuild(REPO, CONTRACTS_BUILD, 'deep-contracts', 'deep-contracts-change');
  base = cargoBuild(exportMergeBase(), CONTRACTS_BUILD, 'deep-contracts', 'deep-contracts-base');
}, 80 * 60_000);

function constantTypeSerializers(text: string): string[] {
  const constantTypes = new Set([...text.matchAll(/^pub struct (\w+);$/gm)].map(([, name]) => name!));
  const bodies: string[] = [];
  for (const block of text.matchAll(/^impl\b[^{\n]*\bfor (\w+)\s*\{/gm)) {
    if (!constantTypes.has(block[1]!)) continue;
    const end = text.indexOf('\n}\n', block.index);
    bodies.push(...serializationBodies(text.slice(block.index, end < 0 ? undefined : end + 2)));
  }
  return bodies;
}

describe('#4367 AC4 constant fields and decode/encode throughput', () => {
  it('#4367.78f4aabe each generated constant field serializes as a literal: no parse(), String::from, to_string, to_owned or format! in its to_json or write_json', () => {
    const output: unknown = generateRust(listSchemas());
    const texts = typeof output === 'string' ? [output] : Object.values(output as Record<string, string>);
    const bodies = texts.flatMap(constantTypeSerializers);
    expect(bodies.length, 'the generated Rust serializes unit types for constant fields').toBeGreaterThan(0);
    const allocating = bodies.filter((body) => ALLOCATING_CONSTANT.test(body));
    expect(allocating.length, `constant serializers that allocate, of ${bodies.length}; the first:\n${allocating[0] ?? ''}`).toBe(0);
  });

  it('#4367.78f4aabe deep-contracts roundtrip decodes and encodes at least 3 times as many lines a second as the merge base\'s, release builds', () => {
    expect(change.ok, change.shown).toBe(true);
    expect(base.ok, base.shown).toBe(true);
    const readings = BENCHES.map(({ schema, lines }) => {
      const input = repeatedLines(join(OWN, `${schema}.jsonl`), compactFixture(schema), lines);
      timeRoundtrip(change.bin, schema, input);
      timeRoundtrip(base.bin, schema, input);
      const changeRun = timeRoundtrip(change.bin, schema, input);
      const baseRun = timeRoundtrip(base.bin, schema, input);
      expect([changeRun.status, baseRun.status], `${schema}: both roundtrips exit 0`).toEqual([0, 0]);
      return { schema, lines, changeMs: changeRun.ms, baseMs: baseRun.ms, speedup: baseRun.ms / changeRun.ms };
    });
    const reading = readings.map((r) => `${r.schema} x${r.lines}: change ${r.changeMs.toFixed(0)} ms, merge base ${r.baseMs.toFixed(0)} ms, ${r.speedup.toFixed(2)}x`).join('; ');
    console.log(`#4367 AC4 ${reading}, load ${loadNow()}`);
    const slow = readings.filter((r) => r.speedup < SPEEDUP);
    expect(slow.map((r) => r.schema), reading).toEqual([]);
  });
});
