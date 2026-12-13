import { createHash } from 'node:crypto';
import { expect } from 'vitest';
import { arr, checkCall, int, obj, onHost, show, str, type JsonObject } from '../190/helpers.ts';
import { assemble } from '../939/wat.ts';
import { DOC, lockPlay, putPiece, type Obj } from '../556/helpers.ts';
import { ASSETS_AT, DATA_AT, MEMORY_PAGES, OWN_AT, READS_AT, WRITES_AT, probeText, type Slot } from '../273/programs.ts';
import { CONTROLS, GRAVITY, HEAD, HERO, LOOK_RATE, PAD, POS, SEED, SPEED, STEP_UP, YAW } from '../273/fixtures.ts';
import { CROSS, CYCLE, DOCK, FAR_REGION, LANE, LIFT_HALF, NEAR_X, RATE, SOLIDS, START, TRAVEL, type Nav, type V3 } from './pit.ts';

export const WALKER_PLANT = 'walker-boards-closed-ride';
export const STUCK = { measure: POS, by: 1, within: { steps: 400 } };

const c = (v: number): string => `(f64.const ${Number.isInteger(v) ? v.toFixed(1) : String(v)})`;
const BOX = 56;
const X = OWN_AT, Y = OWN_AT + 8, Z = OWN_AT + 16, VY = OWN_AT + 24, YAW_AT = OWN_AT + 32, SX = OWN_AT + 40, SY = OWN_AT + 48, PX = OWN_AT + 56;
const GROUNDED = OWN_AT + 64, ALIVE = OWN_AT + 68, READY = OWN_AT + 72, ON = OWN_AT + 76;

interface Box { min: V3; max: V3; lift: boolean }
function boxes(): Box[] {
  const fixed = Object.values(SOLIDS).map((s) => ({ min: s.pos.map((v, k) => v - s.half[k]!) as V3, max: s.pos.map((v, k) => v + s.half[k]!) as V3, lift: false }));
  return [...fixed, { min: [-LIFT_HALF[0], -2 * LIFT_HALF[1], LANE - LIFT_HALF[2]], max: [LIFT_HALF[0], 0, LANE + LIFT_HALF[2]], lift: true }];
}
function boxData(list: Box[]): string {
  const b = Buffer.alloc(BOX * list.length);
  list.forEach((x, k) => [...x.min, ...x.max, x.lift ? 1 : 0].forEach((v, j) => b.writeDoubleLE(v, BOX * k + 8 * j)));
  return Array.from(b, (v) => `\\${v.toString(16).padStart(2, '0')}`).join('');
}

const SIN = `
  (func $sin (param $x f64) (result f64) (local $x2 f64) (local $s f64)
    (local.set $x (f64.sub (local.get $x) (f64.mul (f64.nearest (f64.div (local.get $x) (f64.const 6.283185307179586))) (f64.const 6.283185307179586))))
    (if (f64.gt (local.get $x) (f64.const 1.5707963267948966)) (then (local.set $x (f64.sub (f64.const 3.141592653589793) (local.get $x)))))
    (if (f64.lt (local.get $x) (f64.const -1.5707963267948966)) (then (local.set $x (f64.sub (f64.const -3.141592653589793) (local.get $x)))))
    (local.set $x2 (f64.mul (local.get $x) (local.get $x)))
    (local.set $s (f64.sub (f64.const 1) (f64.div (local.get $x2) (f64.const 156))))
    (local.set $s (f64.sub (f64.const 1) (f64.mul (f64.div (local.get $x2) (f64.const 110)) (local.get $s))))
    (local.set $s (f64.sub (f64.const 1) (f64.mul (f64.div (local.get $x2) (f64.const 72)) (local.get $s))))
    (local.set $s (f64.sub (f64.const 1) (f64.mul (f64.div (local.get $x2) (f64.const 42)) (local.get $s))))
    (local.set $s (f64.sub (f64.const 1) (f64.mul (f64.div (local.get $x2) (f64.const 20)) (local.get $s))))
    (local.set $s (f64.sub (f64.const 1) (f64.mul (f64.div (local.get $x2) (f64.const 6)) (local.get $s))))
    (f64.mul (local.get $x) (local.get $s)))`;

const PLATFORM_X = `
  (func $platform (param $k i64) (result f64) (local $m f64)
    (local.set $m (f64.convert_i64_s (i64.rem_s (local.get $k) (i64.const ${CYCLE}))))
    (if (result f64) (f64.lt (local.get $m) ${c(DOCK)})
      (then ${c(NEAR_X + TRAVEL)})
      (else (if (result f64) (f64.lt (local.get $m) ${c(DOCK + CROSS)})
        (then (f64.sub ${c(NEAR_X + TRAVEL)} (f64.mul ${c(TRAVEL / CROSS)} (f64.sub (local.get $m) ${c(DOCK)}))))
        (else (if (result f64) (f64.lt (local.get $m) ${c(2 * DOCK + CROSS)})
          (then ${c(NEAR_X)})
          (else (f64.add ${c(NEAR_X)} (f64.mul ${c(TRAVEL / CROSS)} (f64.sub (local.get $m) ${c(2 * DOCK + CROSS)}))))))))))`;

