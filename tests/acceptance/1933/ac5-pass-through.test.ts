import { describe, it } from 'vitest';
import { TIMEOUT, none, useBuild, useFolders } from '../1938/helpers.ts';
import { shown } from '../435/import/helpers.ts';
import {
  AC, FIGURE, animationNamed, bakedOf, characterDoc, characterGlb, exportDoc, exportedBytes, jointsClip, nodeNamed, nodesOf, oneMatches, readGlb,
  roundtripIssues, tracksOf, type Glb, type JsonObject, type Planted, type Track,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();

const exportFree = (planted?: Planted) => {
  const store = folder();
  return exportDoc(show(), store, characterDoc(store, false), { clips: { act: jointsClip('hold', false) } }, planted);
};
const sameTrack = (a: Track, b: Track): boolean =>
  a.interpolation === b.interpolation && a.input.length === b.input.length && a.input.every((v, k) => Object.is(v, b.input[k]))
  && a.output.length === b.output.length && a.output.every((row, k) => row.length === b.output[k]!.length && row.every((v, c) => Object.is(v, b.output[k]![c])));
const samplerTypes = (g: Glb, animation: JsonObject): number[] =>
  (Array.isArray(animation['samplers']) ? animation['samplers'] : []).flatMap((s) => [(s as JsonObject)['input'], (s as JsonObject)['output']])
    .map((a) => Number(((g.json['accessors'] as JsonObject[])[Number(a)] ?? {})['componentType']));

describe(`${AC[5]} the same character with its constraints removed passes its clip through as delivered`, () => {
  it(`${AC[5]} the exported clip holds the delivered key times and values byte for byte, and baked holds no entry`, () => {
    const e = exportFree();
    const g = readGlb(exportedBytes(e, 'the unconstrained figure'));
    const source = readGlb(characterGlb());
    const delivered = animationNamed(source, 'hold');
    const written = animationNamed(g, 'act');
    const failures: string[] = [];
    const baked = bakedOf(e, 'the unconstrained figure');
    if (Object.keys(baked).length !== 0) failures.push(`baked is ${shown(baked)}, not {}`);
    let count = 0;
    nodesOf(source).forEach((n, node) => {
      for (const [path, track] of Object.entries(tracksOf(source, delivered, node))) {
        count++;
        const name = `${FIGURE}#${String(n['name'])}`;
        const got = tracksOf(g, written, nodeNamed(g, name))[path];
        if (!got) failures.push(`act has no ${path} channel on ${name}`);
        else if (!sameTrack(got, track)) failures.push(`act's ${path} on ${name} is ${got.input.length} keys at ${shown(got.input)}, not the delivered ${shown(track.input)} with its values bit for bit`);
      }
    });
    const channels = Array.isArray(written['channels']) ? written['channels'].length : 0;
    if (channels !== count) failures.push(`act holds ${channels} channels, the delivered clip ${count}`);
    if (shown(samplerTypes(g, written)) !== shown(samplerTypes(source, delivered))) failures.push(`act's sampler accessors are of component types ${shown(samplerTypes(g, written))}, the delivered ${shown(samplerTypes(source, delivered))}`);
    none(failures, 'the clip passed through as delivered');
  }, TIMEOUT);

  it(`${AC[5]} a planted exporter that resamples every clip changes the key count and fails asset.roundtrip, naming the clip`, () => {
    const issues = roundtripIssues(exportFree('resamples_every_clip'), 'the unconstrained figure under resamples_every_clip', 'roundtrip.keys');
    oneMatches(issues, 'resamples_every_clip', (i) => i['clip'] === 'act', 'naming act');
  }, TIMEOUT);
});
