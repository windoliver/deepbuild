import { BLOCK_FLICKS, FLICKS, RATE, emitterName, putEvidence, toneWav, voiceName, type BlockRow, type JsonObject, type Readings, type Span } from './helpers.ts';

type Vec3 = [number, number, number];

export const DOC = '01JB928D000000000000000001';
const KART = 'kart';
const WALKER = 'walker';
const STEPPER = 'stepper';
const STEPS = 'steps';
const TREAD = 'tread';
const CAVE = 'cave';
const LANE = 'lane';
const SECONDS = 4;
const STEP = FLICKS / 60;
const TREAD_STEPS = [30, 90, 150];

const TREAD_DEPTHS: { x: number; dB: number | null }[] = [{ x: 2, dB: -6 }, { x: 3.5, dB: -12 }, { x: 5, dB: null }];
const LANE_DB = -9;

export const WHOLE: Span = { from: 0, to: SECONDS * FLICKS };
export const MIDDLE: Span = { from: 600 * BLOCK_FLICKS, to: 900 * BLOCK_FLICKS };
export const track = (): JsonObject[] => TREAD_STEPS.map((k) => ({ t: k * STEP, seq: 0, control: TREAD, value: 1, writer: 'you', player: 1 }));

const unsigned = (n: number): number[] => {
  const out: number[] = [];
  let left = n;
  do {
    const low = left & 0x7f;
    left >>>= 7;
    out.push(left ? low | 0x80 : low);
  } while (left);
  return out;
};
const signed = (n: number): number[] => {
  const out: number[] = [];
  let left = n;
  for (;;) {
    const low = left & 0x7f;
    left >>= 7;
    if ((left === 0 && !(low & 0x40)) || (left === -1 && low & 0x40)) return [...out, low];
    out.push(low | 0x80);
  }
};
const named = (name: string): number[] => [...unsigned(name.length), ...Buffer.from(name, 'latin1')];
const list = (entries: number[][]): number[] => [...unsigned(entries.length), ...entries.flat()];
const section = (id: number, body: number[]): number[] => [id, ...unsigned(body.length), ...body];
const body = (code: number[]): number[] => { const whole = [0, ...code, 0x0b]; return [...unsigned(whole.length), ...whole]; };
const i32 = (n: number): number[] => [0x41, ...signed(n)];
const f64 = (x: number): number[] => { const bytes = Buffer.alloc(8); bytes.writeDoubleLE(x); return [0x44, ...bytes]; };
const i32Load = [0x28, 0x02, 0x00];
const i32Store = [0x36, 0x02, 0x00];
const f64Store = [0x39, 0x02, 0x00];

const READS_AT = 0;
const WRITES_AT = 4_096;
const EMITS_AT = 8_192;
const TREADS_SO_FAR = 3;

export function stepperProgram(): Buffer {
  const [count, row] = [EMITS_AT, EMITS_AT + 4];
  const treads = [0x23, TREADS_SO_FAR];
  const spacing = TREAD_DEPTHS[1]!.x - TREAD_DEPTHS[0]!.x;
  const emitOneTread = [
    ...treads, ...i32(1), 0x6a, 0x24, TREADS_SO_FAR,
    ...i32(row), ...treads, ...i32Store,
    ...i32(row + 4), ...i32(0), ...i32Store,
    ...i32(row + 8), ...treads, 0xb8, ...f64(spacing), 0xa2, ...f64(TREAD_DEPTHS[0]!.x - spacing), 0xa0, ...f64Store,
    ...i32(row + 16), ...f64(0), ...f64Store,
    ...i32(row + 24), ...f64(-20), ...f64Store,
    ...i32(count), ...i32(1), ...i32Store,
  ];
  const constant = (at: number): number[] => [0x7f, 0x00, ...i32(at), 0x0b];
  const global = (name: string, index: number): number[] => [...named(name), 0x03, index];
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, list([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, list([[0x00], [0x00]])),
    ...section(5, list([[0x01, 0x01, 0x01]])),
    ...section(6, list([constant(READS_AT), constant(WRITES_AT), constant(EMITS_AT), [0x7f, 0x01, ...i32(0), 0x0b]])),
    ...section(7, list([
      [...named('memory'), 0x02, 0x00], global('reads_at', 0), global('writes_at', 1), global('emits_at', 2),
      [...named('init'), 0x00, 0x00], [...named('step'), 0x00, 0x01],
    ])),
    ...section(10, list([body([]), body([...i32(READS_AT), ...i32Load, 0x04, 0x40, ...emitOneTread, 0x0b])])),
  ]);
}

