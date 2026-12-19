import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, DARK_SKY, MADE_LICENSE, answered, arr, failsNaming, none, obj, requireMetal, runGpu, sessionDoc, sha256, shown, sunFrom, useDir, useGpu,
  view3dCall, writeJson, type GpuPlanted, type JsonObject, type JsonValue,
} from './helpers.ts';
import { SPANNING_CARD, cardGroom, cardName, coverage, roots, scalpMesh, strandGroom } from './groom.ts';

const gpu = useGpu();
const dir = useDir();
const TIMEOUT = 3_600_000;
const SIZE: [number, number] = [64, 64];

interface Groom { name: string; glb: Buffer; params: JsonObject }

function groomFailures(bin: string, out: string, grooms: Groom[], planted?: GpuPlanted): Map<string, JsonObject[]> {
  const calls = grooms.map((g) => {
    const sha = sha256(g.glb);
    const path = join(out, `${sha}.glb`);
    writeFileSync(path, g.glb);
    const doc = sessionDoc(g.name, SIZE, {
      cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0.3, 0.6], target: [0, 0, 0], fov: 40, near: 0.05, far: 50 } },
      sky: DARK_SKY,
      sun: sunFrom(3, [0.3, 0.8, 0.5]),
      groom: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 }, ...g.params } },
    }, { groom_glb: { sha256: sha, kind: 'mesh', license: MADE_LICENSE } });
    return view3dCall({ doc: writeJson(out, g.name, doc), size: SIZE, targets: ['final'], extra: { imports: true, assets: { [sha]: path } } });
  });
  const replies = runGpu(bin, out, calls, planted);
  const found = new Map<string, JsonObject[]>();
  replies.forEach((reply, i) => {
    const name = grooms[i]!.name;
    answered(reply, name);
    const entry = arr(reply['imports'], `${name}: the import report`).map((e, k) => obj(e, `${name}: imports[${k}]`)).find((e) => e['item'] === 'groom');
    expect(entry, `${name}: the import report has the groom item's entry: ${shown(reply['imports'])}`).toBeDefined();
    const audit = obj(entry!['groom'], `${name}: the groom item's audit (imports[].groom)`);
    found.set(name, arr(audit['failures'], `${name}: the audit's failures`).map((f, k) => obj(f, `${name}: failures[${k}]`)));
  });
  return found;
}

const numbers = (v: JsonValue | undefined): number[] | null => (Array.isArray(v) && v.every((x) => typeof x === 'number') ? (v as number[]) : null);
const strandParams = { strands: { from: 'strands', root: 'scalp', width: 0.00008 } };
const cardParams = { groom: { level: 'distant', atlas: { tiles: [4, 4] } } };

function atlasProblems(failures: JsonObject[], name: string): string[] {
  const problems: string[] = [];
  const atlas = failures.filter((f) => f['rule'] === 'atlas');
  if (!atlas.some((f) => f['card'] === cardName(SPANNING_CARD))) problems.push(`${name}: no atlas failure names ${cardName(SPANNING_CARD)}, the card whose UVs span two tiles: ${shown(failures as JsonValue)}`);
  for (const f of atlas) if (f['card'] !== cardName(SPANNING_CARD)) problems.push(`${name}: an atlas failure names ${shown(f['card'])}, whose UVs lie inside one tile with 6 px of padding`);
  for (const f of failures) if (f['rule'] !== 'atlas') problems.push(`${name}: fails ${shown(f)}, but its 14 cards are within the distant level's 8 to 20`);
  return problems;
}

