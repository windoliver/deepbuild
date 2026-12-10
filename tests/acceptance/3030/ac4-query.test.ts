import { describe, it } from 'vitest';
import { THIRTEEN, boxUnderASun, brief, costOf, isObject, none, passRow, presented, totals, useDeepShow, useScratch, withEveryPass, type JsonObject } from './helpers.ts';

const deepShow = useDeepShow();
const scratch = useScratch();
const FULL_SCREEN: [number, number] = [3024, 1964];

function rowFailures(): string[] {
  const costed = costOf(deepShow(), scratch(), withEveryPass(boxUnderASun('Every pass on', [1280, 720])));
  presented(costed, 'the scene with every pass on');
  const rows = (Array.isArray(costed.cost['rows']) ? costed.cost['rows'] : []).filter(isObject);
  const sum = (k: string): number => rows.reduce((s, r) => s + (typeof r[k] === 'number' ? r[k] : 0), 0);
  const t = totals(costed.cost);
  const out: string[] = [];
  if (Math.abs(sum('gpu_ms') - t.gpuMs) > 1e-6 * Math.max(1, t.gpuMs)) out.push(`the rows' GPU time sums to ${sum('gpu_ms')} ms, not the estimate's ${t.gpuMs} ms`);
  if (Math.abs(sum('gpu_mb') - t.gpuMb) > 1e-6 * Math.max(1, t.gpuMb)) out.push(`the rows' GPU memory sums to ${sum('gpu_mb')} MB, not the estimate's ${t.gpuMb} MB`);
  for (const pass of THIRTEEN) {
    const row = passRow(costed.cost, pass);
    console.log(`AC4 ${pass}: ${brief(row, 300)}`);
    if (row === null) out.push(`cost lists no row for ${pass}`);
    else if (!(typeof row['gpu_ms'] === 'number' && row['gpu_ms'] > 0)) out.push(`cost lists ${pass} at ${String(row['gpu_ms'])} ms of GPU`);
  }
  return out;
}

function overBudget(shown: JsonObject): JsonObject | undefined {
  const issues = Array.isArray(shown['issues']) ? shown['issues'] : [];
  return issues.find((i): i is JsonObject => isObject(i) && i['code'] === 'over_budget');
}

function refusalFailures(): string[] {
  const plain = costOf(deepShow(), scratch(), boxUnderASun('Showpiece box', FULL_SCREEN, 'showpiece'));
  const every = costOf(deepShow(), scratch(), withEveryPass(boxUnderASun('Showpiece with every pass on', FULL_SCREEN, 'showpiece')));
  console.log(`AC4 at 3024 × 1964: the plain box ${String(plain.shown['outcome'])} at ${brief(plain.cost['totals'])}; every pass on ${String(every.shown['outcome'])} at ${brief(every.cost['totals'])}`);
  const out: string[] = [];
  if (plain.shown['outcome'] !== 'presented' || overBudget(plain.shown)) out.push(`the showpiece box without the passes isn't under its class: ${brief(plain.shown, 2000)}`);
  const over = overBudget(every.shown);
  console.log(`AC4 every pass on: over_budget ${brief(over, 1500)}`);
  if (every.shown['outcome'] !== 'refused') out.push(`the showpiece with every pass on is ${String(every.shown['outcome'])}, not refused`);
  if (!over) return [...out, `no over_budget issue: ${brief(every.shown['issues'], 2000)}`];
  const top = Array.isArray(over['ids']) ? over['ids'] : [];
  if (top.length > 3) out.push(`the refusal's top three lists ${top.length}`);
  if (!top.some((id) => typeof id === 'string' && (THIRTEEN as readonly string[]).includes(id))) out.push(`the refusal's top three ${brief(top)} names none of ${THIRTEEN.join(', ')}`);
  return out;
}

describe('AC4 deep_query cost lists each pass the scene turns on, and the refusal can name one', () => {
  it('AC4 deep_query cost on the scene with every pass on lists each of the 13 passes with GPU time above 0, the rows summing to the estimate', () => {
    none(rowFailures(), 'cost on the scene with every pass on');
  });

  it('AC4 a showpiece at 3024 × 1964 that only its passes put over its class is refused, naming one of them among its top three', () => {
    none(refusalFailures(), 'the refusal of the showpiece with every pass on');
  });
});
