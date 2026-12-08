const n = (dflt?: number, unit?: string) => ({ type: 'number', ...(dflt === undefined ? {} : { default: dflt }), ...(unit ? { unit } : {}) });
const steps = { type: 'integer', default: 1, unit: 'steps' };
const regions = { type: 'string[]', required: true };
const jitter = { type: 'integer', default: 0, unit: 'steps' };

export const PARAMS = {
  bots: {
    legal: { pick: { type: 'string', enum: ['seeded', 'greedy'], default: 'seeded' }, every: steps },
    explorer: { every: steps },
    descender: { action: { type: 'string', required: true }, every: steps },
    jumper: { to: regions, every: steps, 'skill.jitter': jitter },
    walker: { to: regions, every: steps, max_turn: n(30, '°'), 'skill.jitter': jitter },
    roamer: {
      cell_m: { ...n(undefined, 'm'), required: true }, band_m: { ...n(undefined, 'm'), required: true }, kill_y: { ...n(undefined, 'm'), required: true },
      bounds: { type: '{min: vec3, max: vec3}', required: true }, track: { type: 'string[]' }, round_steps: { type: 'integer', default: 60, unit: 'steps' },
      trap_rounds: { type: 'integer', default: 8 }, report: { type: 'string[]', enum: ['trapped', 'unreached'] },
    },
    fighter: {
      to: regions, reaction: n(0.3, 's'), error: n(2, '°'), max_turn: n(30, '°'), fire_cone: n(2, '°'), cadence: n(0.1, 's'), fov: n(90, '°'), range: n(50, 'm'),
    },
  },
  play: {
    space: {
      'units.pos': { type: 'name', required: true }, 'units.yaw': { type: 'name' }, 'units.pitch': { type: 'name' }, 'units.alive': { type: 'name' },
      'units.side': { type: 'name' }, 'units.hp': { type: 'name' }, 'units.self': { type: 'integer', default: 0 },
      nav: { type: 'asset', required: true }, regions: { type: '{name: {min: vec3, max: vec3}}' }, move: { type: 'action', required: true },
      turn: { type: 'action', required: true }, rate: { ...n(undefined, '°/unit'), required: true },
      'links.jump': { type: 'string' }, 'links.wall': { type: 'string' }, 'links.open': { type: 'name' },
      'combat.fire': { type: 'action' }, 'combat.sight.shapes': { type: 'asset' }, 'combat.sight.eye': n(1.6, 'm'), 'combat.sight.centre': n(0.9, 'm'),
    },
  },
};
