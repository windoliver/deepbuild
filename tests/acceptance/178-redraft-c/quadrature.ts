export const COS_CELLS = 32;
export const PHI_CELLS = 64;
export const CELLS = COS_CELLS * PHI_CELLS;
export const DRAWS = 1_000_000;
export const cosEdge = (i: number): number => (2 * i) / COS_CELLS - 1;

const NODES = [-0.96049126870802028342, -0.77459666924148337704, -0.43424374934680255800, 0, 0.43424374934680255800, 0.77459666924148337704, 0.96049126870802028342];
const WEIGHTS = [0.10465622602646726519, 0.26848808986833344073, 0.40139741477596222291, 0.45091653865847414235, 0.40139741477596222291, 0.26848808986833344073, 0.10465622602646726519];
const SIDE = NODES.length;
const LAST = SIDE - 1;
const fifth = (x: number): number => (63 * x ** 5 - 70 * x ** 3 + 15 * x) / 8;
const sixth = (x: number): number => (231 * x ** 6 - 315 * x ** 4 + 105 * x ** 2 - 5) / 16;
const FIFTH = NODES.map((x, k) => WEIGHTS[k]! * fifth(x));
const SIXTH = NODES.map((x, k) => WEIGHTS[k]! * sixth(x));
const STEP_BOUND = 3;
const END_GAP = (1 - NODES[LAST]!) / 2;
const END_SPACING = (NODES[LAST]! - NODES[LAST - 1]!) / 2;
const WIDEST = 0.05;
const GOLDEN = (Math.sqrt(5) - 1) / 2;

const CELL_TOLERANCE = 0.1;
const TOTAL_TOLERANCE = 5e-5;
const AIM = 0.3;
const MOST_ROUNDS = 20;
const MOST_SPANS_A_ROUND = 300_000;
const NEGLIGIBLE = 1e-13;

type Pair = [number, number];
const FIELDS = 17;
const [RING, FROM, TO, SUM, FIFTH_AT, SIXTH_AT, FIRST_AT, LAST_AT, FIRST_SLOPE, LAST_SLOPE] = [0, 1, 2, 3, 5, 7, 9, 11, 13, 15];
interface Line { phi: number; spans: Float64Array }
interface Piece { from: number; to: number; column: number; lines: Line[] }
interface Unread { line: Line; at: number }
interface Fault { size: number; grainy: boolean; cell: number; piece: number; line: number; at: number }
export interface Ask { index: number; directions: Float32Array }
export type Evaluate = (asks: Ask[]) => Float32Array[];
export interface Lobe { lightTolerance: number; grain: number }
export interface Integral { cells: Float64Array; total: number; totalError: number; light: number; lightError: number; converged: boolean; why: string; rounds: number; directions: number }

function measure(out: Float64Array, at: number, values: Float64Array): void {
  const width = out[at + TO]! - out[at + FROM]!;
  for (let c = 0; c < 2; c++) {
    let sum = 0; let five = 0; let six = 0;
    for (let k = 0; k < SIDE; k++) { const v = values[k * 2 + c]!; sum += WEIGHTS[k]! * v; five += FIFTH[k]! * v; six += SIXTH[k]! * v; }
    out[at + SUM + c] = (sum * width) / 2; out[at + FIFTH_AT + c] = (five * width) / 2; out[at + SIXTH_AT + c] = (six * width) / 2;
    out[at + FIRST_AT + c] = values[c]!; out[at + LAST_AT + c] = values[LAST * 2 + c]!;
    out[at + FIRST_SLOPE + c] = (values[2 + c]! - values[c]!) / (END_SPACING * width); out[at + LAST_SLOPE + c] = (values[LAST * 2 + c]! - values[(LAST - 1) * 2 + c]!) / (END_SPACING * width);
  }
}
const blend = (mix: Pair, from: Float64Array, at: number): number => mix[0] * from[at]! + mix[1] * from[at + 1]!;
const mass = (mix: Pair, from: Float64Array, at: number): number => Math.abs(mix[0] * from[at]!) + Math.abs(mix[1] * from[at + 1]!);
const endGap = (from: Float64Array, at: number): number => END_GAP * (from[at + TO]! - from[at + FROM]!);
const withinError = (mix: Pair, from: Float64Array, at: number): number => STEP_BOUND * Math.hypot(blend(mix, from, at + FIFTH_AT), blend(mix, from, at + SIXTH_AT));
function hiddenStep(mix: Pair, before: Float64Array, b: number, after: Float64Array, a: number, grain: number): number {
  const jump = Math.abs(blend(mix, after, a + FIRST_AT) - blend(mix, before, b + LAST_AT));
  const slope = Math.max(Math.abs(blend(mix, before, b + LAST_SLOPE)), Math.abs(blend(mix, after, a + FIRST_SLOPE)));
  const smooth = 3 * (endGap(before, b) + endGap(after, a)) * slope;
  return jump > smooth + grain * Math.max(mass(mix, before, b + LAST_AT), mass(mix, after, a + FIRST_AT)) ? jump : 0;
}

