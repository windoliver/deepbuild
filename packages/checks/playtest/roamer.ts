import { createHash } from 'node:crypto';
import { goalTest, pathOf, rowAt, rowReads, selfRow, type PlayIface, type Row } from './iface.ts';
import type { PlayAnswer, PlayRun, RoamerParams } from './types.ts';

type Entries = Record<string, unknown>[];
type V3 = [number, number, number];
export type FindingKind = 'fell' | 'trapped' | 'unreached' | 'trap';
export interface Finding { run: string; seed: number; kind: FindingKind; step?: number; cell?: number[]; nodes?: number[]; track: Entries }

interface Cell { key: string; cell: number[]; step: number; track: Entries; chosen: number; seen: number; stayed: number; left: boolean; trapped: boolean }

const ROUND_STEPS = 60;
const TRAP_ROUNDS = 8;
const FRONTIER = 10;
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

function draw(seed: number, round: number, salt = 0): number {
  const b = Buffer.alloc(16);
  b.writeBigUInt64LE(BigInt(seed));
  b.writeUInt32LE(round, 8);
  b.writeUInt32LE(salt, 12);
  return Number(createHash('sha256').update(b).digest().readBigUInt64BE(0) >> 11n) / 2 ** 53;
}

export function unitAt(units: unknown, row: number): V3 | undefined {
  if (!Array.isArray(units)) return undefined;
  const p = Array.isArray(units[0]) ? units[row] : row === 0 ? units : undefined;
  return Array.isArray(p) && p.length >= 3 ? [Number(p[0]), Number(p[1]), Number(p[2])] : undefined;
}

export class Roam {
  readonly path: string;
  readonly row: Row;
  private readonly tracked: ReturnType<typeof goalTest>[];
  readonly values: string[];
  readonly params: RoamerParams;

  constructor(params: RoamerParams, iface: PlayIface) {
    this.params = params;
    const space = iface.space!;
    this.path = pathOf(space.units.pos);
    this.row = selfRow(space.units);
    this.tracked = (params.track ?? []).map((e) => goalTest(e, iface));
    this.values = [...new Set([this.path, ...rowReads(this.row), ...this.tracked.flatMap((t) => t.reads)])];
  }

  cellOf(q: V3): number[] {
    const { cell_m: c, band_m: b } = this.params;
    return [Math.floor(q[0] / c + 1e-9), Math.floor(q[1] / b + 1e-9), Math.floor(q[2] / c + 1e-9)];
  }

  leaves(q: V3): string | undefined {
    const { kill_y: kill, bounds } = this.params;
    if (q[1] < kill) return `below kill_y ${kill}`;
    if (q.some((v, i) => v < bounds.min[i]! || v > bounds.max[i]!)) return `outside the bounds [${bounds.min.join(', ')}] to [${bounds.max.join(', ')}]`;
    return undefined;
  }

  fellAt(at: (V3 | undefined)[], from = 0): number {
    const k = at.findIndex((q, i) => i >= from && q !== undefined && q[1] < this.params.kill_y);
    return k >= 0 ? k : at.findIndex((q, i) => i >= from && q !== undefined && this.leaves(q) !== undefined);
  }

