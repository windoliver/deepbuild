export const COS_CELLS = 32;
export const PHI_CELLS = 64;
export const CELLS = COS_CELLS * PHI_CELLS;
export const DRAWS = 1_000_000;
export const cosEdge = (i: number): number => (2 * i) / COS_CELLS - 1;

const NODES = [-0.96049126870802028342, -0.77459666924148337704, -0.43424374934680255800, 0, 0.43424374934680255800, 0.77459666924148337704, 0.96049126870802028342];
const FINE = [0.10465622602646726519, 0.26848808986833344073, 0.40139741477596222291, 0.45091653865847414235, 0.40139741477596222291, 0.26848808986833344073, 0.10465622602646726519];
const COARSE = [0, 5 / 9, 0, 8 / 9, 0, 5 / 9, 0];
const SIDE = NODES.length;
export const NODES_PER_BOX = SIDE * SIDE;
const WIDEST_BOX = 0.04;
const GOLDEN = (Math.sqrt(5) - 1) / 2;
const CELL_TOLERANCE = 0.1;
const AIM = 0.3;
const MOST_ROUNDS = 8;
const COARSE_ROUNDS = 4;
const MOST_BOXES_A_ROUND = 40_000;

interface Box { cell: number; theta: [number, number]; phi: [number, number] }
interface Measured extends Box { pdf: number; pdfByTheta: number; pdfByPhi: number; light: number; lightByTheta: number; lightByPhi: number }
export interface Ask { index: number; directions: Float32Array }
export type Evaluate = (asks: Ask[]) => Float32Array[];
export interface Integral { cells: Float64Array; total: number; totalError: number; light: number; lightError: number; converged: boolean; why: string; rounds: number; directions: number }

function pieces([from, to]: [number, number], n: number, stagger = 0): [number, number][] {
  const at = (k: number): number => (k === n ? to : k === 0 ? from : from + ((to - from) * (k + stagger)) / n);
  return Array.from({ length: n }, (_, k) => [at(k), at(k + 1)]);
}
function split(box: Box, thetaParts: number, phiParts: number, staggerOf = (_: number): number => 0): Box[] {
  return pieces(box.phi, phiParts).flatMap((phi, k) => pieces(box.theta, thetaParts, staggerOf(k)).map((theta) => ({ cell: box.cell, theta, phi })));
}
function firstBoxes(): Box[] {
  const boxes: Box[] = [];
  for (let i = 0; i < COS_CELLS; i++) {
    const theta: [number, number] = [Math.acos(cosEdge(i + 1)), Math.acos(cosEdge(i))];
    const widestSine = theta[0] < Math.PI / 2 && theta[1] > Math.PI / 2 ? 1 : Math.max(Math.sin(theta[0]), Math.sin(theta[1]));
    for (let j = 0; j < PHI_CELLS; j++) {
      const phi: [number, number] = [(2 * Math.PI * j) / PHI_CELLS, (2 * Math.PI * (j + 1)) / PHI_CELLS];
      const staggerOf = (k: number): number => (((j + k / 8) * GOLDEN) % 1) / 2 - 0.25;
      boxes.push(...split({ cell: i * PHI_CELLS + j, theta, phi }, Math.ceil((theta[1] - theta[0]) / WIDEST_BOX), Math.ceil(((phi[1] - phi[0]) * widestSine) / WIDEST_BOX), staggerOf));
    }
  }
  return boxes;
}
function directionsOf(boxes: Box[]): Float32Array {
  const out = new Float32Array(boxes.length * NODES_PER_BOX * 3);
  let at = 0;
  for (const { theta, phi } of boxes) {
    for (const a of NODES) {
      const t = (theta[0] + theta[1]) / 2 + (a * (theta[1] - theta[0])) / 2; const sine = Math.sin(t); const cosine = Math.cos(t);
      for (const b of NODES) {
        const p = (phi[0] + phi[1]) / 2 + (b * (phi[1] - phi[0])) / 2;
        out[at++] = sine * Math.cos(p); out[at++] = sine * Math.sin(p); out[at++] = cosine;
      }
    }
  }
  return out;
}
function measured(boxes: Box[], values: Float32Array): Measured[] {
  return boxes.map((box, k) => {
    const area = ((box.theta[1] - box.theta[0]) * (box.phi[1] - box.phi[0])) / 4;
    const sum = [0, 0, 0, 0, 0, 0];
    for (let a = 0; a < SIDE; a++) {
      const sine = area * Math.sin((box.theta[0] + box.theta[1]) / 2 + (NODES[a]! * (box.theta[1] - box.theta[0])) / 2);
      for (let c = 0; c < 2; c++) {
        let fine = 0; let coarse = 0;
        for (let b = 0; b < SIDE; b++) {
          const v = values[((k * SIDE + a) * SIDE + b) * 2 + c]!;
          fine += FINE[b]! * v; coarse += COARSE[b]! * v;
        }
        sum[c * 3]! += sine * FINE[a]! * fine; sum[c * 3 + 1]! += sine * COARSE[a]! * fine; sum[c * 3 + 2]! += sine * FINE[a]! * coarse;
      }
    }
    const [pdf, pdfT, pdfP, light, lightT, lightP] = sum as [number, number, number, number, number, number];
    return { ...box, pdf, pdfByTheta: pdf - pdfT, pdfByPhi: pdf - pdfP, light, lightByTheta: light - lightT, lightByPhi: light - lightP };
  });
}

