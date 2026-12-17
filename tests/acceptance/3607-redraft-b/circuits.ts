import { entry, index, type Fix, type Part } from '../3604/circuits.ts';

export { index, type Fix };

export const ITEM = 'power';
export const RATE = 100;
export const LAMP_ON_AT = 20;
export const PLUG_AT = 20;

const mains: Part = { id: 'mains', kind: 'source_ac', from: 'live', to: 'neutral', v_rms: 230, f: 50 };
const load = (id: string, from: string, to: string, watts: number): Part => ({ id, kind: 'load', from, to, p_rated: watts, v_rated: 230 });
const breaker = (id: string, from: string, to: string, rating: number, curve: 'B' | 'D'): Part => ({ id, kind: 'breaker', from, to, rating, curve, reset_by: 'reset' });

export const LAMP: Fix = {
  item: ITEM, rate: RATE, inputs: ['sw'], steps: 40,
  circuit: {
    nodes: ['neutral', 'live', 'lamp_in'],
    parts: [mains, { id: 'sw', kind: 'switch', from: 'live', to: 'lamp_in', closed_by: 'sw' }, load('lamp', 'lamp_in', 'neutral', 60)],
  },
  track: [entry('sw', 0, RATE, 0, 1), entry('sw', LAMP_ON_AT, RATE, 1, 2)],
};

export const BOARD: Fix = {
  item: ITEM, rate: RATE, inputs: ['main_sw', 'plug', 'reset', 'test'], steps: 100,
  circuit: {
    nodes: ['neutral', 'live', 'main_out', 'l_bus', 'n_bus', 'lights_in', 'sockets_in', 'heater_in', 'bell_in'],
    parts: [
      mains,
      { id: 'main', kind: 'switch', from: 'live', to: 'main_out', closed_by: 'main_sw' },
      { id: 'rcd', kind: 'rcd', live: ['main_out', 'l_bus'], neutral: ['neutral', 'n_bus'], rating: 0.03, test_by: 'test', reset_by: 'reset' },
      breaker('cb_lights', 'l_bus', 'lights_in', 16, 'B'), load('lights', 'lights_in', 'n_bus', 100),
      breaker('cb_sockets', 'l_bus', 'sockets_in', 16, 'B'),
      { id: 'sockets', kind: 'load', from: 'sockets_in', to: 'n_bus', p_rated: { set_by: 'plug', range: [1, 20_000] }, v_rated: 230 },
      breaker('cb_heater', 'l_bus', 'heater_in', 1, 'D'), load('heater', 'heater_in', 'n_bus', 3220),
      breaker('cb_bell', 'l_bus', 'bell_in', 16, 'B'), load('bell', 'bell_in', 'n_bus', 100),
    ],
  },
  track: [entry('main_sw', 0, RATE, 1, 1), entry('plug', 0, RATE, 100, 2), entry('reset', 0, RATE, 1, 3), entry('plug', PLUG_AT, RATE, 18_400, 4)],
};

export const LAMP_SHAPE = { draws: { lamp: 'lamp' }, values: { mains: 'p', sw: 'v', lamp: 'i_rms' } };
export const BOARD_SHAPE = {
  draws: { lights: 'lamp', sockets: 'socket', heater: 'heater', bell: 'bell' },
  values: { sockets: 'p', heater: 'i_rms' },
};
