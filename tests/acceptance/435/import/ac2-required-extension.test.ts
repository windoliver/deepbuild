import { describe, expect, it } from 'vitest';
import { failsNaming, none, requireMetal, useDir, useGpu } from '../../423/helpers.ts';
import { MADE_UP, madeUpExtensionGlb } from './fixtures.ts';
import { AC, TIMEOUT, assetHolds, droppedOf, probeOne, putFile, refusalFailures, shown, viewOf, warningsOf } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const CRATE = { position: [0, 0.5, 3] as [number, number, number], target: [0.3, 0.3, 0] as [number, number, number], fov: 40 };

describe(`${AC[2]} a made-up extension: refused when required, listed in dropped when only used`, () => {
  it(`${AC[2]} a .glb requiring a made-up extension is refused extension_required naming it, and no item can name it`, () => {
    const bytes = madeUpExtensionGlb(true);
    none(refusalFailures(probeOne(gpu(), dir(), bytes, 'the required case'), 'extension_required', '/extensionsRequired/0', [MADE_UP], 'the required case'), 'the probe refuses the required made-up extension');
    requireMetal();
    const reply = viewOf(gpu(), dir(), 'doc-435-required', 'crate', putFile(dir(), bytes), CRATE);
    expect(reply['code'], `a view3d item naming the refused asset is refused extension_required: ${shown(reply)}`).toBe('extension_required');
  }, TIMEOUT);

  it(`${AC[2]} the same file with the extension in extensionsUsed alone imports with it in the material's dropped and a warning naming the item`, () => {
    const bytes = madeUpExtensionGlb(false);
    const entry = probeOne(gpu(), dir(), bytes, 'the used-alone case');
    expect(entry['code'], `the used-alone case is admitted: ${shown(entry)}`).toBeUndefined();
    expect(droppedOf(entry, 'the used-alone case'), 'material 0 lists the made-up extension in dropped, and nothing else').toEqual([{ material: 0, input: MADE_UP }]);
    none(assetHolds(bytes, entry), 'the asset.import check passes the used-alone import');
    requireMetal();
    const warnings = warningsOf(viewOf(gpu(), dir(), 'doc-435-used', 'crate', putFile(dir(), bytes), CRATE), 'the used-alone view');
    expect(warnings.filter((w) => w.what === MADE_UP).map((w) => ({ item: w.item, material: w.material })), `one warning names the item crate and material 0: ${JSON.stringify(warnings)}`).toEqual([{ item: 'crate', material: 0 }]);
  }, TIMEOUT);

  it(`${AC[2]} a planted importer that warns and admits the required case fails the asset.import check, naming the extension`, () => {
    const bytes = madeUpExtensionGlb(true);
    const entry = probeOne(gpu(), dir(), bytes, 'the required case under admits_required_extension', 'admits_required_extension');
    expect(entry['code'], `the planted importer admits the required case: ${shown(entry)}`).toBeUndefined();
    expect(entry['errors'], 'the planted importer reports no error, only a warning').toEqual([]);
    failsNaming(assetHolds(bytes, entry), [MADE_UP], 'the asset.import check of an admitted required extension');
  }, TIMEOUT);
});
