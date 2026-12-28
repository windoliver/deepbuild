export const SPAN_S = 60;
export const MOVERS = 16;
export const READINGS = 64;
export const DOOR = 'door';
export const MOVE_BY = 400;
export const TURN_DEG = 90;
export const GROW_RATIO = 1.5;

export const moverId = (k) => `m${String(k).padStart(2, '0')}`;

const rect = (id, order, pos) => ({ id, name: id, order, kind: 'rect@1', params: { box: [-20, -20, 40, 40] }, at: { pos } });

const keyed = (target, type, from, to, a, b, extra = {}) => ({
  target, type, ...extra,
  keys: { k0: { t: `${a}s`, value: from, interp: 'linear' }, k1: { t: `${b}s`, value: to, interp: 'hold' } },
});

export function filmDocument() {
  const items = { [DOOR]: rect(DOOR, 'a0', [1800, 540, 0]) };
  const channels = {};
  for (let k = 0; k < MOVERS; k++) {
    const id = moverId(k);
    const y = 60 + 60 * k;
    const [a, b] = [k % 8, SPAN_S - (k % 8)];
    items[id] = rect(id, `b${String(k).padStart(2, '0')}`, [200, y, 0]);
    channels[`walk-${id}`] = keyed(`items/${id}/at/pos`, 'vec3', [200, y, 0], [200 + MOVE_BY, y, 0], a, b);
    channels[`turn-${id}`] = keyed(`items/${id}/at/rot/2`, 'angle', 0, TURN_DEG, a, b, { space: 'absolute' });
    channels[`size-${id}`] = keyed(`items/${id}/at/scale`, 'vec3', [1, 1, 1], [GROW_RATIO, GROW_RATIO, 1], a, b);
  }
  return {
    format: 1, profile: 'film', title: 'Sixteen squares cross a minute',
    description: 'A sixty-second film: sixteen squares each slide right toward a door while they turn a quarter and grow by half.',
    size: [1920, 1080], transport: { frame_rate: '24/1', span: `${SPAN_S}s` }, items, channels,
  };
}

export function motionCheck() {
  const expect = [];
  for (let k = 0; k < MOVERS; k++) {
    const of = moverId(k);
    expect.push(
      { of, moves: { dir: 'right', by: [MOVE_BY - 0.1, MOVE_BY + 0.1] } },
      { of, moves: { toward: DOOR } },
      { of, turns: { dir: 'cw', by: [TURN_DEG - 0.1, TURN_DEG + 0.1] } },
      { of, grows: { by: [GROW_RATIO - 0.01, GROW_RATIO + 0.01] } },
    );
  }
  return { kind: 'film.motion', of: moverId(0), over: ['0s', `${SPAN_S}s`], expect };
}
