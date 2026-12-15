import { join } from 'node:path';

export const DOC = '01JB96D0000000000000000732';
export const STAGES = Array.from({ length: 20 }, (_, i) => `s${i + 1}`);
export const THREE_D = ['s7', 's14'];
const STEP = 0.5;

const item = (id, kind, order, params, extra = {}) => ({ id, kind, name: id, order, params, ...extra });
const holds = (target, value) => ({
  target,
  type: 'f32',
  keys: Object.fromEntries(STAGES.map((_, i) => [`k${i}`, { t: `${i * STEP}s`, value: value(i + 1), interp: 'hold' }])),
});

export function piece() {
  const markers = Object.fromEntries(STAGES.map((id, i) => [id, { kind: 'stage', name: `Stop ${String.fromCharCode(65 + i)}`, t: `${i * STEP}s`, notes: `Talk through stop ${String.fromCharCode(65 + i)}.` }]));
  const items = [
    item('cam', 'camera@1', 'a00', { projection: 'perspective', position: [0, 0, 3], target: [0, 0, 0], fov: 40 }),
    item('sky', 'sky@1', 'a01', { top: [0.9, 0.92, 0.95, 1], low: [0.9, 0.92, 0.95, 1], ambient_top: [0.6, 0.6, 0.6], ambient_low: [0.6, 0.6, 0.6] }),
    item('mat', 'material@1', 'a02', { base_color: [0.8, 0.8, 0.8, 1], unlit: true, double_sided: true }),
    item('screen', 'display@1', 'a03', { size: [1.6, 1.0], bezel: 0.04 }, { at: { pos: [0, 20, 0] }, material: 'mat' }),
    item('screen-inset', 'inset@1', 'a04', {
      face: 'screen#screen', size: [1.52, 0.92], px_per_unit: 400, overflow: 'mask',
      content: { ground: { kind: 'rect@1', order: 'a0', params: { box: [0, 0, 608, 368], paint: { fill: { role: 'accent' } } } } },
    }),
    item('card', 'rect@1', 'a05', { box: [0, 760, 360, 200], radius: 24, paint: { fill: { role: 'muted' } } }),
    item('heading', 'text@1', 'a06', { text: 'Field walk', font: 'body', size: 72, weight: 700, box: { w: 900, h: 110 }, autosize: 'none', paint: { fill: { role: 'ink' } } }, { at: { pos: [120, 80, 0] } }),
  ];
  const shown = new Set(THREE_D.map((id) => STAGES.indexOf(id) + 1));
  return {
    format: 1, id: 'deck-732', profile: 'film', title: 'Twenty stages', description: 'A 20-stage piece with two 3D stages, exported as a deck.', size: [1920, 1080], camera: 'cam',
    requires: { modules: { scene3d: '^1', marks2d: '^1', effects: '^1' } }, transport: { span: `${STAGES.length * STEP}s`, frame_rate: [30, 1] }, markers,
    items: Object.fromEntries(items.map((i) => [i.id, i])),
    channels: {
      card_x: holds('items/card/at/pos/0', (k) => 80 + 70 * (k - 1)),
      screen_y: holds('items/screen/at/pos/1', (k) => (shown.has(k) ? 0 : 20)),
    },
  };
}

export function scenario(evidence) {
  const out = join(evidence, 'deck.pptx');
  const peer = { pid: 3002, start: 3_000 };
  const processes = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];
  const calls = [
    { call: 'deep show', peer, doc: DOC, document: piece() },
    { call: 'export', doc: DOC, out, range: 'stages', video: { codec: 'pptx' }, pptx: { slide: [1920, 1080] } },
  ];
  return { out, line: JSON.stringify({ evidence, sessions: {}, processes, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } }, calls }) };
}

export function slideParts(bytes) {
  const names = new Set(bytes.toString('latin1').match(/ppt\/slides\/slide\d+\.xml/g) ?? []);
  return [...names].map((name) => Number(name.match(/\d+/)[0])).sort((a, b) => a - b);
}

export function shapeProblems(answer, bytes) {
  const reply = answer?.replies?.[1];
  if (reply?.outcome !== 'exported') return [`the export wasn't delivered: ${JSON.stringify(reply ?? answer ?? null).slice(0, 2000)}`];
  const problems = [];
  const receipt = reply.receipt ?? {};
  if (receipt.target !== 'pptx') problems.push(`the receipt's target is ${JSON.stringify(receipt.target ?? null)}, not "pptx"`);
  const rows = Array.isArray(receipt.slides) ? receipt.slides : [];
  const order = rows.map((row) => row.stage);
  if (JSON.stringify(order) !== JSON.stringify(STAGES)) problems.push(`the receipt's slides are ${JSON.stringify(order)}, not the 20 stages in order`);
  for (const stage of THREE_D) {
    const row = rows.find((r) => r.stage === stage);
    const pictured = (row?.pictures ?? []).some((p) => (p.items ?? []).some((id) => id === 'screen' || id === 'screen-inset'));
    if (!pictured) problems.push(`stage ${stage}'s slide holds no picture of the 3D display: ${JSON.stringify(row ?? null).slice(0, 600)}`);
  }
  if (!bytes) problems.push('no deck file was written');
  else {
    if (bytes.subarray(0, 4).toString('latin1') !== 'PK\u0003\u0004') problems.push('the deck file is not a zip package');
    const parts = slideParts(bytes);
    if (JSON.stringify(parts) !== JSON.stringify(STAGES.map((_, i) => i + 1))) problems.push(`the deck's slide parts are ${JSON.stringify(parts)}, not slide1 to slide20`);
  }
  return problems;
}
