import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { showBinary } from '../4215/core.mjs';
import { AC } from './panel.mjs';
import { playAll, unpacked } from './pictures.mjs';

const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/base-pictures.json', import.meta.url), 'utf8'));
const BASE = unpacked(FIXTURE);

beforeAll(() => { showBinary(); }, 900_000);

describe(`${AC[3]} every writer layer's picture equals the merge base's`, () => {
  it(`${AC[3]} over #806's suite and #3222's 16-session script on deep-show canvas, every writer layer's picture hash in every presented equals the one the merge base ${FIXTURE.base.slice(0, 10)} presented`, async () => {
    const now = await playAll();
    expect(now.map((s) => s.name), 'the scenarios played').toEqual(BASE.map((s) => s.name));
    const differ: string[] = [];
    let compared = 0;
    for (let i = 0; i < now.length; i++) {
      const { name } = now[i];
      expect(now[i].presented.map((p) => [p.n, p.doc, p.rev]), `the revisions presented on ${name}, by call, document and revision`).toEqual(BASE[i].presented.map((p) => [p.n, p.doc, p.rev]));
      now[i].presented.forEach((p, j) => {
        const base = BASE[i].presented[j].pictures;
        for (const l of p.layers) {
          compared++;
          if (!base.has(l.layer)) differ.push(`${name}, call ${p.n}, ${p.doc} revision ${p.rev}: the writer layer ${l.layer} (${l.name}) wasn't on the merge base's panel`);
          else if (base.get(l.layer) !== l.picture) differ.push(`${name}, call ${p.n}, ${p.doc} revision ${p.rev}: the writer layer ${l.layer} (${l.name}) has the picture ${l.picture}, the merge base's ${base.get(l.layer)}`);
        }
      });
    }
    console.log(`${AC[3]} ${now.length} scenarios, ${now.reduce((k, s) => k + s.presented.length, 0)} presented revisions, ${compared} writer-layer pictures compared`);
    if (!compared) throw Error('BLOCKED: no presented revision listed a writer layer, so no picture was compared');
    expect({ differ: differ.length, first: differ.slice(0, 20) }, 'the writer layers whose picture differs from the merge base\'s').toEqual({ differ: 0, first: [] });
  }, 1_080_000);
});
