export type Obj = Record<string, any>;
export type V3 = [number, number, number];
export type WheelName = 'fl' | 'fr' | 'rl' | 'rr';

export const G = 9.81;
export const HZ = 2;
export const REST = 0.3;
export const TRAVEL = 0.2;
export const RADIUS = 0.35;
export const MASS = 1200;
export const RATE = 120;
export const PER_STEP = '120/1';
export const STEPS = 240;
export const CHECKPOINT_EVERY = 60;
export const TOLERANCE = 1e-4;

export const WHEELS: WheelName[] = ['fl', 'fr', 'rl', 'rr'];
export const AT: Record<WheelName, V3> = { fl: [0.7, -0.1, 1.3], fr: [-0.7, -0.1, 1.3], rl: [0.7, -0.1, -1.3], rr: [-0.7, -0.1, -1.3] };

export const SAG = G / (2 * Math.PI * HZ) ** 2;
export const STANDING_Y = RADIUS + REST - SAG - AT.fl[1];
export const AIR_Y = STANDING_Y + 1;

const wheel = (name: WheelName, tyres: boolean): Obj => ({
  at: AT[name], radius: RADIUS, suspension: { rest: REST, travel: TRAVEL, hz: HZ, damping_ratio: 0.3 }, brakes: true,
  ...(name[0] === 'f' ? { steers: true } : { drives: true }),
  ...(tyres ? { tyre: {}, contact_material: 'rubber' } : {}),
});

export function carWorld(y: number, o: { tyres?: boolean; to?: boolean } = {}): Obj {
  const input = (kind: string): Obj => ({ kind, targets: ['car'] });
  const outputs = WHEELS.flatMap((n) => [
    [`hub_${n}`, { from: `car#${n}`, read: 'pose', ...(o.to ? { to: `items/hub_${n}/at` } : {}) }],
    [`touch_${n}`, { from: `car#${n}`, read: 'contact_count', ...(o.to ? { to: `items/touch_${n}/at/pos/0` } : {}) }],
  ]);
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -G, 0], checkpoint: { every: CHECKPOINT_EVERY },
    capacity: { bodies: 8, shapes: 8, joints: 0, contacts: 64, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: {
      road: { friction: 0.8, restitution: 0, density: 1000 },
      shell: { friction: 0.3, restitution: 0, density: 100 },
      rubber: { friction: 1, restitution: 0, density: 1000 },
    },
    shapes: { road: { kind: 'box', half: [100, 0.5, 100] }, chassis: { kind: 'box', half: [0.8, 0.25, 2] } },
    bodies: {
      road: { kind: 'static', shapes: [{ shape: 'road', contact_material: 'road' }], pose: { pos: [0, -0.5, 0] } },
      car: {
        kind: 'vehicle', shapes: [{ shape: 'chassis', contact_material: 'shell' }], pose: { pos: [0, y, 0] }, mass: MASS,
        vehicle: { wheels: Object.fromEntries(WHEELS.map((n) => [n, wheel(n, o.tyres ?? false)])) },
      },
    },
    inputs: { drive: input('drive'), steer: input('steer'), brake: input('brake') },
    outputs: Object.fromEntries(outputs),
  };
}

const entry = (step: number, kind: string, data: Obj): Obj => ({ step, kind, target: 'car', data });
export const DRIVE: Obj[] = [
  entry(1, 'drive', { force: 4000 }), entry(40, 'steer', { angle: 12 }), entry(150, 'drive', { force: 0 }), entry(150, 'brake', { force: 6000 }),
];

export interface Car { world: Obj; track: Obj[] }
export const HASHED: Record<string, Car> = {
  standing: { world: carWorld(STANDING_Y), track: [] },
  air: { world: carWorld(AIR_Y), track: [] },
  driven: { world: carWorld(STANDING_Y), track: DRIVE },
  tyred: { world: carWorld(STANDING_Y, { tyres: true }), track: DRIVE },
};
export const bakeCall = (car: Car, more: Obj = {}): Obj =>
  ({ call: 'bake', world: car.world, track: car.track, steps: STEPS, frame_rate: PER_STEP, read: ['car'], ...more });

export type Reading = Record<WheelName, { hub: V3; touch: number }>;
export const seriesReading = (series: Obj, step: number): Reading => Object.fromEntries(WHEELS.map((n) =>
  [n, { hub: series[`hub_${n}`]?.[step]?.pos, touch: series[`touch_${n}`]?.[step] }])) as Reading;
export const sampleReading = (sample: Obj): Reading => Object.fromEntries(WHEELS.map((n) =>
  [n, { hub: sample[`hub_${n}`]?.pos, touch: sample[`touch_${n}`] }])) as Reading;
export const valuesReading = (values: Obj): Reading => Object.fromEntries(WHEELS.map((n) =>
  [n, { hub: values[`items/hub_${n}/at/pos`], touch: values[`items/touch_${n}/at/pos/0`] }])) as Reading;

const height = (r: Reading, n: WheelName): number => Number(r[n].hub?.[1] ?? NaN);
const within = (x: number, want: number): boolean => Math.abs(x - want) <= TOLERANCE;
const mm = (x: number): string => `${(x * 1000).toFixed(3)} mm`;

export function standingFaults(at0: Reading, at1: Reading): string[] {
  return WHEELS.flatMap((n) => {
    const [y0, y1] = [height(at0, n), height(at1, n)];
    return [
      ...(within(y0, y1) ? [] : [`${n}: the hub is at ${mm(y0)} at step 0 and ${mm(y1)} at step 1, ${mm(y1 - y0)} apart`]),
      ...(within(y0, RADIUS) ? [] : [`${n}: the hub is at ${mm(y0)} at step 0, not at the wheel's radius ${mm(RADIUS)} above the road`]),
      ...(at0[n].touch === 1 ? [] : [`${n}: contact_count is ${String(at0[n].touch)} at step 0, not 1`]),
    ];
  });
}

export function airFaults(at0: Reading, bodyY: number): string[] {
  return WHEELS.flatMap((n) => {
    const want = bodyY + AT[n][1] - REST;
    return [
      ...(within(height(at0, n), want) ? [] : [`${n}: the hub is at ${mm(height(at0, n))} at step 0, not at its rest length's ${mm(want)}`]),
      ...(at0[n].touch === 0 ? [] : [`${n}: contact_count is ${String(at0[n].touch)} at step 0, not 0`]),
    ];
  });
}

export const lift = (at0: Reading, at1: Reading): number[] => WHEELS.map((n) => height(at1, n) - height(at0, n));

export function sameReading(a: Reading, b: Reading, what: string): string[] {
  return WHEELS.flatMap((n) => {
    const far = [0, 1, 2].some((i) => !within(Number(a[n].hub?.[i] ?? NaN), Number(b[n].hub?.[i] ?? NaN)));
    return far || a[n].touch !== b[n].touch ? [`${what}: ${n} reads ${JSON.stringify(a[n])}, the bake ${JSON.stringify(b[n])}`] : [];
  });
}