export function pitProgram(slots: Record<string, Slot>, pad: number, rides: { link: number; nearOpen: boolean }[], links: number): { sha: string; b64: string } {
  const slot = (name: string): Slot => {
    const v = slots[name];
    if (!v) throw Error(`no write slot for ${name}`);
    return v;
  };
  const list = boxes();
  const field = (k: number): string => `(f64.load offset=${8 * k} (local.get $b))`;
  const xMin = `(f64.add ${field(0)} (f64.mul ${field(6)} (local.get $px)))`;
  const xMax = `(f64.add ${field(3)} (f64.mul ${field(6)} (local.get $px)))`;
  const over = `(i32.and (i32.and (f64.ge (local.get $cx) ${xMin}) (f64.le (local.get $cx) ${xMax})) (i32.and (f64.ge (local.get $cz) ${field(2)}) (f64.le (local.get $cz) ${field(5)})))`;
  const eachBox = (body: string): string => `
    (local.set $j (i32.const 0))
    (block $done (loop $next
      (br_if $done (i32.ge_u (local.get $j) (i32.const ${list.length})))
      (local.set $b (i32.add (i32.const ${DATA_AT}) (i32.mul (local.get $j) (i32.const ${BOX}))))
      ${body}
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br $next)))`;
  const pos = slot('pos');
  const rows = slot('rows');
  const open = slot('open');
  const h = 1 / RATE;
  const allOpen = Array.from({ length: links }, (_, k) => `(i32.store (i32.const ${open.at + 4 * k}) (i32.const 1))`).join(' ');
  const rideOpen = rides.map((r) => `(i32.store (i32.const ${open.at + 4 * r.link}) ${r.nearOpen
    ? `(i32.and (i64.ge_s (local.get $m) (i64.const ${DOCK + CROSS})) (i64.lt_s (local.get $m) (i64.const ${2 * DOCK + CROSS})))`
    : `(i64.lt_s (local.get $m) (i64.const ${DOCK}))`})`).join('\n    ');
  const listing = [0, 1, 2].map((a) => `(i32.store (i32.const ${rows.at + 12 * a}) (i32.const ${a}))`).join(' ');
  const text = `(module
  (memory (export "memory") ${MEMORY_PAGES} ${MEMORY_PAGES})
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  ${SIN}
  ${PLATFORM_X}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (local $e i32) (local $q i32) (local $j i32) (local $b i32) (local $blocked i32) (local $lifted i32) (local $m i64)
    (local $sx f64) (local $sy f64) (local $len f64) (local $r f64) (local $sn f64) (local $cs f64) (local $vx f64) (local $vz f64)
    (local $cx f64) (local $cz f64) (local $y f64) (local $g f64) (local $px f64) (local $top f64)
    (if (i32.eqz (i32.load (i32.const ${READY}))) (then
      (f64.store (i32.const ${X}) ${c(START[0])})
      (f64.store (i32.const ${Y}) ${c(START[1])})
      (f64.store (i32.const ${Z}) ${c(START[2])})
      (f64.store (i32.const ${YAW_AT}) ${c(90)})
      (f64.store (i32.const ${PX}) (call $platform (local.get $k)))
      (i32.store (i32.const ${GROUNDED}) (i32.const 1))
      (i32.store (i32.const ${ALIVE}) (i32.const 1))
      ${allOpen}
      (i32.store (i32.const ${READY}) (i32.const 1))))
    (block $read (loop $each
      (br_if $read (i32.ge_u (local.get $q) (i32.load (i32.const ${pad}))))
      (local.set $e (i32.add (i32.const ${pad + 16}) (i32.mul (local.get $q) (i32.const 24))))
      (if (i32.and (i32.eq (i32.load (local.get $e)) (i32.const 1)) (i32.eqz (i32.load offset=4 (local.get $e))))
        (then
          (f64.store (i32.const ${SX}) (f64.div (f64.convert_i32_s (i32.load offset=8 (local.get $e))) (f64.const 64)))
          (f64.store (i32.const ${SY}) (f64.div (f64.convert_i32_s (i32.load offset=12 (local.get $e))) (f64.const 64)))))
      (if (i32.eq (i32.load (local.get $e)) (i32.const 2))
        (then (f64.store (i32.const ${YAW_AT}) (f64.sub (f64.load (i32.const ${YAW_AT})) (f64.mul (f64.convert_i32_s (i32.load offset=8 (local.get $e))) ${c(LOOK_RATE)})))))
      (local.set $q (i32.add (local.get $q) (i32.const 1)))
      (br $each)))
    (if (f64.gt (f64.load (i32.const ${YAW_AT})) (f64.const 180)) (then (f64.store (i32.const ${YAW_AT}) (f64.sub (f64.load (i32.const ${YAW_AT})) (f64.const 360)))))
    (if (f64.le (f64.load (i32.const ${YAW_AT})) (f64.const -180)) (then (f64.store (i32.const ${YAW_AT}) (f64.add (f64.load (i32.const ${YAW_AT})) (f64.const 360)))))
    (local.set $px (call $platform (local.get $k)))
    (if (i32.and (i32.load (i32.const ${ON})) (i32.load (i32.const ${GROUNDED})))
      (then (f64.store (i32.const ${X}) (f64.add (f64.load (i32.const ${X})) (f64.sub (local.get $px) (f64.load (i32.const ${PX})))))))
    (f64.store (i32.const ${PX}) (local.get $px))
    (if (i32.load (i32.const ${ALIVE}))
      (then
        (local.set $sx (f64.load (i32.const ${SX})))
        (local.set $sy (f64.load (i32.const ${SY})))
        (local.set $len (f64.sqrt (f64.add (f64.mul (local.get $sx) (local.get $sx)) (f64.mul (local.get $sy) (local.get $sy)))))
        (if (f64.gt (local.get $len) (f64.const 1)) (then
          (local.set $sx (f64.div (local.get $sx) (local.get $len)))
          (local.set $sy (f64.div (local.get $sy) (local.get $len)))))
        (local.set $r (f64.mul (f64.load (i32.const ${YAW_AT})) (f64.const 0.017453292519943295)))
        (local.set $sn (call $sin (local.get $r)))
        (local.set $cs (call $sin (f64.add (local.get $r) (f64.const 1.5707963267948966))))
        (local.set $vx (f64.mul ${c(SPEED)} (f64.sub (f64.mul (local.get $sy) (local.get $sn)) (f64.mul (local.get $sx) (local.get $cs)))))
        (local.set $vz (f64.mul ${c(SPEED)} (f64.add (f64.mul (local.get $sy) (local.get $cs)) (f64.mul (local.get $sx) (local.get $sn)))))
        (local.set $y (f64.load (i32.const ${Y})))
        (local.set $cx (f64.add (f64.load (i32.const ${X})) (f64.mul (local.get $vx) ${c(h)})))
        (local.set $cz (f64.add (f64.load (i32.const ${Z})) (f64.mul (local.get $vz) ${c(h)})))
        ${eachBox(`
          (if (i32.and ${over} (i32.and (f64.gt ${field(4)} (f64.add (local.get $y) ${c(STEP_UP)})) (f64.lt ${field(1)} (f64.add (local.get $y) ${c(HEAD)}))))
            (then (local.set $blocked (i32.const 1))))`)}
        (if (local.get $blocked) (then
          (local.set $cx (f64.load (i32.const ${X})))
          (local.set $cz (f64.load (i32.const ${Z})))))
        (local.set $g (f64.const -1e9))
        ${eachBox(`
          (local.set $top ${field(4)})
          (if (i32.and ${over} (f64.le (local.get $top) (f64.add (local.get $y) ${c(STEP_UP)})))
            (then
              (if (f64.gt (local.get $top) (local.get $g)) (then (local.set $g (local.get $top)) (local.set $lifted (i32.const 0))))
              (if (i32.and (f64.eq (local.get $top) (local.get $g)) (f64.ne ${field(6)} (f64.const 0))) (then (local.set $lifted (i32.const 1))))))`)}
        (if (i32.and (i32.load (i32.const ${GROUNDED})) (f64.le (f64.sub (local.get $y) (local.get $g)) ${c(STEP_UP)}))
          (then (local.set $y (local.get $g)))
          (else
            (f64.store (i32.const ${VY}) (f64.sub (f64.load (i32.const ${VY})) ${c(GRAVITY * h)}))
            (local.set $y (f64.add (local.get $y) (f64.mul (f64.load (i32.const ${VY})) ${c(h)})))
            (i32.store (i32.const ${GROUNDED}) (i32.const 0))))
        (if (i32.and (f64.le (local.get $y) (local.get $g)) (f64.le (f64.load (i32.const ${VY})) (f64.const 0)))
          (then
            (local.set $y (local.get $g))
            (f64.store (i32.const ${VY}) (f64.const 0))
            (i32.store (i32.const ${GROUNDED}) (i32.const 1))))
        (i32.store (i32.const ${ON}) (i32.and (i32.load (i32.const ${GROUNDED})) (local.get $lifted)))
        (f64.store (i32.const ${X}) (local.get $cx))
        (f64.store (i32.const ${Y}) (local.get $y))
        (f64.store (i32.const ${Z}) (local.get $cz))
        (if (f64.lt (local.get $y) ${c(-10)}) (then (i32.store (i32.const ${ALIVE}) (i32.const 0))))))
    (local.set $m (i64.rem_s (local.get $k) (i64.const ${CYCLE})))
    ${rideOpen}
    (f64.store (i32.const ${pos.at}) (f64.load (i32.const ${X})))
    (f64.store (i32.const ${pos.at + 8}) (f64.load (i32.const ${Y})))
    (f64.store (i32.const ${pos.at + 16}) (f64.load (i32.const ${Z})))
    (f64.store (i32.const ${slot('yaw').at}) (f64.load (i32.const ${YAW_AT})))
    (i32.store (i32.const ${slot('alive').at}) (i32.load (i32.const ${ALIVE})))
    (i32.store (i32.const ${slot('hp').at}) (i32.load (i32.const ${ALIVE})))
    (i32.store (i32.const ${slot('side').at}) (i32.const 0))
    ${listing}
    (i32.store (i32.const ${slot('count').at}) (i32.const 3)))
  (data (i32.const ${DATA_AT}) "${boxData(list)}"))`;
  const p = assemble(`pit924_${createHash('sha256').update(text).digest('hex').slice(0, 16)}`, text);
  return { sha: p.sha, b64: p.b64 };
}