const along = (from: Vec3, to: Vec3): JsonObject => ({ keys: [{ t: 0, value: from, interp: 'linear' }, { t: SECONDS * FLICKS, value: to }] });
const box = (size: Vec3, pos: Vec3): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos } });
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #928 acceptance tests at test time.' };

export function streetDoc(evidence: string): JsonObject {
  const engine = putEvidence(evidence, toneWav(220, SECONDS));
  const footstep = putEvidence(evidence, toneWav(330, 1));
  const program = putEvidence(evidence, stepperProgram());
  const doppler = { c: 343, scale: 1 };
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 12], target: [0, 0, -5], fov: 40 } },
    [KART]: box([1, 1, 2], [0, 0, -5]),
    [WALKER]: box([0.5, 1.8, 0.5], [0, 0, 0]),
    [STEPPER]: { kind: 'logic@1', params: { program, step_rate: 60, reads: [TREAD], emits: { [TREAD]: { fields: { point: 'vec3' } } } } },
  };
  return {
    format: 1, id: DOC, profile: 'scene', title: 'A kart, a walker and a cave', description: 'A kart passes a walking listener, whose footsteps sound in and by a cave.',
    size: [640, 360], camera: 'cam', seed: 928,
    requires: { modules: { scene3d: '^1', logic: '^1' } },
    transport: { span: `${SECONDS}s`, frame_rate: [60, 1], sample_rate: RATE },
    controls: { [TREAD]: { kind: 'press', class: 'document', label: 'Tread', role: 'button' } },
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${k}`, ...item }])),
    strips: { engine: { track: 0, src: { asset: engine }, start: 0, in: 0, out: SECONDS * FLICKS } },
    emitters: { [KART]: { item: KART, src: { strip: 'engine' }, doppler } },
    spawns: { [STEPS]: { on: { list: `${STEPPER}.occurrences`, kinds: [TREAD] }, play: { src: { asset: footstep }, in: 0, out: FLICKS }, at: 'point', doppler } },
    buses: { [CAVE]: {}, [LANE]: {} },
    scene: {
      camera: { position: [0, 3, 12], forward: [0, 0, -1] },
      listener: { item: WALKER },
      items: { [KART]: { position: along([-60, 0, -5], [60, 0, -5]) }, [WALKER]: { position: along([0, 0, 0], [0, 0, -12]) } },
      zones: [
        { box: { min: [-4, -4, -24], max: [4, 4, -16] }, send: { bus: CAVE, dB: -6 }, fade: 1 },
        { box: { min: [-20, -5, -8], max: [20, 5, -2] }, send: { bus: LANE, dB: LANE_DB }, fade: 2 },
      ],
    },
    assets: { engine_tone: { sha256: engine, license: LICENSE }, footstep_tone: { sha256: footstep, license: LICENSE }, stepper_program: { sha256: program, license: LICENSE } },
  };
}

const near = (value: number | undefined, want: number | null): boolean => (want === null ? value === undefined : value !== undefined && Math.abs(value - want) <= 0.1);

export function silentFixture(app: Readings): string[] {
  const failures: string[] = [];
  const expectRows = (name: string, holds: (rows: BlockRow[]) => [boolean, string][]): void => {
    const rows = app.get(name);
    if (!rows) failures.push(`the app reads no block of ${name}`);
    else for (const [held, what] of holds(rows)) if (!held) failures.push(`${name} doesn't read ${what}`);
  };
  expectRows(emitterName(KART), (rows) => [
    [rows.length === (WHOLE.to - WHOLE.from) / BLOCK_FLICKS, 'one row for each block of the piece'],
    [rows.some((r) => r.pitch > 1.05), 'a pitch ratio above 1.05 while the kart closes'],
    [rows.some((r) => r.pitch < 0.95), 'a pitch ratio below 0.95 while the kart leaves'],
    [rows.some((r) => near(r.sends[LANE], LANE_DB)), `a send of ${LANE_DB} dB to ${LANE} inside its zone`],
    [rows.some((r) => near(r.sends[LANE], null)), `no send to ${LANE} outside its zone`],
  ]);
  TREAD_DEPTHS.forEach(({ x, dB }, i) => expectRows(voiceName(STEPS, i), (rows) => [
    [rows.some((r) => r.pitch !== 1), 'a pitch ratio other than 1 as the listener walks'],
    [rows.every((r) => near(r.sends[CAVE], dB)), `${dB === null ? 'no send' : `a send of ${dB} dB within 0.1 dB`} to ${CAVE} at x ${x} in every block`],
  ]));
  return failures;
}
