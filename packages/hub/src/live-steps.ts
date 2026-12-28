import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { parentPort, workerData } from 'node:worker_threads';
import { Logic, framesOf, obj, stepMs, type Obj } from './live-play.js';

interface Settled { request: number; template: string; state: string; sha256: string | null }
const { bin, planted, piece, steps, waits } = workerData as { bin: string; planted: string[]; piece: Obj; steps: number; waits: boolean };
const port = parentPort!;
const settled: Settled[] = [];
const waiting = new Map<number, () => void>();
port.on('message', (s: Settled) => {
  settled.push(s);
  waiting.get(s.request)?.();
});

async function play(logic: Logic): Promise<Obj> {
  const opened = await logic.call({ call: 'open', piece });
  if (opened.ok !== true) return { status: 'refused', refusal: opened };
  const session = String(opened.session);
  const out: { step: number; ns: number }[] = [];
  const frames: { step: number; frame: string }[] = [];
  let track: unknown = [];
  const len = stepMs(piece);
  const start = performance.now();
  for (let k = 0; k < steps; k++) {
    const wait = start + k * len - performance.now();
    if (wait > 0) await sleep(wait);
    for (const a of settled.splice(0)) {
      const now = Date.now() * 1000;
      const appended = await logic.call({ call: 'append', session, arrived: now, entry: { reading: `reading:${a.template}`, value: { request: a.request, state: a.state, sha256: a.sha256 }, as_of: now } });
      if (appended.ok !== true) return { status: 'failed', step: k, reason: appended };
      port.postMessage({ recorded: { request: a.request, state: a.state, sha256: a.sha256, step: k } });
    }
    const began = performance.now();
    const r = await logic.call({ call: 'step', session, to: k });
    if (r.ok !== true) return { status: 'failed', step: k, reason: r };
    const asks = (Array.isArray(r.asks) ? r.asks : []).map(obj);
    if (asks.length) port.postMessage({ asks });
    if (waits) await Promise.all(asks.map((a) => new Promise<void>((answered) => waiting.set(Number(a.request), answered))));
    out.push({ step: k, ns: Math.round((performance.now() - began) * 1e6) });
    frames.push(...framesOf(r.steps));
    track = r.track;
  }
  return { status: 'done', steps: out, frames, track };
}

const logic = Logic.start(bin, planted);
port.postMessage({ end: await play(logic).finally(() => logic.close()) });
