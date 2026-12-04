import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, LICENSE, PROCESSES, RENDER_TOOL, TIMEOUT, YOU_PEER, decodePng, docId, proof, putEvidence, runShow, show, showBin, solidPng, tempDir, type Line } from './helpers.ts';

const ORANGE: [number, number, number, number] = [230, 120, 30, 255];
const JOB_KEY = 'a'.repeat(8) + '444'.padEnd(56, '0');
const DOC = docId(8);

function film(still: string): Line {
  return {
    format: 1, id: 'stills', profile: 'film', title: '#444 still', description: 'A render job\'s still shown as an image.', size: [320, 180],
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera cam', order: 'a0', params: { projection: 'orthographic', target: [160, 90, 0], view_width: 320 } },
      back: { id: 'back', kind: 'rect@1', name: 'Back', order: 'a1', params: { box: [0, 0, 320, 180], paint: { fill: { role: 'ground' } } } },
      still: { id: 'still', kind: 'image@1', name: 'Still', order: 'a2', params: { asset: still, box: [96, 42, 128, 96], fit: 'contain', alt: 'The castle wall, path traced' } },
    },
    camera: 'cam', transport: { span: '1s', frame_rate: [24, 1] },
    markers: { s1: { kind: 'section', t: '0s', name: 'Open' } },
    assets: { still: { sha256: still, kind: 'image', license: LICENSE, job: { kind: 'render', tool: RENDER_TOOL, key: JOB_KEY } } },
  };
}

describe(`${AC[8]} an export that names a render job's still as a frame is refused, naming the job, while an item shows the still as an image`, () => {
  it(`${AC[8]} an export whose still is the render job's still is refused naming the job's key, and the same film exports its own still with the render's picture inside the image's box`, async () => {
    const bin = await showBin();
    const evidence = tempDir();
    const out = tempDir();
    const still = putEvidence(evidence, solidPng(64, 48, ORANGE));
    const payload = film(still);
    const replies = runShow(bin, {
      evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } },
      calls: [
        { call: 'deep show', peer: YOU_PEER, doc: DOC, document: payload, include: ['issues'] },
        { call: 'export', doc: DOC, out: join(out, 'as-frame'), range: { still: { asset: still } }, video: { codec: 'png_seq' } },
        { call: 'export', doc: DOC, out: join(out, 'as-image'), range: { still: { marker: 's1' } }, video: { codec: 'png_seq' } },
      ],
    }, 'the film showing a render job\'s still');
    const [shown, asFrame, asImage] = replies as [Line, Line, Line];
    proof('ac8-export.json', { shown, asFrame, asImage });
    expect(shown.outcome, `the film is presented: ${show(shown, 1200)}`).toBe('presented');
    expect(asFrame.outcome, `an export naming the render job's still as its frame: ${show(asFrame, 1200)}`).toBe('refused');
    expect(asFrame.code, `the refusal's code: ${show(asFrame, 1200)}`).toBe('render_still_not_a_frame');
    expect(JSON.stringify(asFrame).includes(JOB_KEY), `the refusal names the render job by its key ${JOB_KEY}: ${show(asFrame, 1200)}`).toBe(true);
    expect(existsSync(join(out, 'as-frame')) && readdirSync(join(out, 'as-frame')).length > 0, 'the refused export wrote no file').toBe(false);
    expect(asImage.outcome, `the film's own still, with the render's still shown as an image: ${show(asImage, 1200)}`).toBe('exported');
    const pngs = existsSync(join(out, 'as-image')) ? readdirSync(join(out, 'as-image')).filter((f) => f.endsWith('.png')) : [];
    expect(pngs.length, 'the export wrote one PNG').toBe(1);
    const frame = decodePng(readFileSync(join(out, 'as-image', pngs[0]!)));
    const at = (Math.floor((90 * frame.height) / 180) * frame.width + Math.floor((160 * frame.width) / 320)) * 4;
    const rgb = [...frame.data.subarray(at, at + 3)];
    expect(rgb.every((v, k) => Math.abs(v - ORANGE[k]!) <= 24), `the exported frame shows the render's still at the image's centre: ${JSON.stringify(rgb)}`).toBe(true);
  }, TIMEOUT);
});