const writesOf = (links: number): JsonObject => ({
  pos: { type: 'vec3' }, yaw: { type: 'f64' }, alive: { type: 'i32' }, side: { type: 'i32' }, hp: { type: 'i32' },
  rows: { type: 'i32', count: 12 }, count: { type: 'i32' }, open: { type: 'i32', count: links },
});

function layoutOf(writes: JsonObject): { slots: Record<string, Slot>; pad: number } {
  const probe = assemble('probe924', probeText());
  const [reply] = onHost([checkCall({
    seed: SEED, controls: CONTROLS,
    items: { [HERO]: { kind: 'logic@1', params: { program: probe.sha, writes, reads: [PAD], step_rate: RATE, budget: { memory: 16 } } } },
    assets: { [probe.sha]: probe.b64 },
  })]);
  expect(reply!['ok'], `deep-logic check takes this suite's layout probe: ${show(reply)}`).toBe(true);
  const layout = obj(obj(obj(reply!['items'], 'items')[HERO], `items.${HERO}`)['layout'], 'the probe\'s layout');
  const entries = arr(layout['entries'], 'layout.entries').map((e, k) => {
    const x = obj(e, `layout.entries[${k}]`);
    return { region: str(x['region'], 'region'), name: str(x['name'], 'name'), offset: int(x['offset'], 'offset'), size: int(x['size'], 'size') };
  });
  const pad = entries.find((e) => e.region === 'reads' && e.name === PAD);
  if (!pad) throw Error(`the probe's layout has no reads entry ${PAD}`);
  return { slots: Object.fromEntries(entries.filter((e) => e.region === 'writes').map((e) => [e.name, { at: WRITES_AT + e.offset, size: e.size }])), pad: pad.offset };
}

