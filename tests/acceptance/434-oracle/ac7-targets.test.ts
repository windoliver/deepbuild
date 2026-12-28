import { describe, it } from 'vitest';
import { none, useBuild, useFolders } from '../1938/helpers.ts';
import {
  AC, TIMEOUT, VALIDATOR_REPO, assetsDoc, brief, exportOnce, exportedFile, glb, isObject, pinnedValidator, readDecoded, rejection, upstreamJson,
  type JsonObject, type Planted,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();

const CASE = {
  gltf: { ...VALIDATOR_REPO, path: 'test/base/data/mesh/morph_unequal_targets_count.gltf', sha256: '80261fa293a008fda9fda5ab81c59a809823cee97eb450de3fca3171db8cee59', size: 2571 },
  report: { ...VALIDATOR_REPO, path: 'test/base/data/mesh/morph_unequal_targets_count.gltf.report.json', sha256: '10173ab4613e8eb72694da2771a8061ae4c92da80290825445283ab1a72db240', size: 2202 },
};
const CODE = 'MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT';
const UPSTREAM_MESH = 1;
const ITEM = 'unequal';

type Json = { [key: string]: any };
interface Case { source: Buffer; targets: number; pointers: string[] }
async function upstreamCase(): Promise<Case> {
  const json = (await upstreamJson(CASE.gltf)) as Json;
  const report = (await upstreamJson(CASE.report)) as Json;
  const mesh = json['meshes'][UPSTREAM_MESH] as Json;
  const pointers = (report['issues']['messages'] as Json[])
    .filter((m) => m['code'] === CODE && m['severity'] === 0 && String(m['pointer']).startsWith(`/meshes/${UPSTREAM_MESH}/`))
    .map((m) => String(m['pointer']).slice(`/meshes/${UPSTREAM_MESH}`.length))
    .sort();
  const targets = Math.max(...(mesh['primitives'] as Json[]).map((p) => (p['targets'] ?? []).length));
  return { source: glb({ asset: json['asset'], scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: ITEM, mesh: 0 }], meshes: [mesh], accessors: json['accessors'] }), targets, pointers };
}
const meshPointers = (pointers: string[]): string[] => pointers.map((p) => p.replace(/^\/meshes\/\d+/, '')).sort();

async function validatorFailures(file: Buffer): Promise<string[]> {
  const reading = await pinnedValidator(file, 'unequal.glb');
  const found = reading.messages.filter((m) => m['code'] === CODE).map((m) => String(m['pointer']));
  return found.length ? [`the pinned validator reports ${CODE} at ${found.join(', ')}`] : [];
}

describe(`${AC[7]} the validator's morph_unequal_targets_count case, on our export`, () => {
  it(`${AC[7]} upstream's mesh with a target-less primitive beside primitives with targets exports with every primitive at the same target count, so the pinned validator raises no ${CODE}; a planted teeth_without_targets exporter is rejected with ${CODE} at upstream's own pointers`, async () => {
    const c = await upstreamCase();
    const exportCase = (planted?: Planted) => {
      const evidence = folder();
      return exportOnce(show(), evidence, assetsDoc('unequal-434', [{ item: ITEM, bytes: c.source }], {}, evidence), {}, planted);
    };
    const file = exportedFile(exportCase(), 'the unequal-targets case');
    const failures = await validatorFailures(file);
    const d = readDecoded(file, 'the exported unequal-targets case');
    const drawn = ((d.json['nodes'] ?? []) as Json[]).filter((n) => typeof n['mesh'] === 'number' && String(n['name'] ?? '').startsWith(ITEM));
    if (drawn.length !== 1) failures.push(`the export holds ${drawn.length} mesh nodes named by ${ITEM}, not one`);
    for (const n of drawn) {
      const counts = (d.json['meshes'][n['mesh']]['primitives'] as Json[]).map((p) => (p['targets'] ?? []).length);
      if (counts.some((k) => k !== c.targets)) failures.push(`${ITEM}'s primitives carry ${counts.join(', ')} targets, not ${c.targets} each`);
    }
    const planted = exportCase('teeth_without_targets');
    const reply = planted.reply;
    const issues = (Array.isArray(reply['issues']) ? reply['issues'] : []).filter(isObject) as JsonObject[];
    const coded = issues.filter((i) => i['code'] === CODE && i['severity'] === 'error').map((i) => String(i['path'] ?? ''));
    if (reply['outcome'] === 'failed' && JSON.stringify(meshPointers(coded)) !== JSON.stringify(c.pointers)) failures.push(`the planted export's ${CODE} issues point at ${brief(coded)}, where upstream's report points at ${brief(c.pointers)} within the mesh`);
    failures.push(...(await rejection(planted, ['asset.validate'], new RegExp(CODE), (f) => validatorFailures(f))));
    none(failures, `${AC[7]}: morph_unequal_targets_count through our export`);
  }, TIMEOUT);
});
