import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AC, NODE, OCCT, TIMEOUT, USD, hubOf, proof, statusOf, type World } from './helpers.ts';
import { fetchPinned, installReal, measured, onReferenceMac, pins, runFile, type Pin } from './real.ts';

const TRIANGLES = 100_000;
const SAMPLER = fileURLToPath(new URL('./rss-peak.mjs', import.meta.url));

async function peakWhile<T>(w: World, work: Promise<T>): Promise<{ value: T; peak: number }> {
  const sampler = spawn(NODE, [SAMPLER, String(w.hub.pid), String(TIMEOUT)], { stdio: ['ignore', 'pipe', 'ignore'] });
  let out = '';
  sampler.stdout!.setEncoding('utf8').on('data', (d: string) => (out += d));
  const closed = new Promise<void>((resolve) => sampler.on('close', () => resolve()));
  let value: T;
  try { value = await work; } finally { if (sampler.pid) process.kill(sampler.pid, 'SIGTERM'); await closed; }
  const lines = out.trim().split('\n').filter(Boolean);
  return { value, peak: Number(lines[lines.length - 1] ?? 0) };
}

describe(`${AC[10]} Budgets on the reference Mac: a body of up to 100,000 triangles through Open CASCADE under 10 s, a usd-brep container start adds under 15 s, the job under 2 GB`, () => {
  it(`${AC[10]} the pinned servo through ${OCCT} at ${TRIANGLES} triangles or fewer a body takes under 10 s and under 2 GB, and through ${USD} under 15 s more`, async () => {
    onReferenceMac();
    const bytes = await fetchPinned('servo', pins().servo as Pin);
    const w = await hubOf('budget');
    await installReal(w, OCCT);
    await installReal(w, USD);
    const occt = await peakWhile(w, runFile(w, OCCT, 'servo.step', bytes, { from: 'step', max_triangles: TRIANGLES }));
    expect(statusOf(occt.value.outcome), occt.value.outcome.text.slice(0, 1200)).toBe('done');
    measured(w, occt.value);
    const usd = await peakWhile(w, runFile(w, USD, 'servo.step', bytes, { from: 'step', max_triangles: TRIANGLES }));
    const load = execFileSync('uptime', { encoding: 'utf8' }).trim();
    proof('ac10-budgets.json', { occt_ms: occt.value.ms, usd_ms: usd.value.ms, occt_peak: occt.peak, usd_peak: usd.peak, load });
    expect(occt.value.ms, `the Open CASCADE job, under ${load}`).toBeLessThan(10_000);
    expect(occt.peak, 'the Open CASCADE job\'s processes').toBeLessThan(2 * 1024 ** 3);
    expect(statusOf(usd.value.outcome), usd.value.outcome.text.slice(0, 1200)).toBe('done');
    expect(usd.value.ms - occt.value.ms, `the usd-brep container start, under ${load}`).toBeLessThan(15_000);
    expect(usd.peak, 'the usd-brep job\'s processes').toBeLessThan(2 * 1024 ** 3);
  }, TIMEOUT);
});
