const n = (dflt?: number, unit?: string) => ({ type: 'number', ...(dflt === undefined ? {} : { default: dflt }), ...(unit ? { unit } : {}) });
const steps = { type: 'integer', default: 1, unit: 'steps' };
const regions = { type: 'string[]', required: true };
const jitter = { type: 'integer', default: 0, unit: 'steps' };
const switches = { type: 'integer', default: 'units' };
const self = { type: 'integer | name', default: 0 };
const axis = { type: '{action, rate: deg/s}' };

export const PARAMS = {
  bots: {
    legal: { pick: { type: 'string', enum: ['seeded', 'greedy'], default: 'seeded' }, every: steps },
    explorer: { every: steps },
    descender: { action: { type: 'string', required: true }, every: steps },
    jumper: { to: regions, every: steps, switches, 'skill.jitter': jitter, near: n(8, 'm'), wait: n(4, 's'), 'budget.copies': { type: 'integer', default: 400 } },
    walker: { to: { type: '(string | {drive: {body, line: curve@1, until: string}})[]', required: true }, every: steps, max_turn: n(30, '°'), switches, 'skill.jitter': jitter },
    roamer: {
      cell_m: { ...n(undefined, 'm'), required: true }, band_m: { ...n(undefined, 'm'), required: true }, kill_y: { ...n(undefined, 'm'), required: true },
      bounds: { type: '{min: vec3, max: vec3}', required: true }, track: { type: 'string[]' }, round_steps: { type: 'integer', default: 60, unit: 'steps' },
      trap_rounds: { type: 'integer', default: 8 }, report: { type: 'string[]', enum: ['trapped', 'unreached'] },
    },
    fighter: {
      to: regions, reaction: n(0.3, 's'), error: n(2, '°'), max_turn: n(30, '°'), fire_cone: n(2, '°'), cadence: n(0.1, 's'), fov: n(90, '°'), range: n(50, 'm'),
    },
    driver: { line: { type: 'curve@1', required: true }, look_ahead: n(6, 'm'), grip_use: { type: 'number', default: 0.8, range: [0, 1] }, wander: n(0, 'm') },
    pilot: { line: { type: 'curve@1', required: true }, look_ahead: n(12, 'm'), turn_use: { type: 'number', default: 0.8, range: [0, 1] }, wander: n(0, 'm') },
    playmaker: { side: { type: 'integer', required: true }, reaction: n(0.25, 's'), pass_error: n(3, '°'), shot_range: n(25, 'm'), max_turn: n(30, '°') },
    model: { provider: { type: 'name@version', required: true }, every: { ...steps, default: 15 }, sees: { type: 'string', enum: ['values', 'frame'], default: 'values' }, 'budget.calls': { type: 'integer' }, 'budget.tokens': { type: 'integer' } },
  },
  goals: { every: { every: { type: '{region: string, unit: integer}[]', required: true, max: 8 } }, gates: { gates: regions, laps: { type: 'integer', default: 1 }, unit: { type: 'integer', default: 'self' } } },
  bands: { laps: { type: '{goal: {best: [s, s], share: [min, max]}}' }, 'race.field': { type: '{laps: integer = 1, spread: [s, s], share: [min, max]}' } },
  play: {
    space: {
      'units.pos': { type: 'name', required: true }, 'units.yaw': { type: 'name' }, 'units.pitch': { type: 'name' }, 'units.alive': { type: 'name' },
      'units.side': { type: 'name' }, 'units.hp': { type: 'name' }, 'units.self': self, switch: { type: 'action' },
      nav: { type: 'asset', required: true }, regions: { type: '{name: {min: vec3, max: vec3}}' }, move: { type: 'action', required: true },
      turn: { type: 'action', required: true }, rate: { ...n(undefined, '°/unit'), required: true },
      'links.jump': { type: 'string' }, 'links.wall': { type: 'string' }, 'links.open': { type: 'name' },
      'combat.fire': { type: 'action' }, 'combat.sight.shapes': { type: 'asset' }, 'combat.sight.eye': n(1.6, 'm'), 'combat.sight.centre': n(0.9, 'm'),
      'ride.seated': { type: 'name' }, 'ride.vehicles': { type: 'body[]', max: 16 }, 'ride.at': { type: 'name' }, 'ride.board': { type: 'action' },
      'ride.leave': { type: 'action' }, 'ride.throttle': { type: 'action' }, 'ride.brake': { type: 'action' }, 'ride.steer': { type: 'action' },
      'ride.steer_full': n(undefined, '°'),
    },
    vehicle: {
      'units.pos': { type: 'name', required: true }, 'units.yaw': { type: 'name' }, 'units.speed': { type: 'name' }, 'units.alive': { type: 'name' },
      'units.self': { type: 'integer', default: 0 }, body: { type: 'body', required: true }, regions: { type: '{name: {min: vec3, max: vec3}}' },
      throttle: { type: 'action', required: true }, brake: { type: 'action', required: true }, steer: { type: 'action', required: true },
      steer_full: { ...n(undefined, '°'), required: true }, reset: { type: 'action' },
    },
    craft: {
      'units.pos': { type: 'name', required: true }, 'units.rot': { type: 'name', required: true }, 'units.speed': { type: 'name', required: true },
      'units.alive': { type: 'name' }, 'units.self': { type: 'integer', default: 0 }, regions: { type: '{name: {min: vec3, max: vec3}}' },
      throttle: { type: 'action', required: true }, brake: { type: 'action' }, yaw: axis, pitch: axis, roll: axis,
      turn_accel: { ...n(undefined, 'm/s²'), required: true },
    },
    team: {
      'units.pos': { type: 'name', required: true }, 'units.side': { type: 'name', required: true }, 'units.alive': { type: 'name', required: true },
      controlled: { type: 'name', required: true }, 'ball.pos': { type: 'name', required: true }, 'ball.vel': { type: 'name', required: true },
      'ball.holder': { type: 'name', required: true }, pitch: { type: '{min: vec3, max: vec3}', required: true }, goals: { type: '{side: {min: vec3, max: vec3}}', required: true },
      score: { type: 'name', required: true }, call: { type: 'name', required: true }, move: { type: 'action', required: true }, pass: { type: 'action', required: true },
      shoot: { type: 'action', required: true }, tackle: { type: 'action', required: true }, switch: { type: 'action', required: true },
    },
  },
};
