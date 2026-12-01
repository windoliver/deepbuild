import { describe, it } from 'vitest';
import {
  STRETCH, TIMEOUT, ac, checkOf, column, dot, drawnFrames, failsNaming, fmt, frameNumbered, meshRows, none, norm, particlesCall, passed, refusalsNaming,
  requireGpu, run, show, stretchDoc, unit, useBins, useDir, view3dCall, writeJson, type MeshRow, type Orient, type Planted,
} from './helpers.ts';

const bins = useBins(['deep-gpu']);
const dir = useDir();
const NEAR = 1e-4;
const ALONG = unit(STRETCH.velocity);
type Drawn = Map<number, { fast: MeshRow[]; resting: MeshRow[] }>;
let right: Drawn | null = null;

function drops(planted?: Planted): Drawn {
  requireGpu();
  const doc = writeJson(dir(), 'stretch.json', stretchDoc());
  const calls = STRETCH.rates.map((fps) => view3dCall({ doc, fps, from: Math.round(STRETCH.at * fps), frames: 1, particles: ['fast', 'resting'] }));
  const replies = run(bins.bin('deep-gpu'), dir(), calls, planted ? { planted } : {});
  return new Map(STRETCH.rates.map((fps, i) => {
    const what = `the drops at ${fps} Hz`;
    const frame = frameNumbered(drawnFrames(replies[i]!, what), Math.round(STRETCH.at * fps), what);
    return [fps, { fast: meshRows(frame, 'fast', what), resting: meshRows(frame, 'resting', what) }];
  }));
}
const rightDrops = (): Drawn => (right ??= drops());

interface Shape { long: number; wide: [number, number]; aligned: boolean; square: boolean }
function shapeOf(row: MeshRow): Shape {
  const columns = [0, 1, 2].map((j) => column(row.linear, j));
  const edges = columns.map((c) => norm(c) * STRETCH.side);
  const longest = edges.indexOf(Math.max(...edges));
  const others = [0, 1, 2].filter((j) => j !== longest);
  const cosine = (a: number, b: number): number => Math.abs(dot(columns[a]!, columns[b]!)) / (norm(columns[a]!) * norm(columns[b]!));
  return {
    long: edges[longest]!, wide: [edges[others[0]!]!, edges[others[1]!]!],
    aligned: Math.abs(dot(columns[longest]!, ALONG)) / norm(columns[longest]!) > 1 - 1e-9,
    square: cosine(0, 1) < 1e-9 && cosine(0, 2) < 1e-9 && cosine(1, 2) < 1e-9,
  };
}
function rowsProblems(rows: readonly MeshRow[], item: string, fps: number, long: number): string[] {
  const out: string[] = [];
  if (rows.length !== STRETCH.count) out.push(`${item}: at ${fps} Hz its evaluated data holds ${rows.length} mesh particles, not ${STRETCH.count}`);
  for (const row of rows) {
    const name = `${item}: at ${fps} Hz particle row ${row.row}`;
    if (row.of !== 'drop') out.push(`${name} draws ${row.of}, not the prototype drop`);
    const s = shapeOf(row);
    if (!s.square) out.push(`${name}'s edges aren't at right angles: ${show(row.linear)}`);
    if (long > STRETCH.side) {
      if (Math.abs(s.long - long) > NEAR || !s.aligned) out.push(`${name} is ${fmt(s.long, 6)} m long${s.aligned ? '' : ', and not'} along its velocity, not ${long} m along it`);
      if (s.wide.some((w) => Math.abs(w - STRETCH.side) > NEAR)) out.push(`${name} is ${s.wide.map((w) => fmt(w, 6)).join(' by ')} m wide, not ${STRETCH.side} m as it is unstretched`);
    } else if ([s.long, ...s.wide].some((e) => Math.abs(e - STRETCH.side) > NEAR)) {
      out.push(`${name} is ${[s.long, ...s.wide].map((e) => fmt(e, 6)).join(' by ')} m at rest, not ${STRETCH.side} m a side`);
    }
  }
  return out;
}
function movingProblems(d: Drawn): string[] {
  const out = STRETCH.rates.flatMap((fps) => rowsProblems(d.get(fps)!.fast, 'fast', fps, STRETCH.long));
  const [slow, quick] = STRETCH.rates.map((fps) => d.get(fps)!.fast.map((row) => shapeOf(row).long));
  if (slow!.length && quick!.length && Math.abs(slow![0]! - quick![0]!) > NEAR) {
    out.push(`fast: its length along its velocity differs between ${STRETCH.rates[0]} and ${STRETCH.rates[1]} Hz: ${fmt(slow![0]!, 6)} m and ${fmt(quick![0]!, 6)} m`);
  }
  return out;
}

describe(`${ac(5)} a mesh particle stretches along its velocity by its speed times shutter`, () => {
  it(`${ac(5)} (moving) a mesh particle 0.02 m long along its velocity, at 10 m/s with stretch: {shutter: 0.01}, is 0.12 m long within 1e-4 m in evaluated data at the same width`, () => {
    const d = rightDrops();
    for (const fps of STRETCH.rates) console.log(`${ac(5)}: at ${fps} Hz the moving drops are ${d.get(fps)!.fast.map((row) => fmt(shapeOf(row).long, 6)).join(', ')} m long (closed form ${STRETCH.side} + ${STRETCH.speed} × ${STRETCH.shutter} = ${STRETCH.long})`);
    none(movingProblems(d), 'the moving drops at 30 and 144 Hz');
  }, TIMEOUT);

  it(`${ac(5)} (rest) the same mesh particle at rest is 0.02 m long`, () => {
    const d = rightDrops();
    none(STRETCH.rates.flatMap((fps) => rowsProblems(d.get(fps)!.resting, 'resting', fps, STRETCH.side)), 'the resting drops at 30 and 144 Hz');
  }, TIMEOUT);

  it(`${ac(5)} (refused) stretch without orient: velocity is refused at check, naming the item`, () => {
    const orients: Orient[] = ['velocity', 'tumble', 'fixed', 'unset'];
    const calls = orients.map((o) => particlesCall({ doc: writeJson(dir(), `stretch-${o}.json`, stretchDoc(o)) }));
    const replies = run(bins.bin('deep-gpu'), dir(), calls, { backend: 'noop' });
    passed(replies[0]!, calls[0]!, 'stretch with orient: velocity');
    const fails: string[] = [];
    orients.slice(1).forEach((o, i) => {
      const c = checkOf(replies[i + 1]!, calls[i + 1]!, `stretch with orient ${o}`);
      const named = refusalsNaming(c, 'fast').filter((x) => x.path === 'items/fast/params/draw/mesh/stretch');
      if (!named.length) fails.push(`orient ${o}: no error issue names fast at items/fast/params/draw/mesh/stretch: ${show(c.raw).slice(0, 600)}`);
    });
    none(fails, 'stretch without orient: velocity');
  }, TIMEOUT);

  it(`${ac(5)} (planted) a stretch by the frame interval instead of shutter differs between 30 and 144 Hz and fails, naming the item`, () => {
    failsNaming(movingProblems(drops('stretch_by_frame_interval')), ['fast', `differs between ${STRETCH.rates[0]} and ${STRETCH.rates[1]} Hz`], 'the planted stretch_by_frame_interval');
  }, TIMEOUT);
});