function lineOf(phi: number, spans: [number, number, number][], unread: Unread[]): Line {
  const line = { phi, spans: new Float64Array(spans.length * FIELDS) };
  spans.forEach((span, k) => { line.spans.set(span, k * FIELDS); unread.push({ line, at: k * FIELDS }); });
  return line;
}
function parted(ring: number, from: number, to: number, parts: number, stagger = 0): [number, number, number][] {
  const edge = (k: number): number => (k === 0 ? from : k === parts ? to : from + ((to - from) * (k + stagger)) / parts);
  return Array.from({ length: parts }, (_, k) => [ring, edge(k), edge(k + 1)]);
}
function firstPieces(unread: Unread[]): Piece[] {
  const parts = Math.ceil((2 * Math.PI) / PHI_CELLS / WIDEST); let lines = 0;
  return Array.from({ length: PHI_CELLS * parts }, (_, k) => {
    const edge = (n: number): number => (2 * Math.PI * n) / (PHI_CELLS * parts); const [from, to] = [edge(k), edge(k + 1)];
    return {
      from, to, column: Math.floor(k / parts), lines: NODES.map((x) => {
        const stagger = ((++lines * GOLDEN) % 1) / 2 - 0.25; const spans: [number, number, number][] = [];
        for (let ring = COS_CELLS - 1; ring >= 0; ring--) {
          const [top, bottom] = [Math.acos(cosEdge(ring + 1)), Math.acos(cosEdge(ring))];
          spans.push(...parted(ring, top, bottom, Math.ceil((bottom - top) / WIDEST), stagger));
        }
        return lineOf((from + to) / 2 + (x * (to - from)) / 2, spans, unread);
      }),
    };
  });
}
function directionsOf(unread: Unread[]): Float32Array {
  const out = new Float32Array(unread.length * SIDE * 3); let n = 0;
  for (const { line, at } of unread) {
    const middle = (line.spans[at + FROM]! + line.spans[at + TO]!) / 2; const half = (line.spans[at + TO]! - line.spans[at + FROM]!) / 2;
    const [cosPhi, sinPhi] = [Math.cos(line.phi), Math.sin(line.phi)];
    for (const x of NODES) { const theta = middle + x * half; const sine = Math.sin(theta); out[n++] = sine * cosPhi; out[n++] = sine * sinPhi; out[n++] = Math.cos(theta); }
  }
  return out;
}
function read(unread: Unread[], values: Float32Array): void {
  const weighted = new Float64Array(SIDE * 2);
  unread.forEach(({ line, at }, n) => {
    const middle = (line.spans[at + FROM]! + line.spans[at + TO]!) / 2; const half = (line.spans[at + TO]! - line.spans[at + FROM]!) / 2;
    for (let k = 0; k < SIDE; k++) { const sine = Math.sin(middle + NODES[k]! * half); for (let c = 0; c < 2; c++) weighted[k * 2 + c] = values[(n * SIDE + k) * 2 + c]! * sine; }
    measure(line.spans, at, weighted);
  });
}
function ringsOf(piece: Piece): Float64Array {
  const sums = new Float64Array(COS_CELLS * SIDE * 2); const rings = new Float64Array(COS_CELLS * FIELDS);
  piece.lines.forEach(({ spans }, k) => { for (let at = 0; at < spans.length; at += FIELDS) for (let c = 0; c < 2; c++) sums[(spans[at + RING]! * SIDE + k) * 2 + c]! += spans[at + SUM + c]!; });
  for (let ring = 0; ring < COS_CELLS; ring++) { rings.set([ring, piece.from, piece.to], ring * FIELDS); measure(rings, ring * FIELDS, sums.subarray(ring * SIDE * 2, (ring + 1) * SIDE * 2)); }
  return rings;
}
function faultsOf(pieces: Piece[], rings: Float64Array[], mix: Pair, grain: number): Fault[] {
  const faults: Fault[] = [];
  const add = (size: number, whole: number, cell: number, piece: number, line: number, at: number): void => {
    if (size > NEGLIGIBLE) faults.push({ size, grainy: size <= grain * whole, cell, piece, line, at });
  };
  pieces.forEach((piece, p) => {
    piece.lines.forEach(({ spans }, k) => {
      const share = (WEIGHTS[k]! * (piece.to - piece.from)) / 2; let carried = 0;
      for (let at = 0; at < spans.length; at += FIELDS) {
        const jump = at + FIELDS < spans.length ? hiddenStep(mix, spans, at, spans, at + FIELDS, grain) : 0;
        add(share * (withinError(mix, spans, at) + (carried + jump) * endGap(spans, at)), share * mass(mix, spans, at + SUM), spans[at + RING]! * PHI_CELLS + piece.column, p, k, at);
        carried = jump;
      }
    });
    const here = rings[p]!; const after = rings[(p + 1) % pieces.length]!; const ahead = rings[(p + pieces.length - 1) % pieces.length]!;
    for (let at = 0; at < here.length; at += FIELDS) {
      const jumps = hiddenStep(mix, here, at, after, at, grain) + hiddenStep(mix, ahead, at, here, at, grain);
      add(withinError(mix, here, at) + jumps * endGap(here, at), mass(mix, here, at + SUM), here[at + RING]! * PHI_CELLS + piece.column, p, -1, at);
    }
  });
  return faults;
}

