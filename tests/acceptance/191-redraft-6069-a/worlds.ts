import { finite, isObject, show, type JsonObject, type JsonValue } from './helpers.ts';

export type Gravity = 'down' | 'zero' | 'either' | 'level';

export interface Rule {
  issue: string;
  match: RegExp;
  gravity: Gravity;
  rate: number;
  substeps: number;
}

const G = 9.81;
const kit = (issue: string, match: RegExp, gravity: Gravity = 'down', substeps = 4, rate = 120): Rule => ({ issue, match, gravity, rate, substeps });

export const RULES: Rule[] = [
  kit('#4233', /^small_stack_beside_friction_static$/, 'down', 4, 480),
  kit('#4232', /^small_stack_beside_contact_pairs$/, 'down', 4, 480),
  kit('#2308', /^small_/, 'down', 4, 480),
  kit('#1931', /^inverse_square_orbit$/, 'either', 1),
  kit('#1931', /^lennard_jones_rest$/, 'either', 1),
  kit('#1931', /^magnetic_gyration$/, 'either'),
  kit('#6008', /^curl$/, 'either'),
  kit('#6008', /^float$/, 'down'),
  kit('#2310', /^articulated\/swing$/, 'level'),
  kit('#2310', /^articulated\/(loaded_chain|pendulum_period|hinge_limit|hinge_motor)$/),
  kit('#4352', /^(articulated\/)?frames\/hinge$/, 'zero'),
  kit('#4352', /^frames\/slider$/, 'zero'),
  kit('#4352', /^(articulated\/)?frames\//, 'either'),
  kit('#4355', /^tilted_cross_coupling$/, 'either'),
  kit('#4292', /^stall_motor_/, 'zero'),
  kit('#4292', /^stall_lift_/),
  kit('#4356', /^spin_up$/, 'zero'),
  kit('#4356', /^hinge_speed_crossing$/, 'either'),
  kit('#4356', /^(articulated\/)?(rolling_without_slipping|hinge_motor_speed|slider_motor_speed)$/),
  kit('#2242', /^spin_(long_axis|tumble_size|tumble_turn)$/, 'either'),
  kit('#2242', /^(roll_sphere|roll_cylinder|roll_hoop_inertia|sensor_rest)$/),
  kit('#1786', /^(spring_to_point|balloon_volume)$/, 'either'),
  kit('#1786', /^(rope_sag|linear_drag|buoyancy|soft_volume|tear)$/),
  kit('#191', /^sensor\//, 'either'),
  kit('#2243', /^character\/(head_on|into_standing)$/),
  kit('#924', /^character\/(carry|rise|leave)$/),
  kit('#182', /^character\//),
  kit('#2306', /^vehicle_(weight|beam|slab|platform)$/),
  kit('#2307', /^vehicle_(slope|weak_brake|sleeping_drive)$/),
  kit('#251', /^vehicle_/),
  kit('#2240', /^(box_slope_|bar_period)/),
  kit('#2241', /^belt_/),
  kit('#2317', /^turntable$/),
  kit('#2309', /^resting_stack$/),
  kit('#5917', /^coupled\//),
  kit('#4233', /^friction_static_/),
  kit('#4232', /^contact_pair_/),
  kit('#4234', /^contact_force\//),
  kit('#4294', /^(articulated\/)?contact_friction\//),
  kit('#2238', /^seam_/),
  kit('#191', /^(free_fall|projectile_range|pendulum_period|bounce_\w+|slide_\w+|slope_hold|slope_slide|hinge_limit|slider_limit|hinge_motor|first_contact_time|first_contact_speed|sensor_entry|sleep|sleep_off|queries|ccd_wall|test_capped)$/),
];

export const KIT_WORLD: Rule = kit('#191 (the design: Physics: behavior kit, "Fixtures, with g = 9.81 m/s² at 120 Hz and 4 substeps")', /.*/);

export const ruleFor = (name: string): Rule => RULES.find((r) => r.match.test(name)) ?? KIT_WORLD;

const DOWN = [0, -G, 0];
const ZERO = [0, 0, 0];
const same = (a: number[], b: number[]): boolean => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]!) <= 1e-9);

function gravityOk(g: number[], want: Gravity): boolean {
  if (want === 'down') return same(g, DOWN);
  if (want === 'zero') return same(g, ZERO);
  if (want === 'either') return same(g, DOWN) || same(g, ZERO);
  return g.length === 3 && Math.abs(g[1]!) <= 1e-9 && Math.abs(Math.hypot(g[0]!, g[2]!) - G) <= 1e-9;
}

const SAYS: Record<Gravity, string> = {
  down: '(0, −9.81, 0)',
  zero: '(0, 0, 0)',
  either: '(0, −9.81, 0), or (0, 0, 0) since its bodies feel none',
  level: '9.81 m/s² square to the hanging chain, along x or z',
};

function readNumbers(v: JsonValue | undefined): number[] | undefined {
  return Array.isArray(v) && v.every(finite) ? (v as number[]) : undefined;
}

export function worldFailures(fixtures: JsonObject[]): string[] {
  const out: string[] = [];
  for (const f of fixtures) {
    const name = String(f['name']);
    const rule = ruleFor(name);
    const w = f['world'];
    if (!isObject(w)) {
      out.push(`${name} (${rule.issue}): its world is not a document: ${show(w)}`);
      continue;
    }
    const gravity = w['gravity'] === undefined ? DOWN : readNumbers(w['gravity']);
    const rate = w['step_rate'] === undefined ? 120 : w['step_rate'];
    const substeps = w['substeps'] === undefined ? 4 : w['substeps'];
    const why: string[] = [];
    if (!gravity || !gravityOk(gravity, rule.gravity)) why.push(`gravity is ${show(w['gravity'])}, not ${SAYS[rule.gravity]}`);
    if (rate !== rule.rate) why.push(`step_rate is ${show(rate)}, not ${rule.rate} Hz`);
    if (substeps !== rule.substeps) why.push(`substeps is ${show(substeps)}, not ${rule.substeps}`);
    if (w['dimensions'] !== undefined && w['dimensions'] !== 3) why.push(`dimensions is ${show(w['dimensions'])}, not 3`);
    if (why.length > 0) out.push(`${name}, held to the world ${rule.issue} sets: ${why.join('; ')}`);
  }
  return out;
}