  async run(test: string, seed: number, budget: number, play: (run: Pick<PlayRun, 'bot' | 'roam' | 'track' | 'span' | 'values'>) => Promise<PlayAnswer>): Promise<{ first: PlayAnswer; findings: Finding[] }> {
    const roundSteps = this.params.round_steps ?? ROUND_STEPS;
    const trapRounds = this.params.trap_rounds ?? TRAP_ROUNDS;
    const archive = new Map<string, Cell>();
    const findings: Finding[] = [];
    const found = new Set<FindingKind>();
    const bot = { roamer: this.params };
    let fall: { track: PlayAnswer['entries']; from: number; cell: number[] } | undefined;
    const read = (a: PlayAnswer, from: number, home?: Cell): boolean => {
      let left = false;
      const seen = new Set<Cell>();
      const at = a.values[this.path] ?? [];
      for (let k = from; k < at.length; k++) {
        const q = unitAt(at[k], rowAt(this.row, a.values, k));
        if (!q) continue;
        const cell = this.cellOf(q);
        if (this.leaves(q)) {
          if (!found.has('fell')) {
            found.add('fell');
            fall = { track: a.entries, from: k, cell };
          }
          break;
        }
        if (home && (cell[0] !== home.cell[0] || cell[2] !== home.cell[2])) left = true;
        const key = [...cell, ...this.tracked.map((t) => Number(t.at(a.values, k)))].join(',');
        const had = archive.get(key);
        const c = had ?? { key, cell, step: k, track: a.entries, chosen: 0, seen: 0, stayed: 0, left: false, trapped: false };
        if (!had) archive.set(key, c);
        else if (k < had.step) Object.assign(had, { step: k, track: a.entries });
        if (!seen.has(c)) {
          seen.add(c);
          c.seen++;
        }
      }
      if (a.trap && !found.has('trap')) {
        found.add('trap');
        const k = Number(a.trap['step']);
        findings.push({ run: test, seed, kind: 'trap', step: k, track: a.entries });
      }
      return left;
    };
    const fallen = async (): Promise<void> => {
      if (!fall) return;
      const { track, from, cell } = fall;
      fall = undefined;
      const a = await play({ track, span: { steps: from + 1 + roundSteps }, values: this.values });
      const at = (a.values[this.path] ?? []).map((v, k) => unitAt(v, rowAt(this.row, a.values, k)));
      const k = this.fellAt(at, from);
      const q = at[k];
      findings.push({ run: test, seed, kind: 'fell', step: q ? k : from, cell: q ? this.cellOf(q) : cell, track });
    };
    const first = await play({ bot, roam: { from: 0, round: 0 }, span: { steps: Math.min(roundSteps, budget) }, values: this.values });
    read(first, 0);
    await fallen();
    let spent = first.steps;
    const nodeCells = new Set((first.roamer?.nodes ?? []).filter((p) => !this.leaves(p)).map((p) => this.cellOf(p).join(',')));
    for (let round = 1; spent < budget; round++) {
      const open = [...archive.values()].filter((c) => c.step + 1 < budget && !c.trapped);
      if (!open.length) break;
      const covered = new Set([...archive.values()].map((c) => c.cell.join(',')));
      const missing = (c: Cell): number[][] => AROUND.map(([dx, dz]) => [c.cell[0]! + dx, c.cell[1]!, c.cell[2]! + dz]).filter((q) => nodeCells.has(q.join(',')) && !covered.has(q.join(',')));
      const c = open.find((x) => x.stayed > 0 && !x.left) ?? this.weighted(open, missing, draw(seed, round));
      const n = Math.min(roundSteps, budget - spent, budget - c.step - 1);
      const aims = missing(c);
      const to = aims[Math.floor(draw(seed, round, 1) * aims.length)];
      const toward = to && [(to[0]! + 0.5) * this.params.cell_m, (to[2]! + 0.5) * this.params.cell_m];
      const a = await play({ bot, roam: { from: c.step, round, ...(toward ? { toward } : {}) }, track: c.track, span: { steps: c.step + 1 + n }, values: this.values });
      spent += n;
      c.chosen++;
      const left = read(a, c.step + 1, c);
      await fallen();
      if (left) c.left = true;
      else if (!c.left && ++c.stayed >= trapRounds) {
        c.trapped = true;
        findings.push({ run: test, seed, kind: 'trapped', step: c.step, cell: c.cell, track: c.track });
      }
    }
    const covered = new Set([...archive.values()].map((c) => c.cell.slice(0, 3).join(',')));
    const nodes = (first.roamer?.nodes ?? []).flatMap((p, i) => (!this.leaves(p) && !covered.has(this.cellOf(p).join(',')) ? [i] : []));
    if (nodes.length) findings.push({ run: test, seed, kind: 'unreached', nodes, track: [] });
    return { first, findings };
  }

  private weighted(cells: Cell[], missing: (c: Cell) => number[][], r: number): Cell {
    const w = cells.map((c) => (1 + FRONTIER * missing(c).length) / ((c.chosen + 1) ** 2 * Math.sqrt(c.seen + 1)));
    let left = r * w.reduce((s, v) => s + v, 0);
    for (const [i, c] of cells.entries()) {
      left -= w[i]!;
      if (left < 0) return c;
    }
    return cells.at(-1)!;
  }

  async reproduces(f: Finding, play: (run: Pick<PlayRun, 'track' | 'span' | 'values'>) => Promise<PlayAnswer>): Promise<string | undefined> {
    if (f.kind === 'unreached' || f.step === undefined) return undefined;
    const a = await play({ track: f.track, span: { steps: f.step + 1 }, values: this.values });
    const at = (a.values[this.path] ?? []).map((v, k) => unitAt(v, rowAt(this.row, a.values, k)));
    if (f.kind === 'trap') return Number(a.trap?.['step']) === f.step ? undefined : `traps ${a.trap ? `at step ${String(a.trap['step'])}` : 'at no step'}`;
    if (f.kind === 'fell') {
      const k = this.fellAt(at);
      return k === f.step ? undefined : `leaves the level ${k < 0 ? 'at no step' : `first at step ${k}`}`;
    }
    const q = at[f.step];
    const cell = q && this.cellOf(q);
    return cell && cell.every((v, i) => v === f.cell?.[i]) ? undefined : `puts the unit in cell [${cell?.join(', ') ?? 'none'}] at step ${f.step}`;
  }
}