describe(`${AC[7]} the groom audit`, () => {
  it(`${AC[7]} a strand groom with a 2 cm bald patch at the hairline fails coverage naming its uncovered triangles and its share, and its twin without the patch passes`, () => {
    requireMetal();
    const bin = gpu();
    const out = dir();
    const found = groomFailures(bin, out, [
      { name: 'bald-patch', glb: strandGroom(true), params: strandParams },
      { name: 'full-scalp', glb: strandGroom(false), params: strandParams },
    ]);
    const want = coverage(scalpMesh(), roots(true), 1e-4);
    expect(want.share, 'the fixture: the patch leaves the scalp under 98% covered').toBeLessThan(0.97);
    expect(coverage(scalpMesh(), roots(false), 1e-4).share, 'the fixture: the twin covers the whole scalp').toBe(1);
    const problems: string[] = [];
    const bald = found.get('bald-patch')!;
    const cover = bald.filter((f) => f['rule'] === 'coverage');
    if (cover.length !== 1) problems.push(`bald-patch: ${cover.length} coverage failures, not 1: ${shown(bald as JsonValue)}`);
    for (const f of bald) if (f['rule'] !== 'coverage') problems.push(`bald-patch: fails ${shown(f)}, which isn't coverage`);
    for (const f of cover) {
      if (f['part'] !== 'scalp') problems.push(`bald-patch: the coverage failure names the part ${shown(f['part'])}, not scalp`);
      const share = typeof f['share'] === 'number' ? f['share'] : NaN;
      if (!(Math.abs(share - want.share) <= 0.005)) problems.push(`bald-patch: the coverage failure gives the share ${shown(f['share'])}, not ${want.share.toFixed(4)} within 0.005`);
      const named = numbers(f['triangles']);
      if (!named) { problems.push(`bald-patch: the coverage failure's triangles aren't a list of indices: ${shown(f['triangles'])}`); continue; }
      for (const t of want.uncovered) if (!named.includes(t)) problems.push(`bald-patch: triangle ${t}, wholly farther than 3 mm from every root, isn't named`);
      for (const t of named) if (!want.touched.has(t)) problems.push(`bald-patch: triangle ${t} is named, but every point of it lies within 3 mm of a root`);
    }
    const full = found.get('full-scalp')!;
    if (full.length) problems.push(`full-scalp: the twin without the patch fails ${shown(full as JsonValue)}`);
    none(problems, 'the coverage rule');
  }, TIMEOUT);

  it(`${AC[7]} a distant level of 60 cards fails naming the level and a card spanning two atlas tiles fails naming the card, their twin of 14 cards each inside one tile passes, and a planted audit that checks each UV corner alone misses the spanning card`, () => {
    requireMetal();
    const bin = gpu();
    const out = dir();
    const grooms: Groom[] = [
      { name: 'distant-60', glb: cardGroom(60, null), params: cardParams },
      { name: 'spanning-card', glb: cardGroom(14, SPANNING_CARD), params: cardParams },
      { name: 'distant-14', glb: cardGroom(14, null), params: cardParams },
    ];
    const found = groomFailures(bin, out, grooms);
    const problems: string[] = [];
    const many = found.get('distant-60')!;
    if (!many.some((f) => f['rule'] === 'cards' && f['level'] === 'distant' && f['cards'] === 60)) problems.push(`distant-60: no cards failure names the level distant with its 60 cards: ${shown(many as JsonValue)}`);
    for (const f of many) if (f['rule'] !== 'cards') problems.push(`distant-60: fails ${shown(f)}, but every card's UVs lie inside one tile with 6 px of padding`);
    problems.push(...atlasProblems(found.get('spanning-card')!, 'spanning-card'));
    const twin = found.get('distant-14')!;
    if (twin.length) problems.push(`distant-14: the twin of 14 cards each inside one tile fails ${shown(twin as JsonValue)}`);
    none(problems, 'the card count and atlas rules');
    const planted = groomFailures(bin, out, [grooms[1]!], 'groom_atlas_by_corners');
    failsNaming(atlasProblems(planted.get('spanning-card')!, 'spanning-card'), [cardName(SPANNING_CARD)], 'the planted groom_atlas_by_corners');
  }, TIMEOUT);
});
