import { join } from 'node:path';
import { expect } from 'vitest';
import {
  FULL, bundleFailures, done, exportOnce, none, play, stagesDoc, useFileTemp, useShow, webReceiptOf, type Played, type Tab,
} from '../172/helpers.ts';

export { TIMEOUT, none } from '../172/helpers.ts';
export type { Played, Tab };

export const PIECE = 'the piece with stages (#172 stagesDoc: 16 s, stages opening 0 s, rising 4 s, summit 8 s, descent 12 s)';

const INSTRUMENT = `(() => {
  const s = { frames: [], events: [], frame: -1, waiters: [], player: null, home: null, next: null };
  Object.defineProperty(window, '__deep5448', { value: s });
  const raf = window.requestAnimationFrame.bind(window);
  const mark = (kind, extra) => s.events.push({ kind, frame: s.frame, ...(extra || {}) });
  const sentinel = (ts) => {
    s.frame = ts;
    s.frames.push(ts);
    const due = s.waiters.splice(0);
    for (const w of due) { if (s.frames.length >= w.until) w.done(); else s.waiters.push(w); }
    raf(sentinel);
  };
  raf(sentinel);
  window.requestAnimationFrame = (cb) => { mark('raf'); return raf((ts) => { s.frame = ts; cb(ts); }); };
  const pads = navigator.getGamepads ? navigator.getGamepads.bind(navigator) : null;
  if (pads) navigator.getGamepads = () => { mark('pad'); return pads(); };
  if (window.GPUQueue) {
    const submit = GPUQueue.prototype.submit;
    GPUQueue.prototype.submit = function (buffers) { mark('submit'); return submit.call(this, buffers); };
  }
  s.after = (n) => new Promise((done) => s.waiters.push({ until: s.frames.length + n, done }));
  s.between = () => new Promise((done) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); done(); }; c.port2.postMessage(0); });
  s.settle = async (n) => { await s.after(n); await s.between(); return s.frames.length; };
  s.read = (a, b) => { const frames = s.frames.slice(a, b); const set = new Set(frames); return { frames, events: s.events.filter((e) => set.has(e.frame)) }; };
  s.window = async (n) => { const a = s.frames.length; const b = await s.settle(n); return s.read(a, b); };
  s.count = (kind) => s.events.filter((e) => e.kind === kind).length;
  s.since = (kind, from) => s.events.filter((e) => e.kind === kind).slice(from);
  s.until = async (test, n) => { for (let left = n; left > 0 && !test(); left -= 1) await s.after(1); await s.between(); return test(); };
  s.watch = (p) => {
    s.player = p; s.home = p.parentNode; s.next = p.nextSibling;
    for (const kind of ['timeupdate', 'ended', 'stagechange']) p.addEventListener(kind, () => mark(kind, { t: p.currentTime, stage: p.stage }));
  };
  s.detach = () => s.player.remove();
  s.attach = () => s.home.insertBefore(s.player, s.next && s.next.parentNode === s.home ? s.next : null);
})();`;

export interface Event { kind: string; frame: number; t?: number; stage?: string | null }
export interface Span { frames: number[]; events: Event[] }

export const perFrame = (w: Span, kind: string): number[] => w.frames.map((f) => w.events.filter((e) => e.kind === kind && e.frame === f).length);
export const total = (w: Span, kind: string): number => perFrame(w, kind).reduce((a, b) => a + b, 0);

export function atMostOnePerFrame(w: Span, kinds: readonly string[], where: string): string[] {
  const f: string[] = [];
  for (const kind of kinds) {
    const counts = perFrame(w, kind);
    const over = counts.map((c, i) => ({ c, i })).filter((x) => x.c > 1);
    if (over.length) f.push(`${where}: ${kind} came more than once in ${over.length} of ${counts.length} animation frames (per frame: ${counts.join(',')})`);
  }
  return f;
}

export function playing(w: Span, where: string): string[] {
  const end = w.frames.findIndex((f) => w.events.some((e) => e.kind === 'ended' && e.frame === f));
  const counts = perFrame(w, 'timeupdate').slice(0, end < 0 ? undefined : end + 1);
  const once = counts.filter((c) => c >= 1).length;
  return once * 2 >= counts.length ? [] : [`${where}: playback updated in only ${once} of ${counts.length} animation frames before any end (per frame: ${counts.join(',')}), so the player is not playing`];
}

