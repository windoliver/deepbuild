import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { none, sub, useBins, useDir } from '../../1729/helpers.ts';
import { importOf } from '../../428/helpers.ts';
import { droppedOf, probeOne, putFile, viewOf } from '../../435/import/helpers.ts';
import { GLASS, POLISH, box } from './fixtures.ts';
import {
  AC, SUN, TIMEOUT, arr, camera, exportScene, failedIssues, isObject, meshNodesOf, openGlb, receiptOf, validatorErrors,
  type Planted, type Scene,
} from './helpers.ts';

const bins = useBins();
const dir = useDir();

const LOBES = ['KHR_materials_volume', 'KHR_materials_dispersion', 'KHR_materials_iridescence', 'KHR_materials_specular'];
const scene = (): Scene => ({
  title: 'Glass and polish',
  items: {
    cam: camera([0, 1, 3], [0, 0.15, 0]), sun: SUN, glass: { kind: 'material@1', params: GLASS }, polish: { kind: 'material@1', params: POLISH },
    lens: box([0.3, 0.3, 0.3], [0, 0.15, 0], 'glass'), plate: box([0.3, 0.05, 0.3], [0.5, 0.025, 0], 'polish'),
  },
});
function exported(planted?: Planted) {
  const d = dir();
  return exportScene(bins.show(), sub(d, 'store'), sub(d, 'out'), scene(), {}, planted);
}
const near = (got: unknown, want: number): boolean => typeof got === 'number' && Math.abs(got - want) <= 2.4e-7 * Math.abs(want);
const at = (o: unknown, path: string): unknown => path.split('.').reduce<unknown>((v, k) => (v !== null && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined), o);
const FILE_VALUES: [string, number][] = [
  ['KHR_materials_volume.thicknessFactor', 0.02], ['KHR_materials_volume.attenuationDistance', 0.02],
  ['KHR_materials_volume.attenuationColor.0', 0.5], ['KHR_materials_volume.attenuationColor.1', 0.8], ['KHR_materials_volume.attenuationColor.2', 1],
  ['KHR_materials_transmission.transmissionFactor', 1], ['KHR_materials_dispersion.dispersion', 1],
  ['KHR_materials_iridescence.iridescenceFactor', 1], ['KHR_materials_iridescence.iridescenceIor', 1.3], ['KHR_materials_iridescence.iridescenceThicknessMaximum', 400],
  ['KHR_materials_specular.specularColorFactor.0', 1], ['KHR_materials_specular.specularColorFactor.1', 0], ['KHR_materials_specular.specularColorFactor.2', 0],
];
const IMPORTED_VALUES: [string, number][] = [
  ['absorption.thickness', 0.02], ['absorption.attenuation.distance', 0.02],
  ['absorption.attenuation.color.0', 0.5], ['absorption.attenuation.color.1', 0.8], ['absorption.attenuation.color.2', 1],
  ['transmission', 1], ['dispersion', 1], ['iridescence.weight', 1], ['iridescence.ior', 1.3], ['iridescence.thickness', 400],
  ['specular_color.0', 1], ['specular_color.1', 0], ['specular_color.2', 0],
];

describe(`${AC[9]} volume, dispersion, iridescence and specular export as their KHR extensions and re-import whole`, () => {
  it(`${AC[9]} the glass exports as KHR_materials_volume, dispersion, iridescence and specular with its values, passes the pinned validator, re-imports every value within f32 rounding with nothing dropped, and specular_level 0.7 is listed in the warnings`, async () => {
    const e = exported();
    const receipt = receiptOf(e, 'glass and polish');
    const bytes = readFileSync(e.out);
    none(await validatorErrors(bytes), 'the pinned Khronos glTF Validator reports no errors on the exported glass');
    const g = await openGlb(bytes);
    const failures: string[] = [];
    for (const x of LOBES) {
      if (!arr(receipt['extensions'], 'receipt.extensions').includes(x)) failures.push(`receipt.extensions doesn't list ${x}`);
      if (!((g.json['extensionsUsed'] ?? []) as string[]).includes(x)) failures.push(`the file's extensionsUsed doesn't list ${x}`);
    }
    const [lens] = meshNodesOf(g, 'lens');
    expect(lens, 'the export holds a mesh node named by the item lens').toBeDefined();
    const material = g.json['meshes'][lens!.mesh]['primitives'][0]['material'] as number;
    const extensions = g.json['materials']?.[material]?.['extensions'] ?? {};
    for (const [path, want] of FILE_VALUES) if (!near(at(extensions, path), want)) failures.push(`lens's material ${material}: ${path} is ${JSON.stringify(at(extensions, path))}, not ${want}`);
    const specular = at(extensions, 'KHR_materials_specular.specularFactor');
    if (specular !== undefined && !near(specular, 1)) failures.push(`lens's material ${material}: specularFactor is ${JSON.stringify(specular)}, not 1 (specular_level 0.5)`);
    const warnings = arr(receipt['warnings'], 'receipt.warnings').filter(isObject);
    if (!warnings.some((w) => (w['item'] === 'polish' || w['item'] === 'plate') && /specular/i.test(JSON.stringify(w['what'])))) failures.push(`receipt.warnings doesn't list polish's specular_level 0.7: ${JSON.stringify(warnings)}`);

    const reimport = sub(dir(), 'reimport');
    const dropped = droppedOf(probeOne(bins.gpu(), reimport, bytes, 'the exported glass'), 'the exported glass');
    if (dropped.length > 0) failures.push(`the re-import drops ${JSON.stringify(dropped)}`);
    const reply = viewOf(bins.gpu(), reimport, 'glass-reimport', 'exported', putFile(reimport, bytes), { position: [0, 1, 3], target: [0, 0.15, 0], fov: 40 });
    const params = importOf(reply, 'exported', 'the re-imported glass').materials.get(material)?.params ?? {};
    for (const [path, want] of IMPORTED_VALUES) if (!near(at(params, path), want)) failures.push(`the re-imported material ${material}: ${path} is ${JSON.stringify(at(params, path))}, not ${want}`);
    none(failures, 'the glass exports as its four KHR extensions and re-imports whole, and polish\'s specular_level is listed');
  }, TIMEOUT);

  it(`${AC[9]} a planted drops_volume exporter fails asset.roundtrip, naming the material and the field`, () => {
    const issues = failedIssues(exported('drops_volume'), 'asset.roundtrip', 'glass and polish under drops_volume');
    const naming = issues.filter((i) => i.code === 'roundtrip.material' && (i.ids.includes('glass') || String(i.raw['material']).includes('glass')) && /absorption|volume|thickness|attenuation/i.test(String(i.raw['field'])));
    expect(naming.length, `a roundtrip.material issue names glass and its volume field: ${JSON.stringify(issues.map((i) => i.raw)).slice(0, 3000)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
