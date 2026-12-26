export type Obj = Record<string, any>;

export const TYRE = 'bodies/car/vehicle/wheels/fl/tyre';
export const SPEED = 2;
const REST = 0.3;
const RADIUS = 0.35;
const HZ = 2;
const MOUNT = -0.1;
export const STANDING_Y = RADIUS + REST - 9.81 / (2 * Math.PI * HZ) ** 2 - MOUNT;

const wheel = (x: number, z: number, more: Obj): Obj => ({
  at: [x, MOUNT, z], radius: RADIUS, suspension: { rest: REST, travel: 0.2, hz: HZ, damping_ratio: 0.3 }, grip: 1, tyre: {}, contact_material: 'rubber', ...more,
});

export function withTyredCar(world: Obj, at: [number, number]): Obj {
  const car: Obj = {
    kind: 'vehicle', shapes: [{ shape: 'chassis', contact_material: 'shell' }], mass: 1200,
    pose: { pos: [at[0], STANDING_Y, at[1]] }, velocity: { linear: [0, 0, SPEED] },
    vehicle: { wheels: { fl: wheel(0.7, 1.3, { steers: true }), fr: wheel(-0.7, 1.3, { steers: true }), rl: wheel(0.7, -1.3, { drives: true }), rr: wheel(-0.7, -1.3, { drives: true }) } },
  };
  return {
    ...world,
    contact_materials: { ...world['contact_materials'], shell: { friction: 0.3, restitution: 0, density: 100 }, rubber: { friction: 1, restitution: 0, density: 1000 } },
    shapes: { ...world['shapes'], chassis: { kind: 'box', half: [0.8, 0.25, 2] } },
    bodies: { ...world['bodies'], car },
  };
}

export const road = (): Obj => withTyredCar({
  kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, -9.81, 0], mode: 'dynamic', checkpoint: { every: 60 },
  capacity: { bodies: 8, shapes: 8, joints: 0, contacts: 64, particles: 0 },
  backend: { name: 'rapier3d', version: '=0.36.1' },
  contact_materials: { road: { friction: 0.8, restitution: 0, density: 1000 } },
  shapes: { road: { kind: 'box', half: [100, 0.5, 100] } },
  bodies: { road: { kind: 'static', shapes: [{ shape: 'road', contact_material: 'road' }], pose: { pos: [0, -0.5, 0] } } },
}, [0, 0]);

export function besideRoad(corridor: string): { document: Obj; assets: Obj } {
  const { class: _class, assets, items, ...rest } = JSON.parse(corridor) as Obj;
  const reading = Object.fromEntries(Object.entries(items as Record<string, Obj>).map(([id, item]) =>
    [id, { ...item, params: { ...item['params'], reads: [...item['params']['reads'], 'road.occurrences'] } }]));
  return { document: { ...rest, items: reading, worlds: { road: road() } }, assets };
}