export function still(w: Span, kinds: readonly string[], where: string): string[] {
  return kinds.map((k) => [k, total(w, k)] as const).filter(([, n]) => n > 0).map(([k, n]) => `${where}: ${n} ${k} over ${w.frames.length} animation frames, want none (per frame: ${perFrame(w, k).join(',')})`);
}

export function drawsWithin(w: Span, most: number, where: string): string[] {
  const counts = perFrame(w, 'submit');
  return counts.some((c) => c > most) ? [`${where}: the GPU queue took ${counts.join(',')} submits per animation frame, more than the ${most} a frame of steady single playback takes`] : [];
}

export const mostPerFrame = (w: Span, kind: string): number => Math.max(0, ...perFrame(w, kind));

interface Raw { cdp: { send(method: string, params?: Record<string, unknown>, session?: string, timeoutMs?: number): Promise<Record<string, unknown>> }; session: string }
const raw = (tab: Tab): Raw => tab as unknown as Raw;
const pause = (ms: number): Promise<void> => new Promise((go) => setTimeout(go, ms)); // deadline: spaces the polls of a bounded wait for the reloaded page's instrumentation

const INPUT = /^(?:pointer|mouse|key|touch|wheel|click|dblclick|auxclick|contextmenu|gamepad)/;

export async function inputListeners(tab: Tab): Promise<string[]> {
  const { cdp, session } = raw(tab);
  const found: string[] = [];
  for (const target of ['document', 'window']) {
    const r = await cdp.send('Runtime.evaluate', { expression: target, objectGroup: 'deep5448' }, session);
    const objectId = (r['result'] as { objectId?: string } | undefined)?.objectId;
    expect(objectId, `the page answers its ${target} as an object`).toBeTruthy();
    const l = await cdp.send('DOMDebugger.getEventListeners', { objectId }, session);
    for (const x of (l['listeners'] as { type: string; useCapture: boolean }[] | undefined) ?? []) if (INPUT.test(x.type)) found.push(`${target} ${x.type}${x.useCapture ? ' (capture)' : ''}`);
  }
  await cdp.send('Runtime.releaseObjectGroup', { objectGroup: 'deep5448' }, session);
  return found.sort();
}

export function usePiece(): { withPage: <T>(what: string, use: (page: Played) => Promise<T>) => Promise<T> } {
  const shows = useShow([FULL]);
  const keep = useFileTemp();
  let out = '';
  const piece = (): string => {
    if (out) return out;
    const folder = join(keep(), 'bundle');
    const reply = exportOnce(shows(FULL), keep(), stagesDoc(), folder, PIECE);
    const receipt = webReceiptOf(reply, PIECE);
    none(bundleFailures(folder, receipt, `${PIECE}'s bundle`), `${PIECE}: the bundle holds every file its receipt names, each by its hash`);
    out = folder;
    return out;
  };
  const withPage = async <T>(what: string, use: (page: Played) => Promise<T>): Promise<T> => {
    const page = await play(piece());
    try {
      const { cdp, session } = raw(page.tab);
      await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: INSTRUMENT }, session);
      await cdp.send('Page.reload', { ignoreCache: true }, session);
      const until = Date.now() + 60_000; // deadline: the reloaded page runs its instrumentation within a minute or the test fails
      let ok = false;
      while (!ok && Date.now() < until) {
        ok = await page.tab.evaluate<boolean>('!!window.__deep5448').catch(() => false);
        if (!ok) await pause(50);
      }
      expect(ok, `${what}: the reloaded page carries the frame instrumentation`).toBe(true);
      await page.tab.mustBeReady(what);
      await page.tab.evaluate(`window.__deep5448.watch(document.querySelector('deep-player'))`);
      return await use(page);
    } finally {
      await done(page);
    }
  };
  return { withPage };
}

export const inPage = <T>(tab: Tab, body: string, timeoutMs = 120_000): Promise<T> =>
  tab.evaluate<T>(`(async () => { const s = window.__deep5448; const p = s.player; ${body} })()`, timeoutMs);