interface Chosen { fault: Fault; excess: number }
function errorOf(faults: Fault[]): number {
  let leaning = 0; let scattered = 0;
  for (const f of faults) if (f.grainy) scattered += f.size ** 2; else leaning += f.size;
  return leaning + Math.sqrt(scattered);
}
function worstUntilWithin(faults: Fault[], limit: number): Chosen[] {
  const sorted = [...faults].sort((a, b) => b.size - a.size); let n = 0;
  let leaning = 0; let scattered = 0;
  for (const f of sorted) if (f.grainy) scattered += f.size ** 2; else leaning += f.size;
  while (n < sorted.length && leaning + Math.sqrt(Math.max(0, scattered)) > limit) { const f = sorted[n++]!; if (f.grainy) scattered -= f.size ** 2; else leaning -= f.size; }
  return sorted.slice(0, n).map((fault) => ({ fault, excess: (fault.size * n) / limit }));
}
type Assessed = Omit<Integral, 'rounds' | 'directions'>;
function assess(pieces: Piece[], { lightTolerance, grain }: Lobe): { integral: Assessed; chosen: Chosen[] } {
  const rings = pieces.map(ringsOf); const cells = new Float64Array(CELLS); let total = 0; let light = 0;
  pieces.forEach((piece, p) => {
    const here = rings[p]!;
    for (let at = 0; at < here.length; at += FIELDS) { cells[here[at + RING]! * PHI_CELLS + piece.column]! += here[at + SUM]!; total += here[at + SUM]!; light += here[at + SUM + 1]!; }
  });
  if (!Number.isFinite(total + light)) return { integral: { cells, total, totalError: 0, light, lightError: 0, converged: true, why: '' }, chosen: [] };
  const chosen: Chosen[] = []; const wide: string[] = [];
  const hold = (faults: Fault[], tolerance: number, what: string): number => {
    const error = errorOf(faults);
    if (error > AIM * tolerance) chosen.push(...worstUntilWithin(faults, (AIM * tolerance) / 2));
    if (error > tolerance) wide.push(`${what} is open by ${(error / tolerance).toPrecision(3)} tolerances`);
    return error;
  };
  const faults = faultsOf(pieces, rings, [1, 0], grain); const byCell: Fault[][] = Array.from({ length: CELLS }, () => []);
  for (const f of faults) byCell[f.cell]!.push(f);
  byCell.forEach((list, cell) => hold(list, (CELL_TOLERANCE * Math.sqrt(Math.max(5, DRAWS * cells[cell]!))) / DRAWS, `cell ${cell}`));
  hold(faults.filter((f) => !f.grainy), TOTAL_TOLERANCE, 'the total');
  const lightError = hold(faultsOf(pieces, rings, [total > 0 ? -light / total : 0, 1], grain), lightTolerance, 'the albedo');
  return { integral: { cells, total, totalError: errorOf(faults), light, lightError, converged: wide.length === 0, why: wide.slice(0, 3).join(', ') }, chosen };
}

