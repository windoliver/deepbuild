export const G = 9.81;

export type Gravity = 'down' | 'off' | 'size';

export interface Held {
  issue: number;
  names: string[];
  gravity: Gravity;
  rate: number;
  substeps: number | null;
  says: string;
}

const KIT = 'Fixtures, with g = 9.81 m/s² at 120 Hz and 4 substeps';
const at = (issue: number, names: string[], says: string, gravity: Gravity = 'down', rate = 120, substeps: number | null = 4): Held =>
  ({ issue, names, gravity, rate, substeps, says });

export const OWN = [
  'free_fall', 'projectile_range', 'pendulum_period',
  'bounce_max', 'bounce_min', 'bounce_average', 'bounce_geometric', 'bounce_multiply',
  'slide_geometric', 'slide_average', 'slide_min', 'slide_max', 'slide_multiply',
  'slope_hold', 'slope_slide', 'hinge_limit', 'slider_limit', 'hinge_motor',
  'first_contact_time', 'first_contact_speed', 'sensor_entry', 'sleep', 'sleep_off',
  'queries', 'ccd_wall',
];
export const CELLS = ['static', 'kinematic', 'dynamic'].flatMap((s) =>
  ['dynamic', 'kinematic', 'character', 'placed', 'inside'].map((c) => `sensor/${s}/${c}`));

const grips = ['hold_30', 'hold_5', 'share_5', 'hold_10', 'share_10', 'hold_20', 'share_20', 'slide_30', 'slide_share',
  'stack_slope', 'stack_upper', 'slope_stack', 'asleep', 'falling', 'untouched'].map((n) => `contact_friction/${n}`);
const scales = ['stack_floor', 'stack_upper', 'floor_stack', 'slope', 'rising', 'risen', 'asleep', 'falling', 'untouched']
  .map((n) => `contact_force/${n}`);