interface Weighed { box: Measured; byTheta: number; byPhi: number }
const sizeOf = (w: Weighed): number => Math.hypot(w.byTheta, w.byPhi);
const together = (list: Weighed[]): number => Math.sqrt(list.reduce((s, w) => s + sizeOf(w) ** 2, 0));
function worstUntilWithin(list: Weighed[], limit: number): Weighed[] {
  const sorted = [...list].sort((a, b) => sizeOf(b) - sizeOf(a));
  let left = sorted.reduce((s, w) => s + sizeOf(w) ** 2, 0); let n = 0;
  while (n < sorted.length && left > limit * limit) left -= sizeOf(sorted[n++]!) ** 2;
  return sorted.slice(0, n);
}
function assess(boxes: Measured[], lightTolerance: number): { integral: Omit<Integral, 'rounds' | 'directions'>; open: Weighed[] } {
  const cells = new Float64Array(CELLS); const byCell: Measured[][] = Array.from({ length: CELLS }, () => []);
  let light = 0; let total = 0;
  for (const b of boxes) { cells[b.cell]! += b.pdf; total += b.pdf; light += b.light; byCell[b.cell]!.push(b); }
  const open: Weighed[] = []; const wide: string[] = [];
  if (!Number.isFinite(total + light)) return { integral: { cells, total, totalError: 0, light, lightError: 0, converged: true, why: '' }, open };
  let totalSquared = 0;
  byCell.forEach((list, cell) => {
    const tolerance = (CELL_TOLERANCE * Math.sqrt(Math.max(1, DRAWS * cells[cell]!))) / DRAWS;
    const weighed = list.map((box) => ({ box, byTheta: box.pdfByTheta / tolerance, byPhi: box.pdfByPhi / tolerance }));
    const error = together(weighed); totalSquared += (error * tolerance) ** 2;
    if (error > AIM) open.push(...worstUntilWithin(weighed, AIM / 2));
    if (error > 1) wide.push(`cell ${cell} is open by ${error.toPrecision(3)} tolerances`);
  });
  const ratio = total > 0 ? light / total : 0;
  const weighed = boxes.map((box) => ({ box, byTheta: (box.lightByTheta - ratio * box.pdfByTheta) / lightTolerance, byPhi: (box.lightByPhi - ratio * box.pdfByPhi) / lightTolerance }));
  const lightError = together(weighed);
  if (lightError > AIM) open.push(...worstUntilWithin(weighed, AIM / 2));
  if (lightError > 1) wide.push(`the albedo is open by ${lightError.toPrecision(3)} tolerances`);
  return { integral: { cells, total, totalError: Math.sqrt(totalSquared), light, lightError: lightError * lightTolerance, converged: wide.length === 0, why: wide.slice(0, 3).join(', ') }, open };
}
function refined(open: Weighed[], round: number): { gone: Set<Measured>; boxes: Box[] } {
  const worst = new Map<Measured, Weighed>();
  for (const w of open) if (!worst.has(w.box) || sizeOf(worst.get(w.box)!) < sizeOf(w)) worst.set(w.box, w);
  const gone = new Set<Measured>(); const boxes: Box[] = [];
  for (const w of [...worst.values()].sort((a, b) => sizeOf(b) - sizeOf(a))) {
    if (boxes.length >= MOST_BOXES_A_ROUND) break;
    const parts = sizeOf(w) > 30 || round >= COARSE_ROUNDS ? 4 : 2; const theta = Math.abs(w.byTheta); const phi = Math.abs(w.byPhi);
    gone.add(w.box);
    boxes.push(...split(w.box, theta >= 0.2 * phi ? parts : 1, phi >= 0.2 * theta ? parts : 1));
  }
  return { gone, boxes };
}

export function integrate(lightTolerances: number[], evaluate: Evaluate, mostRounds = MOST_ROUNDS): Integral[] {
  const start = firstBoxes(); const shared = directionsOf(start);
  const kept: Measured[][] = lightTolerances.map(() => []);
  const done: Integral[] = [];
  let asks = lightTolerances.map((_, index) => ({ index, directions: shared, boxes: start }));
  const spent = lightTolerances.map(() => 0);
  for (let round = 1; asks.length > 0; round++) {
    const values = evaluate(asks.map(({ index, directions }) => ({ index, directions })));
    const next: typeof asks = [];
    asks.forEach(({ index, directions, boxes }, k) => {
      if (values[k]!.length !== boxes.length * NODES_PER_BOX * 2) throw new Error(`case ${index}: ${values[k]!.length} values for ${boxes.length * NODES_PER_BOX} directions`);
      kept[index] = kept[index]!.concat(measured(boxes, values[k]!));
      spent[index]! += directions.length / 3;
      const { integral, open } = assess(kept[index]!, lightTolerances[index]!);
      done[index] = { ...integral, rounds: round, directions: spent[index]! };
      if (open.length === 0 || round === mostRounds) return;
      const { gone, boxes: finer } = refined(open, round);
      kept[index] = kept[index]!.filter((b) => !gone.has(b));
      next.push({ index, directions: directionsOf(finer), boxes: finer });
    });
    asks = next;
  }
  return done;
}