const partsFor = (excess: number, most: number): number => Math.min(most, excess > 100 ? 8 : excess > 5 ? 4 : 2);
function refined(pieces: Piece[], chosen: Chosen[], unread: Unread[]): Piece[] {
  const inner = new Map<Line, Map<number, number>>(); const innerSize = new Map<number, number>(); const outer = new Map<number, Chosen>();
  let spans = 0;
  for (const c of [...chosen].sort((a, b) => b.fault.size - a.fault.size)) {
    const { piece, line, at, size } = c.fault;
    if (line < 0) { if ((outer.get(piece)?.fault.size ?? 0) < size) outer.set(piece, c); continue; }
    if (spans > MOST_SPANS_A_ROUND) continue;
    const key = pieces[piece]!.lines[line]!; const parts = partsFor(c.excess, 8); const known = inner.get(key) ?? new Map<number, number>();
    if (!known.has(at)) innerSize.set(piece, (innerSize.get(piece) ?? 0) + size);
    known.set(at, Math.max(parts, known.get(at) ?? 0)); inner.set(key, known); spans += parts;
  }
  return pieces.flatMap((piece, p) => {
    const cut = (line: Line): [number, number, number][][] => {
      const plan = inner.get(line); const out: [number, number, number][][] = [];
      for (let at = 0; at < line.spans.length; at += FIELDS) out.push(parted(line.spans[at + RING]!, line.spans[at + FROM]!, line.spans[at + TO]!, plan?.get(at) ?? 1));
      return out;
    };
    const split = outer.get(p);
    if (split && split.fault.size > (innerSize.get(p) ?? 0) && spans <= MOST_SPANS_A_ROUND) {
      const parts = partsFor(split.excess, 8); const edge = (k: number): number => (k === parts ? piece.to : piece.from + ((piece.to - piece.from) * k) / parts);
      return Array.from({ length: parts }, (_, k) => ({
        from: edge(k), to: edge(k + 1), column: piece.column, lines: NODES.map((x) => {
          const phi = (edge(k) + edge(k + 1)) / 2 + (x * (edge(k + 1) - edge(k))) / 2;
          const nearest = piece.lines.reduce((a, b) => (Math.abs(b.phi - phi) < Math.abs(a.phi - phi) ? b : a)); const plan = cut(nearest).flat();
          spans += plan.length;
          return lineOf(phi, plan, unread);
        }),
      }));
    }
    for (const line of piece.lines) {
      if (!inner.has(line)) continue;
      const plan = cut(line); const old = line.spans; let to = 0;
      const next = new Float64Array(plan.reduce((s, parts) => s + parts.length, 0) * FIELDS);
      plan.forEach((parts, k) => {
        if (parts.length === 1) { next.set(old.subarray(k * FIELDS, (k + 1) * FIELDS), to); to += FIELDS; return; }
        for (const span of parts) { next.set(span, to); unread.push({ line, at: to }); to += FIELDS; }
      });
      line.spans = next;
    }
    return [piece];
  });
}

export function integrate(lobes: Lobe[], evaluate: Evaluate, mostRounds = MOST_ROUNDS): Integral[] {
  const done: Integral[] = []; const spent = lobes.map(() => 0); let shared: Float32Array | null = null;
  let open = lobes.map((lobe, index) => {
    const unread: Unread[] = []; const pieces = firstPieces(unread);
    shared ??= directionsOf(unread);
    return { index, lobe, pieces, unread, directions: shared };
  });
  for (let round = 1; open.length > 0; round++) {
    const values = evaluate(open.map(({ index, directions }) => ({ index, directions })));
    open = open.flatMap(({ index, lobe, pieces, unread, directions }, k) => {
      if (values[k]!.length * 3 !== directions.length * 2) throw new Error(`lobe ${index}: ${values[k]!.length} values for ${directions.length / 3} directions`);
      read(unread, values[k]!);
      spent[index]! += directions.length / 3;
      const { integral, chosen } = assess(pieces, lobe);
      done[index] = { ...integral, rounds: round, directions: spent[index]! };
      if (chosen.length === 0 || round === mostRounds) return [];
      const next: Unread[] = []; const finer = refined(pieces, chosen, next);
      return [{ index, lobe, pieces: finer, unread: next, directions: directionsOf(next) }];
    });
  }
  return done;
}
