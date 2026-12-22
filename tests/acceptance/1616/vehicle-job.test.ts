import { expect, it } from 'vitest';
import { ASSET, DOOR, DOOR_DROP, OFF_CENTRE_WHEEL, PIVOT_OFFSET, ROOF_DIP, WHEELS } from './car.ts';
import { agreement, setDown, type Settled } from './ground.ts';
import { AC, TIMEOUT, deliveredCar, findingOf, names, useRuns } from './job.ts';
import { axleToPivot, drawnRadius, farthestAfterTurn, farthestFromMirror, lowest } from './measure.ts';

const MM = 0.001;
const CM = 0.01;
const POINTS = 64;
const TURN = (2 * Math.PI) / 16;
const RAYS = 20_480;
const SAG_WITHIN = 0.02;
const G = 9.81;

const runs = useRuns({
  clean: {},
  wheelsInBody: { wheelsInBody: true },
  offCentreWheel: { pivotOffset: PIVOT_OFFSET },
  corrugatedRoof: { roofDip: ROOF_DIP },
  lowDoor: { doorDrop: DOOR_DROP },
});

it(`${AC[1]} a car whose wheels are parts of their own passes, and its LOD 0 draws the body, the glass, each light and each wheel as a node of its own`, () => {
  const { parts } = deliveredCar(runs('clean'));
  const drawn = [...parts].filter(([, { triangles }]) => triangles.length > 0).map(([name]) => name);
  expect(drawn).toEqual(expect.arrayContaining(['body', 'glass', 'light_l', 'light_r', ...WHEELS]));
}, TIMEOUT);

it(`${AC[1]} the same car with its wheels merged into the body fails vehicle.parts, naming the asset, with a separate job as the fix`, () => {
  const finding = findingOf(runs('wheelsInBody'), 'vehicle.parts');
  expect(finding).toContain(ASSET);
  expect(finding).toMatch(/\bseparat[\s\S]{0,160}\bjobs?\b|\bjobs?\b[\s\S]{0,160}\bseparat/i);
}, TIMEOUT);

it(`${AC[2]} 64 points sampled on each delivered wheel and turned by 1/16 turn about its node land within 1 mm of its surface, and the node lies on its axle within 1 mm`, () => {
  const { wheels } = deliveredCar(runs('clean'));
  const off = wheels.map(([wheel, { triangles }]) => ({ wheel, turned: farthestAfterTurn(triangles, POINTS, TURN), pivot: axleToPivot(triangles) }));
  expect(off.filter((o) => !(o.turned <= MM && o.pivot <= MM)), JSON.stringify(off)).toEqual([]);
}, TIMEOUT);

it(`${AC[2]} a wheel whose pivot is 3 cm off its axle fails wheel.pivot, naming that wheel and the 0.03 m offset`, () => {
  const finding = findingOf(runs('offCentreWheel'), 'wheel.pivot');
  expect(finding).toContain(OFF_CENTRE_WHEEL);
  expect(names(finding, PIVOT_OFFSET, MM), finding).toBe(true);
}, TIMEOUT);

it(`${AC[3]} each physics wheel's radius is its drawn radius within 1%, its hub hangs rest less sag below its mount within 1 cm of the drawn hub, and the wheelbase, track and clearance rows are the drawn ones within 1 cm`, () => {
  const { set, vehicle, parts, wheels } = deliveredCar(runs('clean'));
  const off = wheels.map(([wheel, { pivot, triangles }]) => {
    const { at, radius, suspension } = vehicle.body.vehicle.wheels[wheel];
    const sag = G / (2 * Math.PI * suspension.hz) ** 2;
    const share = (r: number): number => Math.abs(r / drawnRadius(triangles) - 1);
    return { wheel, radius: share(radius), cylinder: share(vehicle.shapes[wheel].radius), mount: Math.hypot(at[0] - pivot[0], at[1] - suspension.rest + sag - pivot[1], at[2] - pivot[2]) };
  });
  expect(off.filter((o) => !(o.radius <= 0.01 && o.cylinder <= 0.01 && o.mount <= CM)), JSON.stringify(off)).toEqual([]);
  const [front, right, rear] = ['wheel_fl', 'wheel_fr', 'wheel_rl'].map((w) => parts.get(w)!.pivot);
  const row = (field: string): number => Number(set.assumptions.find((a: { field: string }) => a.field === field)?.value);
  const rows = { wheelbase: row('wheelbase') - (front![2] - rear![2]), track: row('track') - (front![0] - right![0]), clearance: row('clearance') - lowest(parts.get('body')!) };
  expect(Object.values(rows).every((gap) => Math.abs(gap) <= CM), `each row less the drawn length: ${JSON.stringify(rows)}`).toBe(true);
}, TIMEOUT);