export function pitPiece(g: Nav, rides: { link: number; nearOpen: boolean }[]): JsonObject {
  const writes = writesOf(g.links.length);
  const { slots, pad } = layoutOf(writes);
  expect(slots['pos']?.size, 'the piece writes pos as three f64').toBe(24);
  const program = pitProgram(slots, pad, rides, g.links.length);
  return {
    seed: SEED, controls: CONTROLS,
    items: { [HERO]: { kind: 'logic@1', params: { program: program.sha, writes, reads: [PAD], step_rate: RATE, assets: [g.sha], budget: { memory: 16 } } } },
    assets: { [program.sha]: program.b64, [g.sha]: g.bytes.toString('base64') },
  };
}
export const keepPiece = (piece: JsonObject): string => putPiece(Object.values(DOC)[0]!, piece as Obj);

export const pitIface = (g: Nav): Obj => ({
  space: {
    units: { pos: POS, yaw: YAW, alive: `${HERO}.alive`, side: `${HERO}.side`, hp: `${HERO}.hp`, self: 0 },
    nav: g.sha, regions: { far: FAR_REGION } as unknown as Obj, move: 'move', turn: 'turn', rate: LOOK_RATE,
    links: { jump: 'jump', open: `${HERO}.open` },
  },
  actions: { move: { control: PAD, action: 'left', args: 'stick' }, turn: { control: PAD, action: 'look', args: 'look' }, jump: { control: PAD, action: 'jump', args: 'none' } },
  legal: { rows: `${HERO}.rows`, count: `${HERO}.count` },
});
export const lockedPit = (g: Nav): Promise<Obj> => lockPlay(pitIface(g));
