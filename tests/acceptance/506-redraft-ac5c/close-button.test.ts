// Asserts #506.f7b7c9cf's last clause through `deep-show run`: in a 3D room, a card frame with a title, an image and a
// close button, anchored to the lamp's top, draws over the room; one Tab puts the scope's focus on the close button,
// the card's only control; Enter then closes the card, so the panel's view equals the same room drawn without the card
// within one code value. Fails a program whose Tab skips the close button, whose Enter on it leaves the card or any of
// its parts drawn, or that never draws the card.
import { expect, it } from 'vitest';
import {
  SESSION, TIMEOUT, brief, encodeRgbPng, expectPresented, obj, pixelsDifferingBeyond, putEvidence, runShow, scenarioOf,
  useDeepShow, useFolder, viewedImage, type JsonObject,
} from './helpers.ts';

const ID = '#506.f7b7c9cf';
const show = useDeepShow();
const folder = useFolder();

const SIZE: [number, number] = [800, 450];
const DOC = '01JB506C000000000000000001';
const REF = '01JB506C000000000000000002';
const LAMP_AT: [number, number, number] = [0.8, 0.7, -1.0];
const LAMP_TOP: [number, number, number] = [0, 0.7, 0];
const CARD_BOX: [number, number, number, number] = [0, 0, 240, 160];
const CLOSE = 'close';
const CARD_PARTS = ['card', 'card-frame', 'card-title', 'card-photo', 'card-close'];

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #506 acceptance tests.' };

const box = (id: string, pos: [number, number, number], size: [number, number, number], role: string): JsonObject =>
  ({ id, kind: 'mark.box@1', params: { size, paint: { fill: { role } } }, at: { pos } });

function room(photo: string, withCard: boolean): JsonObject {
  const target: [number, number, number] = [LAMP_AT[0] + LAMP_TOP[0], LAMP_AT[1] + LAMP_TOP[1], LAMP_AT[2] + LAMP_TOP[2]];
  const scene: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', params: { projection: 'perspective', target, orbit: { azimuth: 0, elevation: 12, distance: 6 }, fov: 45 } },
    box('floor', [0, -0.05, 0], [8, 0.1, 6], 'ink'),
    box('wall', [0, 1.5, -2.5], [8, 3, 0.1], 'muted'),
    box('lamp', LAMP_AT, [0.3, 1.4, 0.3], 'accent'),
    box('sofa', [0.4, 0.4, 0.6], [2.0, 0.8, 0.8], 'session_readout'),
  ];
  const card: JsonObject[] = [
    { id: 'card-frame', kind: 'frame@1', params: { box: CARD_BOX, paint: { fill: { role: 'raised' } }, radius: 8, title: 'Reading lamp', role: 'card' }, at: { pos: [0, 0, 0] } },
    { id: 'card-title', kind: 'text@1', parent: 'card-frame', params: { text: 'Reading lamp', font: 'body', size: 16, box: { w: 180, h: 22 } }, at: { pos: [12, 10, 0] } },
    { id: 'card-photo', kind: 'image@1', parent: 'card-frame', params: { asset: photo, box: [12, 40, 160, 108], fit: 'fill', alt: 'The reading lamp' }, at: { pos: [0, 0, 0] } },
    { id: 'card-close', kind: 'rect@1', parent: 'card-frame', params: { box: [204, 8, 28, 28], paint: { fill: { role: 'ink' } } }, at: { pos: [0, 0, 0] } },
    { id: 'card', kind: 'overlay.frame@1', params: { frame: 'card-frame', anchor: { item: 'lamp', point: LAMP_TOP }, offset: [16, -176] } },
  ];
  const items = [...scene, ...(withCard ? card : [])];
  return {
    format: 1, id: withCard ? DOC : REF, profile: 'figure', title: '#506 card over the room', description: 'A lamp in a room with a card anchored to it.',
    size: SIZE, camera: 'cam',
    items: Object.fromEntries(items.map((item, k) => [String(item['id']), { name: String(item['id']), order: `a${String(k).padStart(3, '0')}`, ...item }])),
    requires: { modules: { scene3d: '^1', motion: '^1', input: '^1' } },
    transport: { span: '10s', frame_rate: [60, 1] },
    ...(withCard ? { controls: { [CLOSE]: { kind: 'toggle', class: 'view', label: 'Close', role: 'button', default: true, binds: ['items/card/visible'] } } } : {}),
    assets: { photo: { sha256: photo, license: LICENSE } },
  };
}

const deepShow = (doc: string, document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] });
const key = (k: string): JsonObject => ({ call: 'input', panel: 'main', event: { type: 'key', key: k } });

it(`AC5 ${ID} the card's close button is reached by Tab and closes the card on Enter`, () => {
  const evidence = folder();
  const photo = putEvidence(evidence, encodeRgbPng(48, 32, (x, y) => [40 + x * 4, 200 - y * 5, 90 + ((x + y) % 2) * 60]));
  const replies = runShow(show(), scenarioOf(evidence, { main: [0, 0, ...SIZE], ref: [SIZE[0], 0, ...SIZE] }, { [DOC]: 'main', [REF]: 'ref' }, [
    deepShow(DOC, room(photo, true)),
    deepShow(REF, room(photo, false)),
    { call: 'view', panel: 'main' },
    { call: 'view', panel: 'ref' },
    key('Tab'),
    { call: 'scope', panel: 'main' },
    key('Enter'),
    { call: 'view', panel: 'main' },
  ]), 'the room with the card');
  expectPresented(replies[0]!, 'the room with the card');
  expectPresented(replies[1]!, 'the room without the card');
  const before = viewedImage(evidence, replies[2]!, 'the view before Enter');
  const without = viewedImage(evidence, replies[3]!, 'the view of the room without the card');
  const after = viewedImage(evidence, replies[7]!, 'the view after Enter');

  const drawn = pixelsDifferingBeyond(before, without, 1);
  const cardArea = CARD_BOX[2] * CARD_BOX[3];
  expect.soft(drawn.count, `before Enter the card draws over the room: ${drawn.count} px differ from the room without it, in ${brief(drawn.box)}; the card is ${cardArea} px`).toBeGreaterThanOrEqual(cardArea / 2);

  const focus = obj(obj(replies[5], 'the scope after Tab')['state'], 'the scope after Tab: state')['focus'];
  expect.soft(focus ?? null, `one Tab puts the focus on the close button, the control ${CLOSE}; the Tab reply: ${brief(replies[4], 300)}`).toBe(CLOSE);

  const left = pixelsDifferingBeyond(after, without, 1);
  expect.soft(left.count, `after Enter on the close button no part of the card (${CARD_PARTS.join(', ')}) draws: ${left.count} px differ from the room without the card by more than one code value, in ${brief(left.box)}; Enter appended ${brief(replies[6]!['appended'])} and committed ${brief(replies[6]!['commits'])}`).toBe(0);
}, TIMEOUT);