it(`${AC[5]} the body as 8 or fewer convex hulls agrees with the drawn body within 1 mm on all 20,480 rays`, async () => {
  const { asset, set, vehicle } = deliveredCar(runs('clean'));
  expect(set.shape).toMatchObject({ kind: 'decompose', max_hulls: 8, from: { part: ['body'] } });
  expect(vehicle.shapes.body).toEqual(set.shape);
  const reply = await agreement(asset, set.shape);
  expect({ verdict: reply.verdict, rays: reply.result?.rays, failing: reply.result?.failing, tolerance: reply.result?.tolerance }, JSON.stringify(reply).slice(0, 2000)).toEqual({ verdict: 'PASS', rays: RAYS, failing: 0, tolerance: MM });
}, TIMEOUT);

it(`${AC[5]} a body whose roof has seven valleys 6.25 cm deep, more than 8 hulls can follow, fails physics.agree`, () => {
  findingOf(runs('corrugatedRoof'), 'physics.agree');
}, TIMEOUT);

it(`${AC[5]} the delivered vehicle set down at rest sags g over (2π hz)² on each spring within 2% after 3 s, and the same vehicle with its mass 0.4 m toward the front doesn't on its rear springs`, async () => {
  const { asset, vehicle } = deliveredCar(runs('clean'));
  const wrong = (settled: Record<string, Settled>): string[] => Object.entries(settled).filter(([, s]) => !(Math.abs(s.sag / s.springSag - 1) <= SAG_WITHIN)).map(([wheel]) => wheel);
  const settled = await setDown(asset, vehicle);
  expect(Object.keys(settled).sort(), 'every wheel was read').toEqual([...WHEELS].sort());
  expect(wrong(settled), JSON.stringify(settled)).toEqual([]);
  const [x, y, z] = vehicle.body.centre_of_mass;
  const noseHeavy = await setDown(asset, { ...vehicle, body: { ...vehicle.body, centre_of_mass: [x, y, z + 0.4] } });
  expect(wrong(noseHeavy), JSON.stringify(noseHeavy)).toEqual(expect.arrayContaining(['wheel_rl', 'wheel_rr']));
}, TIMEOUT);

it(`${AC[6]} a car whose only one-sided part is tagged asymmetric passes, its delivered body within 1 mm of its own mirror image`, () => {
  const { parts } = deliveredCar(runs('clean'));
  expect(farthestFromMirror(parts.get('body')!.triangles)).toBeLessThanOrEqual(MM);
}, TIMEOUT);

it(`${AC[6]} a body with one side's door 1 cm lower fails vehicle.symmetry, naming the body and a region round that door`, () => {
  const finding = findingOf(runs('lowDoor'), 'vehicle.symmetry');
  expect(finding).toMatch(/\bbody\b/);
  const number = '(-?\\d+(?:\\.\\d+)?)';
  const region = new RegExp(['x', 'y', 'z'].map((axis) => `\\b${axis} ${number}(?: m)? to ${number}(?: m)?`).join(', ')).exec(finding);
  expect(region, `the finding names a region as x a to b, y c to d, z e to f: ${finding}`).not.toBeNull();
  const [x0, x1, y0, y1, z0, z1] = region!.slice(1).map(Number) as [number, number, number, number, number, number];
  const near = 0.15;
  const flank = Math.max(Math.abs(x0), Math.abs(x1));
  expect({
    reachesTheFlank: flank >= DOOR.flank - CM && flank <= DOOR.face + near,
    roundTheDoorInHeight: y0 >= DOOR.y[0] - near && y1 <= DOOR.y[1] + near && y0 <= DOOR.y[1] && y1 >= DOOR.y[0],
    roundTheDoorInLength: z0 >= DOOR.z[0] - near && z1 <= DOOR.z[1] + near && z0 <= DOOR.z[1] && z1 >= DOOR.z[0],
  }, `the region ${region![0]}`).toEqual({ reachesTheFlank: true, roundTheDoorInHeight: true, roundTheDoorInLength: true });
}, TIMEOUT);
