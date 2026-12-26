import { STANDING_Y, WHEELS, carWorld, type Obj } from './cars.ts';

const rect = (id: string, order: string): Obj => ({
  id, kind: 'rect@1', layer: 'main', order, at: { pos: [0, 0, 0] }, params: { box: [4, 4, 8, 8], paint: { fill: { role: 'ink' } } },
});
export const STANDING_CAR: Obj = {
  format: 1, profile: 'board', title: 'Standing car', description: 'A car that stands on its springs from the first frame.', size: [64, 36],
  transport: { span: '1s', frame_rate: [120, 1] }, seed: 6269, layers: { main: { writer: 'author', title: 'Main', order: 'a0' } },
  items: Object.fromEntries(WHEELS.flatMap((n, i) => [[`hub_${n}`, rect(`hub_${n}`, `a${i + 1}`)], [`touch_${n}`, rect(`touch_${n}`, `b${i + 1}`)]])),
  worlds: { road: carWorld(STANDING_Y, { to: true }) },
};
