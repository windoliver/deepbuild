import type { Outcome } from '@deepbuild/verdicts';
import type { RunCell, RunFile, StatedCell, StatedTable, TableColumn, TableFinding, TableResult } from './types.js';

const RANK: Outcome[] = ['PASS', 'INCONCLUSIVE', 'BLOCKED', 'INVALID', 'FAIL'];

const factorOf = (printed: string): string | undefined => /([0-9]+(?:\.[0-9]+)?)\s*[×x]/.exec(printed)?.[1];
const numberIn = (printed: string): string => /[0-9]+(?:\.[0-9]+)?/.exec(printed)?.[0] ?? '';
const sameAt = (printed: string, value: number): boolean => {
  const stated = numberIn(printed);
  return stated !== '' && Number(stated) === Number(value.toFixed(stated.split('.')[1]?.length ?? 0));
};

function median(repeats: number[]): number {
  const sorted = [...repeats].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function checkTable(table: StatedTable, run: RunFile): TableResult {
  const findings: TableFinding[] = [];
  const lines: string[] = [];
  const flag = (verdict: TableFinding['verdict'], reason: string): void => void findings.push({ verdict, reason });
  const name = (row: string, column: string): string => `the cell ${row} / ${column}`;
  const stated = (row: string, column: string): StatedCell | undefined => table.cells.find((c) => c.row === row && c.column === column);
  const ran = (row: string, column: string): RunCell | undefined => run.cells.find((c) => c.row === row && c.column === column);
  const measuredRatios = new Map<string, { row: string; value: number }[]>();

  for (const row of table.plan.rows) {
    for (const column of table.plan.columns) {
      const cell = stated(row, column.name);
      if (!cell) {
        flag('BLOCKED', `${name(row, column.name)} is planned and the table states no kind for it`);
        continue;
      }
      if (column.kind === 'ratio') judgeRatio(row, column, cell);
      else judgeTimed(row, column, cell);
    }
  }

  function judgeTimed(row: string, column: TableColumn, cell: StatedCell): void {
    const at = name(row, column.name);
    if (cell.kind === 'carried') {
      if (!cell.build) flag('INVALID', `${at} is carried and names no build it was measured on`);
      return;
    }
    const r = ran(row, column.name);
    if (!r) {
      flag('BLOCKED', `the run file holds no result for row ${row}: ${at} is planned`);
      return;
    }
    if ((cell.kind === 'failed') !== (r.failed === true)) flag('FAIL', `${at} is stated ${cell.kind}, and its run ${r.failed ? 'failed' : 'did not fail'}`);
    const projected = cell.kind === 'projected' || r.projected !== undefined;
    if (projected && column.kind === 'measured') flag('FAIL', `${at} prints a projected time${r.projected ? ` (${r.projected.sampled} sampled × ${r.projected.scale})` : ''} in the measured column ${column.name}`);
    if (projected && column.kind === 'projected') {
      if (cell.leavesOut?.length) lines.push(`${at}: ${cell.printed}, a reading projected from the run, leaving out ${cell.leavesOut.join(', ')}`);
      else flag('FAIL', `${at} is projected and doesn't say what it leaves out`);
    }
    if (cell.kind === 'measured' && (cell.n === undefined || !cell.spread)) flag('INVALID', `${at} states no ${cell.n === undefined ? 'n' : 'spread'}`);
    if (cell.n !== undefined) {
      if (!(Number.isInteger(cell.n) && cell.n > 0)) flag('INVALID', `${at} states n = ${cell.n}, so nothing is timed`);
      else if (cell.n !== r.repeats.length) flag('FAIL', `${at} states n = ${cell.n}, and the run file holds ${r.repeats.length} timed repeats`);
    }
    if (cell.spread && r.repeats.length && !(sameAt(cell.spread.min, Math.min(...r.repeats)) && sameAt(cell.spread.max, Math.max(...r.repeats)))) {
      flag('FAIL', `${at} states a spread ${cell.spread.min}–${cell.spread.max}, and its repeats span ${Math.min(...r.repeats)}–${Math.max(...r.repeats)}`);
    }
  }

  function judgeRatio(row: string, column: TableColumn, cell: StatedCell): void {
    const at = name(row, column.name);
    const factor = factorOf(cell.printed);
    if (factor === undefined || !column.ratio) return;
    const sides = [column.ratio.over, column.ratio.under].map((side) => ({ side, cell: stated(row, side), run: ran(row, side) }));
    const unrun = sides.filter((s) => !s.run);
    const carried = unrun.filter((s) => s.cell?.kind === 'carried' && s.cell.build && s.cell.build !== table.build);
    if (carried.length) {
      for (const s of carried) flag('INCONCLUSIVE', `${at} prints ${cell.printed} across two builds: ${s.side} is carried from ${s.cell!.build}, and the table's build is ${table.build}`);
      return;
    }
    if (unrun.length) {
      flag('INVALID', `${at} prints ${cell.printed} with no run behind ${unrun.map((s) => s.side).join(' and ')}`);
      return;
    }
    const [over, under] = sides.map((s) => s.run!) as [RunCell, RunCell];
    if (over.projected || under.projected || over.failed || under.failed) {
      flag('INVALID', `${at} prints ${cell.printed} as measured from a side that isn't measured`);
      return;
    }
    const builds = [...new Set([over.build, under.build, table.build])];
    if (builds.length > 1) {
      flag('INCONCLUSIVE', `${at} prints ${cell.printed} across builds ${builds.join(' and ')}`);
      return;
    }
    if (over.settings !== under.settings) {
      flag('INCONCLUSIVE', `${at} prints ${cell.printed} across settings ${over.settings} and ${under.settings}`);
      return;
    }
    const value = median(over.repeats) / median(under.repeats);
    if (!sameAt(factor, value)) flag('FAIL', `${at} prints ${cell.printed}, and its measured sides give ${value.toFixed(2)}×`);
    const quality = column.ratio.tool ? run.quality?.find((q) => q.row === row && q.column === column.name) : undefined;
    const condition = !column.ratio.tool ? '' : quality ? `, quality ${quality.met ? 'met' : 'not met'} against ${quality.reference}` : `, timing only against ${column.ratio.tool}`;
    lines.push(`${at}: ${cell.printed}, measured ${value.toFixed(2)}×${condition}`);
    measuredRatios.set(column.name, [...(measuredRatios.get(column.name) ?? []), { row, value }]);
  }

  for (const summary of table.summaries ?? []) {
    const ratios = measuredRatios.get(summary.column) ?? [];
    const range = /([0-9]+(?:\.[0-9]+)?)\s*[–-]\s*([0-9]+(?:\.[0-9]+)?)\s*[×x]/.exec(summary.printed);
    const count = /\b([0-9]+) of ([0-9]+)\b/.exec(summary.printed);
    if (range) {
      const [low, high] = [range[1]!, range[2]!];
      const lowest = ratios.reduce<typeof ratios[number] | undefined>((m, r) => (!m || r.value < m.value ? r : m), undefined);
      const highest = ratios.reduce<typeof ratios[number] | undefined>((m, r) => (!m || r.value > m.value ? r : m), undefined);
      if (!lowest || !highest) flag('FAIL', `the summary "${summary.printed}" has no measured ratio in ${summary.column} behind it`);
      else {
        if (!sameAt(low, lowest.value)) flag('FAIL', `the summary "${summary.printed}" starts at ${low}×, and row ${lowest.row} measures ${lowest.value.toFixed(2)}×`);
        if (!sameAt(high, highest.value)) flag('FAIL', `the summary "${summary.printed}" ends at ${high}×, and row ${highest.row} measures ${highest.value.toFixed(2)}×`);
      }
    } else if (count && (Number(count[1]) !== ratios.length || Number(count[2]) !== table.plan.rows.length)) {
      flag('FAIL', `the summary "${summary.printed}" counts ${count[1]} of ${count[2]}, and ${ratios.length} of ${table.plan.rows.length} rows are measured`);
    }
    if (summary.equalQuality) {
      const unmet = table.plan.rows.filter((row) => !run.quality?.some((q) => q.row === row && q.column === summary.column && q.met));
      if (unmet.length) flag('FAIL', `"${summary.printed}" claims equal quality, and the quality condition isn't met on ${unmet.length} of ${table.plan.rows.length} scenes: ${unmet.join(', ')}`);
    }
  }

  const verdict = findings.reduce<Outcome>((v, f) => (RANK.indexOf(f.verdict) > RANK.indexOf(v) ? f.verdict : v), 'PASS');
  return { verdict, findings, lines };
}
