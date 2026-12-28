import { FRAME, film, rect } from './lib.mjs';

export const KINDS = ['child_of', 'follow_path', 'look_at', 'copy', 'limit', 'reach2', 'follow_tip', 'distance', 'spring_chain', 'rest_on'];
export const FRAMES = 100;

const pingMoves = () => ({
  px: { target: 'items/ping/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: 40, interp: 'linear' }, k1: { t: '1s', value: 260, interp: 'linear' }, k2: { t: '2s', value: 120, interp: 'linear' } } },
  py: { target: 'items/ping/at/pos/1', type: 'f32', keys: { k0: { t: '0s', value: 60, interp: 'linear' }, k1: { t: '1.5s', value: 220, interp: 'linear' }, k2: { t: '2s', value: 90, interp: 'linear' } } },
});

const chain = (prefix, x, y) => [
  rect(`${prefix}1`, x, y),
  { ...rect(`${prefix}2`, 60, 0), parent: `${prefix}1` },
  { ...rect(`${prefix}3`, 40, 0), parent: `${prefix}2` },
];

const constraintOf = (kind, owner, prefix) => ({
  child_of: { owner, kind, parent: 'ping' },
  follow_path: { owner, kind, path: [[0, 0], [120, 0], [120, 90]], fraction: 0.4, orient: true },
  look_at: { owner, kind, target: 'ping', axis: [1, 0, 0] },
  copy: { owner, kind, what: 'location', target: 'ping' },
  limit: { owner: 'ping', kind, what: 'location', bounds: [[80, 200], null, null] },
  reach2: { owner: `${prefix}1`, kind, chain: [`${prefix}1`, `${prefix}2`, `${prefix}3`], target: 'ping', bend: 1, stretch: 'cartoon' },
  follow_tip: { owner, kind, item: 'ping', offset: [4, 0], rotate: true },
  distance: { owner, kind, target: 'ping', min: 20, max: 60 },
  spring_chain: { owner: `${prefix}1`, kind, bones: [`${prefix}1`, `${prefix}2`, `${prefix}3`] },
  rest_on: { owner, kind, ground: 300, bottom: 4, max_drop: 400 },
}[kind]);

const itemsFor = (kind, owner, prefix) => (kind === 'reach2' || kind === 'spring_chain' ? chain(prefix, 150, 140) : kind === 'limit' ? [] : [rect(owner, 150, 150)]);

export function oneKind(kind) {
  return film(`kind-${kind}`, [rect('ping', 40, 60), ...itemsFor(kind, 'pong', 'arm')], { channels: pingMoves(), constraints: { c: constraintOf(kind, 'pong', 'arm') } }, '3s');
}

export function everyKind() {
  const items = [rect('ping', 40, 60)];
  const constraints = {};
  for (const kind of KINDS) {
    items.push(...itemsFor(kind, `own_${kind}`, `chain_${kind}_`));
    constraints[kind] = constraintOf(kind, `own_${kind}`, `chain_${kind}_`);
  }
  return film('every-kind', items, { channels: pingMoves(), constraints }, '3s');
}

export const request = () => ({
  frames: FRAMES, step: FRAME,
  docs: [{ name: 'every kind', doc: everyKind() }, ...KINDS.map((kind) => ({ name: kind, doc: oneKind(kind) }))],
});

export function allocating(results) {
  const refused = results.filter((r) => r.refused);
  const counted = results.filter((r) => Number.isInteger(r.allocations));
  const over = counted.filter((r) => r.allocations > 0).map((r) => `${r.name}: ${r.allocations} allocations over ${r.frames} frames after the first`);
  return { refused: refused.map((r) => `${r.name}: refused ${r.refused} at ${r.path}`), over, counted: counted.length };
}
