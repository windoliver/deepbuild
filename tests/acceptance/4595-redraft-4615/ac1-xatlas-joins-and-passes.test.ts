import { describe, expect, it } from 'vitest';
import { CHECK, PARAMS, UNWRAP, XATLAS, installAndUnwrapTheChestWithXatlas, proof, unwrapCopyWhoseXatlasHalvesTheChestsUvs, type ChestRun } from './helpers.ts';

const said = (r: ChestRun): string => `install exit ${r.install.code} ${JSON.stringify(r.install.stderr.slice(-800))}; unwrap lists ${JSON.stringify(r.tools)}; run reply ${r.outcome.text.slice(0, 1500)}`;

describe(`AC1 The xatlas tool joins unwrap at deep install packages/jobs/unwrap, and the chest passes ${CHECK} at texel_density 256, resolution 1024`, () => {
  it(`deep install packages/jobs/unwrap lists ${XATLAS} for unwrap, and ${XATLAS} unwraps the chest .glb at texel_density 256, resolution 1024 to a done run whose mesh and receipt are stored`, async () => {
    const ran = await installAndUnwrapTheChestWithXatlas(UNWRAP);
    proof('ac1-xatlas.json', { params: PARAMS, tools: ran.tools, reply: ran.outcome.value, stored: ran.stored });
    expect(ran.install.code, said(ran)).toBe(0);
    expect(ran.tools, said(ran)).toContain(XATLAS);
    expect(ran.outcome.value.status, said(ran)).toBe('done');
    expect(ran.stored, said(ran)).toEqual({ mesh: true, receipt: true });
  }, 1_200_000);

  it(`a copy of the plug-in whose ${XATLAS} halves the chest's TEXCOORD_1 joins unwrap and its chest run fails ${CHECK} on texel density`, async () => {
    const ran = await installAndUnwrapTheChestWithXatlas(await unwrapCopyWhoseXatlasHalvesTheChestsUvs());
    proof('ac1-twin-halved-uvs.json', { params: PARAMS, tools: ran.tools, reply: ran.outcome.value, stored: ran.stored });
    expect(ran.install.code, said(ran)).toBe(0);
    expect(ran.tools, said(ran)).toContain(XATLAS);
    expect(ran.outcome.value.status, said(ran)).toBe('failed');
    expect(ran.outcome.value.check, said(ran)).toBe(CHECK);
    expect(String(ran.outcome.value.reason), said(ran)).toMatch(/texel density 128\.\d+ px\/m is more than 10% off 256 px\/m/);
    expect(ran.stored, said(ran)).toEqual({});
  }, 1_200_000);
});
