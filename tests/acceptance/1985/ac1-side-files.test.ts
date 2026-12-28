import { describe, expect, it } from 'vitest';
import { png, texturedQuadGltf, withOneByteChanged } from './fixtures.ts';
import { images, readGlb } from './gltf.ts';
import { AC1, DECODE, TIMEOUT, convertIn, heldOrBlocked, openWorld, output, sha256, show, stored, storedGlbs, type World } from './helpers.ts';

const OUTSIDE = png(2, 2, 'outside-v1');
const HOSTS = Buffer.from('127.0.0.1 stand-in for a file outside the folder\n');
const PANEL = png(4, 4, 'panel-v1');
const PANEL_CHANGED = withOneByteChanged(PANEL, 'panel-v1');
const LEAVING = [
  { gltf: 'parent.gltf', uri: '../outside.png', side: 'outside.png' },
  { gltf: 'absolute.gltf', uri: '/tmp/outside.png', side: 'outside.png' },
  { gltf: 'hosts.gltf', uri: 'file:///etc/hosts', side: 'hosts' },
];

let opened: Promise<World> | undefined;
function world(): Promise<World> {
  opened ??= openWorld([
    ...LEAVING.map((l) => ({ name: l.gltf, bytes: texturedQuadGltf(l.uri) })),
    { name: 'outside.png', bytes: OUTSIDE },
    { name: 'hosts', bytes: HOSTS },
    { name: 'panel.gltf', bytes: texturedQuadGltf('textures/panel.png') },
    { name: 'panel.png', bytes: PANEL },
    { name: 'panel-changed.png', bytes: PANEL_CHANGED },
  ]);
  return opened;
}

describe(`${AC1} side files stay inside the input's folder and enter the job's key by hash`, () => {
  it(`${AC1} a .gltf whose image URI is ../outside.png, one whose URI is absolute and one whose URI is file:///etc/hosts each fail the convert naming the URI, write no asset and send the converter nothing named by that URI`, async () => {
    const w = await world();
    heldOrBlocked(w, DECODE.tool);
    for (const l of LEAVING) {
      const before = storedGlbs(w);
      const calls = w.proxy.calls.length;
      const ran = await convertIn(w, DECODE.tool, { from: 'gltf', to: 'glb', side: [l.uri] }, l.gltf, [l.side]);
      expect(['failed', 'refused'], `the convert of ${l.gltf}, whose image URI is ${l.uri}, fails: ${ran.text.slice(0, 1500)}`).toContain(ran.value.status);
      expect(String(ran.value.reason ?? ''), `the failure of ${l.gltf} names the URI ${l.uri}`).toContain(l.uri);
      expect(output(ran, 'mesh').sha256, `the failed convert of ${l.gltf} answers no mesh: ${show(ran.value.outputs)}`).toBeUndefined();
      expect(storedGlbs(w), `the failed convert of ${l.gltf} writes no .glb into the evidence store`).toEqual(before);
      const sent = w.proxy.calls.slice(calls).filter((c) => (Array.isArray(c.params.side) ? c.params.side : []).includes(l.uri));
      expect(sent.map((c) => c.path), `no converter was sent a side file named ${l.uri}, so nothing outside the input's folder was opened`).toEqual([]);
    }
  }, TIMEOUT);

  it(`${AC1} a .gltf with an in-folder texture converts, and changing one byte of that texture changes the job key and converts afresh to an asset holding the changed texture`, async () => {
    const w = await world();
    heldOrBlocked(w, DECODE.tool);
    const params = { from: 'gltf', to: 'glb', side: ['textures/panel.png'] };
    const first = await convertIn(w, DECODE.tool, params, 'panel.gltf', ['panel.png']);
    expect(first.value.status, `the convert of panel.gltf with textures/panel.png is done: ${first.text.slice(0, 1500)}`).toBe('done');
    const firstGlb = stored(w, output(first, 'mesh').sha256);
    expect(firstGlb && images(readGlb(firstGlb)).some((b) => b.equals(PANEL)), `the converted .glb holds the texture's bytes (${show(first.value.outputs)})`).toBe(true);
    expect(show(first.value.receipt?.inputs, 4000), 'the texture enters the job by its hash').toContain(sha256(PANEL));

    const second = await convertIn(w, DECODE.tool, params, 'panel.gltf', ['panel-changed.png']);
    expect(second.value.status, `the convert with one byte of the texture changed is done: ${second.text.slice(0, 1500)}`).toBe('done');
    expect(second.value.receipt?.key, `one changed byte of the texture changes the job key (${show(first.value.receipt?.key)} then ${show(second.value.receipt?.key)})`).not.toBe(first.value.receipt?.key);
    expect(second.value.receipt?.cache, 'the convert after the byte change is no cache hit').toBe('miss');
    expect(show(second.value.receipt?.inputs, 4000), 'the changed texture enters the job by its hash').toContain(sha256(PANEL_CHANGED));
    const secondGlb = stored(w, output(second, 'mesh').sha256);
    const held = secondGlb ? images(readGlb(secondGlb)) : [];
    expect(held.some((b) => b.equals(PANEL_CHANGED)), 'the asset after the byte change holds the changed texture').toBe(true);
    expect(held.some((b) => b.equals(PANEL)), 'the asset after the byte change no longer holds the first texture').toBe(false);
  }, TIMEOUT);
});
