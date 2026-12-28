import { envelope, fnv1a, probeText, withSeedText } from './helpers.mjs';

export const DRAWN_LOOK = {
  id: 'closed-seed-look',
  ground: { kind: 'paper', params: { role: 'paper' } },
  lines: { nib: { kind: 'brush', width: 4, profile: { breaks: { every: 40, gap: 6 }, seed: 'document' } } },
};
export const PALETTE = { ground: [250, 248, 240], ink: [24, 24, 24], paper: [250, 248, 240] };

export function drawnDocument(id) {
  return envelope(id, {
    items: {
      stroke: {
        id: 'stroke', kind: 'path@1', layer: 'main', name: 'stroke', order: 'a0',
        params: { d: 'M 20 180 C 160 20 320 340 620 180 C 520 300 300 60 40 300', paint: { stroke: { role: 'ink', line: 'nib' } } },
      },
    },
  });
}

export function sceneDocument(id) {
  return envelope(id, {
    camera: 'cam',
    requires: { modules: { scene3d: '^1', effects: '^1' } },
    items: {
      cam: { id: 'cam', kind: 'camera@1', layer: 'main', name: 'Camera', order: 'a0', params: { projection: 'perspective', position: [0, 2, 6], target: [0, 0, 0], fov: 40 } },
      block: { id: 'block', kind: 'mark.box@1', layer: 'main', name: 'Block', order: 'a1', material: 'skin', params: { size: [1, 1, 1] } },
      skin: { id: 'skin', kind: 'material@1', layer: 'main', name: 'Skin', order: 'a2', params: { op: 'glow' } },
      glow: {
        id: 'glow', kind: 'gpu.material@1', layer: 'main', name: 'Glow', order: 'a3',
        params: {
          about: 'Emits red.', origin: 'composed', inputs: {},
          steps: { e: { op: 'const@1', args: { value: [1, 0, 0], type: 'vec3' } } },
          outputs: { emission: 'e' }, determinism: 'canonical', cost: { ns_per_px: 50 },
        },
      },
    },
  });
}

export const STAGGERED = ['a', 'b', 'c', 'd', 'e', 'f'];
const SECOND = 705_600_000;

export function motionDocument(id) {
  const dot = (d) => [d, { id: d, kind: 'circle@1', layer: 'main', name: d, order: `a${STAGGERED.indexOf(d)}`, params: { center: [0, 0], r: 4 } }];
  return envelope(id, {
    items: Object.fromEntries(STAGGERED.map(dot)),
    clips: {
      slide: {
        slots: { target: { type: 'circle@1', required: true } }, span: 'auto',
        channels: { x: { target: 'slot:target/at/pos/0', type: 'f32', keys: { a: { t: '0s', value: 0, interp: 'linear' }, b: { t: '1s', value: 100, interp: 'linear' } } } },
      },
    },
    placements: { p: { clip: 'slide', slots: { target: STAGGERED }, start: '0s', stagger: { lag: '0.1s', order: 'seeded' } } },
  });
}

const seedText = (doc, seed) => (seed === undefined ? JSON.stringify(doc) : withSeedText(doc, seed));

export function drawnBreaks(doc, seed) {
  const text = `{"doc":${seedText(doc, seed)},"look":${JSON.stringify(DRAWN_LOOK)},"palette":${JSON.stringify(PALETTE)}}`;
  return probeText('breaks', text).runs.stroke ?? [];
}

export function sceneSeeds(doc, seed) {
  return probeText('scene3d', `{"doc":${seedText(doc, seed)},"look":{"roles":{}}}`).seeds;
}

export function staggerX(doc, seed) {
  return probeText('stagger', `{"doc":${seedText(doc, seed)},"ids":${JSON.stringify(STAGGERED)},"t":${(SECOND / 10) * 9}}`).x;
}

export const hashOfId = (id) => fnv1a(id);
