import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { kindsCall } from '../546/helpers.ts';
import { describe, expect, it } from 'vitest';
import { AC, EXAMPLES, TIMEOUT, bins, exampleOf, hitsFor, obj, prebuild, sha256, show, showRun, str, titleOf, type ExampleName } from './helpers.ts';

prebuild(() => { bins(); });

const NAMES = Object.keys(EXAMPLES) as ExampleName[];
const SHA256 = /^[0-9a-f]{64}$/;

describe(`${AC[7]} deep_kinds finds each arena example first by its phrase, and never serves one whose bytes don't match its hash`, () => {
  it(`${AC[7]} searching for "arena controller", "paint stamp", "rollback window" and "shot spread" returns each example first, with the hash its stored bytes hash to`, () => {
    for (const name of NAMES) {
      const spec = EXAMPLES[name];
      const first = hitsFor(spec.query)[0];
      expect(first, `deep_kinds search "${spec.query}" returns a hit`).toBeDefined();
      expect([first!['kind'], titleOf(first!)], `the first hit for "${spec.query}" is the example "${spec.title}": ${show(first!)}`).toEqual(['example', spec.title]);
      const hash = str(first!['hash'], `the hash of "${spec.title}"`);
      expect(hash, 'its hash is a sha256').toMatch(SHA256);
      const ex = exampleOf(name);
      expect(sha256(ex.text), `"${spec.title}"'s stored bytes hash to the hash its search gave`).toBe(hash);
      expect(ex.program.sha, `"${spec.title}"'s served source assembles to the program its item ${spec.item} names`).toBe(ex.params['program']);
    }
    const arena = exampleOf('arena');
    expect(obj(obj(arena.document['items'], 'the arena match\'s items')['match'], 'the arena match\'s net item')['kind'], 'the arena match holds the net item match').toBe('net@1');
  }, TIMEOUT);

  it(`${AC[7]} an arena example whose stored bytes don't match its hash is never served, while its untouched neighbour is`, () => {
    const examples = NAMES.map((name) => exampleOf(name));
    const dir = mkdtempSync(join(tmpdir(), 'deep-275-gallery-'));
    try {
      for (const ex of examples) {
        writeFileSync(join(dir, `${ex.name}.json`), ex.name === 'controller' ? `${ex.text} ` : ex.text);
        writeFileSync(join(dir, `${ex.name}.wat`), ex.source);
      }
      writeFileSync(join(dir, 'gallery.json'), JSON.stringify({
        examples: examples.map((ex) => ({ file: `${ex.name}.json`, hash: ex.hash, title: EXAMPLES[ex.name].title, steps: 600, words: EXAMPLES[ex.name].query.split(' '), source: `${ex.name}.wat` })),
        guides: [],
      }));
      const [controller, stamp] = examples;
      const [refused, served] = showRun([kindsCall('read', { example: controller!.hash }), kindsCall('read', { example: stamp!.hash })], { gallery: dir });
      expect(refused!['error'], `the changed arena controller is refused: ${show(refused)}`).toBeDefined();
      expect(String(show(refused!['error'] ?? null)), 'the refusal names the example by its hash').toContain(controller!.hash);
      expect(refused!['text'], 'none of the changed example\'s bytes are served').toBeUndefined();
      expect(sha256(str(served!['text'], 'the untouched paint stamp\'s text')), 'the untouched paint stamp is served').toBe(stamp!.hash);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, TIMEOUT);
});