export const HELD: Held[] = [
  at(191, OWN, `#191: "${KIT}"`),
  at(191, CELLS, '#191: "The sensor matrix at 120 Hz", under "' + KIT + '"'),
  at(2309, ['resting_stack'], '#2309: "Five 1 m cubes stacked at 120 Hz and 4 substeps"'),
  at(2241, ['belt_level', 'belt_turned', 'belt_reversed', 'belt_tilted'], `#2241 sets no world; the design lists belts under "${KIT}"`),
  at(2308, ['small_stack', 'small_bounce', 'small_slide', 'small_edge', 'small_dominoes'], '#2308: "In a new fixture at `step_rate: 480`, 4 substeps"', 'down', 480, 4),
  at(4233, ['small_stack_beside_friction_static'], '#4233: "stacked at `step_rate: 480`, `contact_hz: 240` and `length_unit: 0.01` (#2308)"', 'down', 480, 4),
  at(4233, ['friction_static_rest', 'friction_static_launch', 'friction_static_slope_30', 'friction_static_slope_33'], '#4233: "In a new fixture at 120 Hz and 4 substeps"'),
  at(4232, ['small_stack_beside_contact_pairs'], '#4232: "stacked at `step_rate: 480`, `contact_hz: 240` and `length_unit: 0.01` (#2308)"', 'down', 480, 4),
  at(4232, ['contact_pair_slide_a_f', 'contact_pair_slide_b_f', 'contact_pair_slide_c_f', 'contact_pair_bounce_a_f', 'contact_pair_no_bounce_a_f'], '#4232: "In a new fixture at 120 Hz and 4 substeps"'),
  at(2317, ['turntable'], '#2317: "In a new fixture at 120 Hz and 4 substeps"'),
  at(2242, ['roll_sphere', 'roll_cylinder', 'roll_hoop_inertia', 'sensor_rest'], `#2242 sets no world for these; the kit's, "${KIT}"`),
  at(2242, ['spin_long_axis', 'spin_tumble_size', 'spin_tumble_turn'], '#2242: "Free spin: with gravity_scale 0 and no damping"', 'off'),
  at(182, ['character/slope', 'character/step', 'character/snap', 'character/jump', 'character/grounded_0.04', 'character/grounded_0.07',
    'character/sliding_30', 'character/sliding_50'], '#182: "at 120 Hz", "with gravity 9.81 m/s²"; substeps from #191\'s kit'),
  at(2243, ['character/head_on', 'character/into_standing'], '#2243: "In a new fixture at 120 Hz"; gravity and substeps from #191\'s kit'),
  at(924, ['character/carry', 'character/rise', 'character/leave'], '#924: "at 120 Hz", "√(2 × 9.81 × 1)"; substeps from #191\'s kit'),
  at(251, ['vehicle_sag', 'vehicle_brake', 'vehicle_drive', 'vehicle_turn', 'vehicle_contacts'], '#251: "set down on level ground at 120 Hz"; the rest from #191\'s kit'),
  at(2306, ['vehicle_weight', 'vehicle_beam', 'vehicle_slab', 'vehicle_platform'], '#2306: "In a new fixture at 120 Hz and 4 substeps"'),
  at(2307, ['vehicle_slope', 'vehicle_weak_brake', 'vehicle_sleeping_drive'], '#2307: "In a new fixture at 120 Hz and 4 substeps with sleep off"'),
  at(2240, ['box_slope_20', 'box_slope_33', 'box_slope_33_centre', 'box_slope_45_centre', 'bar_period', 'bar_period_centre'], `#2240 sets no world; the design lists centre of mass under "${KIT}"`),
  at(4355, ['tilted_cross_coupling'], '#4355: "(120 Hz, zero gravity)"', 'off'),
  at(2310, ['articulated/loaded_chain'], '#2310: "In a new fixture at 120 Hz and 4 substeps"'),
  at(2310, ['articulated/swing'], '#2310: "gravity turned square to it", √(2 × 9.81 × 1.05)', 'size'),
  at(2310, ['articulated/pendulum_period', 'articulated/hinge_limit', 'articulated/hinge_motor'], '#2310: "On articulated joints the kit\'s fixtures hold as they do on separate ones"'),
  at(5917, ['coupled/pulley_2_1', 'coupled/pulley_5_1', 'coupled/pulley_20_1', 'coupled/gear_pair_2_1', 'coupled/rack_pinion'], '#5917: "at 120 Hz and 4 substeps"'),
  at(4352, ['frames/hinge', 'frames/slider', 'articulated/frames/hinge', 'articulated/frames/slider', 'articulated/frames/robot'], `#4352 gives its kit fixtures no world; the kit's, "${KIT}"`),
  at(1931, ['inverse_square_orbit'], '#1931: "at 120 Hz and 1 substep", "at 120 Hz with gravity_scale 0"', 'off', 120, 1),
  at(1931, ['magnetic_gyration'], '#1931: "at 120 Hz with gravity_scale 0"; only the two laws that depend on position "require one substep"', 'off', 120, 4),
  at(1931, ['lennard_jones_rest'], '#1931: "at 120 Hz with gravity_scale 0", "the two laws that depend on position require one substep"', 'off', 120, 1),
  at(6008, ['curl'], '#6008: "at 120 Hz and 4 substeps", "gravity_scale 0"', 'off'),
  at(6008, ['float'], '#6008: "at 120 Hz and 4 substeps", "With gravity on"'),
  at(4234, scales, '#4234: "In a new fixture at 120 Hz and 4 substeps"'),
  at(4294, [...grips, 'articulated/contact_friction/linked'], '#4294: "In a new fixture at 120 Hz and 4 substeps"'),
  at(4356, ['spin_up', 'hinge_speed_crossing'], '#4356 sets no world; the design: "with no gravity", "that ball on a hinge through its centre, turned the same way"', 'off'),
  at(4356, ['rolling_without_slipping', 'hinge_motor_speed', 'slider_motor_speed', 'articulated/hinge_motor_speed', 'articulated/slider_motor_speed'],
    `#4356 sets no world for these; the kit's, "${KIT}"`),
  at(4292, ['stall_motor_spin_up', 'stall_motor_no_load', 'stall_motor_heavy_spin_up', 'stall_motor_heavy_no_load'], '#4292: "With no gravity"', 'off'),
  at(4292, ['stall_lift_1kg', 'stall_lift_2kg', 'stall_lift_3kg'], '#4292: "2 × (1 − m g ÷ 40)", rate and substeps from #191\'s kit'),
  at(1786, ['rope_sag'], '#1786: the rope "at high stretch stiffness", no substeps named; rate and g from #191\'s list it brings forward', 'down', 120, null),
  at(1786, ['spring_to_point'], '#1786: "with gravity_scale 0", no substeps named; the rate from #191\'s list', 'off', 120, null),
  at(1786, ['balloon_volume'], '#1786: "Balloon: radius 0.5 m, `inflate: 1.2`, gravity_scale 0"', 'off'),
  at(1786, ['linear_drag', 'buoyancy', 'soft_volume', 'tear'], `#1786 names no rate, gravity or substeps; #191's list it brings forward, "${KIT}"`),
  at(2238, ['seam_slide_tiles', 'seam_slide_mesh', 'seam_slide_heightfield', 'seam_raised_tile'], '#2238: "In a new fixture at 120 Hz and 4 substeps"'),
];

export const OPTIONAL = new Set(['ccd/bounce_min']);
HELD.push(at(4238, ['ccd/bounce_min'], '#4238: "the kit\'s worlds run at 120 Hz and 4 substeps"; not "substeps other than 4"'));

export function heldOf(name: string): Held | undefined {
  return HELD.find((h) => h.names.includes(name));
}
