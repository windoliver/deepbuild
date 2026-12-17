import { entry, index, type Circuit, type Fix, type Part } from '../3604/circuits.ts';

export { entry, index, type Circuit, type Fix, type Part };

export const RATE = 100;
export const V = 230;

const mains: Part = { id: 'mains', kind: 'source_ac', from: 'live', to: 'neutral', v_rms: V, f: 50 };
const load = (id: string, from: string, to: string, p_rated: Part[string]): Part => ({ id, kind: 'load', from, to, p_rated, v_rated: V });
const breaker = (id: string, from: string, to: string, rating: number, curve: 'B' | 'D'): Part => ({ id, kind: 'breaker', from, to, rating, curve, reset_by: 'reset' });

export const SW_ON = 20;
export const LAMP_CIRCUIT: Circuit = {
  nodes: ['neutral', 'live', 'lamp_in'],
  parts: [mains, { id: 'sw', kind: 'switch', from: 'live', to: 'lamp_in', closed_by: 'sw' }, load('lamp', 'lamp_in', 'neutral', 60)],
};
export const LAMP: Fix = { item: 'power', circuit: LAMP_CIRCUIT, rate: RATE, inputs: ['sw'], track: [entry('sw', SW_ON, RATE, 1, 1)], steps: 40 };
export const LAMP_DRAWS = { lamp: 'lamp' };

export const METERED: Fix = { ...LAMP, circuit: { nodes: LAMP_CIRCUIT.nodes, parts: [...LAMP_CIRCUIT.parts, { id: 'meter', kind: 'meter', on: 'lamp' }] } };
export const METERED_VALUES = { mains: 'p', sw: 'v', lamp: 'i_rms', meter: 'kwh' } as const;
export const UNITS = { i_rms: 'A', p: 'W', v: 'V', kwh: 'kWh' } as const;

export const PLUG_HEAVY = 18_400;
export const BOARD_CIRCUIT: Circuit = {
  nodes: ['neutral', 'live', 'main_out', 'l_bus', 'n_bus', 'to_lights', 'to_sockets', 'to_heater', 'to_bell'],
  parts: [
    mains,
    { id: 'main', kind: 'switch', from: 'live', to: 'main_out', closed_by: 'main_sw' },
    { id: 'rcd', kind: 'rcd', live: ['main_out', 'l_bus'], neutral: ['neutral', 'n_bus'], rating: 0.03, reset_by: 'reset' },
    breaker('cb_lights', 'l_bus', 'to_lights', 16, 'B'), load('lights', 'to_lights', 'n_bus', 100),
    breaker('cb_sockets', 'l_bus', 'to_sockets', 16, 'B'), load('sockets', 'to_sockets', 'n_bus', { set_by: 'plug', range: [1, 20_000] }),
    breaker('cb_heater', 'l_bus', 'to_heater', 1, 'D'), load('heater', 'to_heater', 'n_bus', 3220),
    breaker('cb_bell', 'l_bus', 'to_bell', 16, 'B'), load('bell', 'to_bell', 'n_bus', 100),
  ],
};
export const BOARD: Fix = {
  item: 'power', circuit: BOARD_CIRCUIT, rate: RATE, inputs: ['main_sw', 'plug', 'reset'], steps: 100,
  track: [entry('main_sw', 0, RATE, 1, 1), entry('plug', 0, RATE, 100, 2), entry('reset', 0, RATE, 1, 3), entry('plug', 20, RATE, PLUG_HEAVY, 4)],
};
export const BOARD_DRAWS = { lights: 'lamp', sockets: 'socket', heater: 'heater', bell: 'bell' };
