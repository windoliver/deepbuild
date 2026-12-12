import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

export type Obj = Record<string, unknown>;
type State = 'ready' | 'refused' | 'failed';
interface Ran { status?: unknown; outputs?: unknown }
export interface LiveOptions {
  plant(): string | undefined;
  evidence(): string;
  run(args: Obj, caller: string): Promise<Ran> | undefined;
  tools(): { kind: string; tools: { tool: string; model?: string }[] }[];
  canvas(call: Obj): Promise<Obj>;
  present(doc: string): Promise<void>;
  keep(bytes: Uint8Array, source: string): Promise<string>;
}
interface Template { per_minute: number; size: [number, number]; fallback: string }
interface Asked { request: number; template: string; prompt: string; state: State | null; sha256: string | null; step: number | null }

const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const MINUTE_MS = 60_000;

function logicBinary(): string | undefined {
  const name = process.platform === 'win32' ? 'deep-logic.exe' : 'deep-logic';
  const shipped = fileURLToPath(new URL(`./${name}`, import.meta.url));
  if (existsSync(shipped)) return shipped;
  const repo = fileURLToPath(new URL('../../../', import.meta.url));
  const built = ['release', 'debug'].map((p) => join(repo, 'target', p, name)).filter((p) => existsSync(p));
  return built.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
}

export class Logic {
  private readonly waiting: ((line: string) => void)[] = [];
  private constructor(private readonly child: ChildProcess) {
    createInterface({ input: child.stdout! }).on('line', (line) => this.waiting.shift()?.(line));
    const gone = (): void => { for (const w of this.waiting.splice(0)) w('{"ok":false,"code":"run_failed","what":"deep-logic exited"}'); };
    child.on('exit', gone).on('error', gone);
    child.stdin!.on('error', gone);
  }
  static start(bin: string, planted: string[]): Logic {
    const child = spawn(bin, planted.flatMap((p) => ['--planted', p]), { stdio: ['pipe', 'pipe', 'ignore'] });
    return new Logic(child);
  }
  call(line: Obj): Promise<Obj> {
    return new Promise((resolve) => {
      this.waiting.push((text) => { try { resolve(JSON.parse(text) as Obj); } catch { resolve({ ok: false, code: 'bad_reply' }); } });
      this.child.stdin!.write(`${JSON.stringify(line)}\n`);
    });
  }
  close(): void {
    this.child.stdin!.end();
  }
}

function templatesOf(piece: Obj): Map<string, Template> {
  const out = new Map<string, Template>();
  for (const item of Object.values(obj(piece.items))) {
    const params = obj(obj(item).params);
    for (const [name, t] of Object.entries(obj(params.live ?? obj(item).live))) {
      const o = obj(t);
      out.set(name, { per_minute: Number(o.per_minute), size: o.size as [number, number], fallback: String(o.fallback) });
    }
  }
  return out;
}

export function stepMs(piece: Obj): number {
  const first = obj(Object.values(obj(piece.items))[0]);
  const rate = Number(obj(first.params).step_rate ?? first.step_rate ?? 60);
  return 1000 / (rate > 0 ? rate : 60);
}

export const framesOf = (steps: unknown): { step: number; frame: string }[] =>
  (Array.isArray(steps) ? steps : []).map(obj).filter((s) => typeof s.frame === 'string').map((s) => ({ step: Number(s.step), frame: String(s.frame) }));

interface Answer { state: State; sha256: string | null }
interface Playing { play: number; model: string; timer: NodeJS.Timeout; tick?: () => Promise<void>; error?: string }
const CANVAS_SPACING_MS = 1000 / 12;

export class LivePlay {
  private readonly answers = new Map<string, Promise<Answer>>();
  private readonly called = new Map<string, number[]>();
  private readonly playing = new Map<string, Playing>();
  constructor(private readonly o: LiveOptions) {}

  async watched(params: Obj, reply: Obj): Promise<Obj> {
    const call = obj(params.call);
    if (call.call !== 'play' || reply.playing !== true) return reply;
    const panel = String(call.panel);
    const old = this.playing.get(panel);
    if (old) clearInterval(old.timer);
    this.playing.delete(panel);
    const { live, ...result } = reply;
    const play = obj(live).play;
    if (typeof play === 'number') await this.follow(panel, play, templatesOf(obj(live)));
    return result;
  }

  private async follow(panel: string, play: number, templates: Map<string, Template>): Promise<void> {
    const drawing = this.o.tools().find((k) => k.kind === 'drawing')?.tools.find((t) => t.model);
    const model = drawing?.model ?? '';
    const settled: Obj[] = [];
    let from = 0, pending = 0, images = '', busy = false;
    const tick = async (): Promise<void> => {
      if (busy || (pending && this.o.plant() === 'live-app-ask-waits')) return;
      busy = true;
      try {
        const reply = await this.o.canvas({ call: 'live_tick', panel, play, from, answers: settled.splice(0) });
        if (this.playing.get(panel) !== playing) return;
        if (typeof reply.steps !== 'number') throw Error(String(reply.code ?? 'no live steps'));
        from = reply.steps;
        for (const a of (Array.isArray(reply.asks) ? reply.asks : []).map(obj)) {
          const template = String(a.template), request = Number(a.request);
          const t = templates.get(template);
          const answer = drawing && t ? this.ask(model, drawing.tool, template, t, String(a.prompt), request) : Promise.resolve({ state: 'refused', sha256: null });
          pending++;
          void answer.then((got) => {
            settled.push({ template, value: { request, ...got }, as_of: Date.now() * 1000 });
            pending--;
          });
        }
        const shown = JSON.stringify(reply.images);
        if (shown !== images && typeof reply.doc === 'string' && this.o.plant() !== 'live-app-keeps-fallback') {
          await this.o.present(reply.doc);
          images = shown;
        }
        if (reply.done) {
          clearInterval(playing.timer);
          delete playing.tick;
        }
      } catch (e) {
        playing.error = String(e);
        clearInterval(playing.timer);
      } finally {
        busy = false;
      }
    };
    const playing: Playing = { play, model, tick, timer: setInterval(() => void tick(), CANVAS_SPACING_MS).unref() };
    this.playing.set(panel, playing);
    await tick();
  }

  async run(params: Obj): Promise<Obj> {
    const panel = String(params.panel);
    const p = this.playing.get(panel);
    if (!p) return { status: 'refused', reason: `no live play on panel ${panel}` };
    if (!p.error) await p.tick?.();
    if (p.error) return { status: 'failed', reason: p.error };
    const r = await this.o.canvas({ call: 'live_run', panel, play: p.play });
    if (typeof r.steps !== 'number' || !Array.isArray(r.asks)) return { status: 'BLOCKED', reason: r };
    return this.save(obj(r.piece), p.model, r.steps, r, r.asks as Asked[]);
  }

  private planted(): string[] {
    return this.o.plant() === 'live-slots-unchecked' ? ['gen_ask_unchecked'] : [];
  }

  private stored(sha: string): boolean {
    try {
      return sha256(readFileSync(join(this.o.evidence(), sha.slice(0, 2), sha.slice(2)))) === sha;
    } catch {
      return false;
    }
  }

  private tool(model: string): string | undefined {
    return this.o.tools().find((k) => k.kind === 'drawing')?.tools.find((t) => t.tool.startsWith(`${model}@`))?.tool;
  }

  private draw(tool: string, size: [number, number], prompt: string, seed: number): Promise<Answer> {
    const ran = this.o.run({ op: 'run', kind: 'drawing', tool, params: JSON.stringify({ prompt, frames: 1, size, seed }), inputs: [] }, 'live.play') ?? Promise.resolve(undefined);
    return ran.then((r) => {
      const frame = obj(obj(r?.outputs)['frame.0']).sha256;
      return r?.status === 'done' && typeof frame === 'string' ? { state: 'ready' as const, sha256: frame } : { state: 'failed' as const, sha256: null };
    }, () => ({ state: 'failed' as const, sha256: null }));
  }

  private ask(model: string, tool: string, template: string, t: Template, prompt: string, request: number): Promise<Answer> {
    const key = sha256(JSON.stringify([model, t.size, prompt]));
    const kept = this.answers.get(key);
    if (kept && this.o.plant() !== 'live-no-reuse') return kept;
    const now = performance.now();
    const rate = `${model}\u0000${template}`;
    const times = (this.called.get(rate) ?? []).filter((at) => now - at < MINUTE_MS);
    this.called.set(rate, times);
    if (times.length >= t.per_minute && this.o.plant() !== 'live-no-rate') return Promise.resolve({ state: 'refused', sha256: null });
    times.push(now);
    const answer = this.draw(tool, t.size, prompt, this.o.plant() === 'live-no-reuse' ? request : 0);
    this.answers.set(key, answer);
    void answer.then((a) => { if (a.state !== 'ready' && this.answers.get(key) === answer) this.answers.delete(key); });
    return answer;
  }

  async play(params: Obj): Promise<Obj> {
    const piece = obj(params.piece);
    const model = String(params.model ?? '');
    const steps = Number(params.steps);
    if (!Number.isSafeInteger(steps) || steps < 1) return { status: 'refused', reason: 'steps is a whole number of steps, at least 1' };
    const tool = this.tool(model);
    if (!model || !tool) return { status: 'BLOCKED', model, reason: `no image model ${model || '(none named)'} is registered through images@1 to draw for the drawing kind` };
    const bin = logicBinary();
    if (!bin) return { status: 'BLOCKED', model, reason: 'no deep-logic is built; run cargo build --bin deep-logic first' };
    const templates = templatesOf(piece);
    const asked = new Map<number, Asked>();
    const worker = new Worker(new URL('./live-steps.js', import.meta.url), { workerData: { bin, planted: this.planted(), piece, steps, waits: this.o.plant() === 'live-ask-waits' } });
    const end = await new Promise<Obj>((resolve) => {
      worker.on('message', (m: Obj) => {
        for (const a of (Array.isArray(m.asks) ? m.asks : []).map(obj)) {
          const row: Asked = { request: Number(a.request), template: String(a.template), prompt: String(a.prompt), state: null, sha256: null, step: null };
          asked.set(row.request, row);
          void this.ask(model, tool, row.template, templates.get(row.template)!, row.prompt, row.request).then((answer) => worker.postMessage({ request: row.request, template: row.template, ...answer }));
        }
        const recorded = obj(m.recorded);
        const row = asked.get(Number(recorded.request));
        if (row) Object.assign(row, { state: recorded.state, sha256: recorded.sha256, step: recorded.step });
        if (m.end) resolve(obj(m.end));
      });
      worker.on('error', (e) => resolve({ status: 'failed', reason: e.message }));
      worker.on('exit', () => resolve({ status: 'failed', reason: "the play's worker exited before its last step" }));
    });
    void worker.terminate();
    if (end.status !== 'done') return end;
    return this.save(piece, model, steps, end, [...asked.values()]);
  }

  private async save(piece: Obj, model: string, steps: number, end: Obj, rows: Asked[]): Promise<Obj> {
    const used = rows.filter((a) => a.state === 'ready').map((a) => a.sha256!);
    const hashes = [...new Set([...used, ...[...templatesOf(piece).values()].map((t) => t.fallback)])];
    const file = { v: 1, kind: 'live.run', piece, model, steps, track: end.track, hashes, frames: end.frames };
    const run = await this.o.keep(Buffer.from(JSON.stringify(file)), `live.play ${model}`);
    return { status: 'done', run, steps: end.steps, asks: rows, pending: rows.filter((a) => a.step === null).map((a) => a.request) };
  }

  async replay(params: Obj): Promise<Obj> {
    const sha = String(params.run ?? '');
    if (!/^[0-9a-f]{64}$/.test(sha) || !this.stored(sha)) return { status: 'BLOCKED', hash: sha, reason: `the run file ${sha} isn't in the evidence store` };
    const file = JSON.parse(readFileSync(join(this.o.evidence(), sha.slice(0, 2), sha.slice(2)), 'utf8')) as Obj;
    const piece = obj(file.piece);
    const inPiece = new Set(Object.keys(obj(piece.assets)));
    const missing = (Array.isArray(file.hashes) ? file.hashes : []).map(String).find((h) => !inPiece.has(h) && !this.stored(h));
    if (missing && this.o.plant() !== 'live-replay-draws-missing') return { status: 'BLOCKED', hash: missing, reason: `the picture ${missing} the run drew isn't in the evidence store, so the replay draws nothing in its place` };
    const bin = logicBinary();
    if (!bin) return { status: 'BLOCKED', hash: null, reason: 'no deep-logic is built; run cargo build --bin deep-logic first' };
    const logic = Logic.start(bin, this.planted());
    try {
      const opened = await logic.call({ call: 'open', piece, track: file.track });
      if (opened.ok !== true) return { status: 'refused', refusal: opened };
      const session = String(opened.session);
      const r = await logic.call({ call: 'step', session, to: Number(file.steps) - 1 });
      if (r.ok !== true) return { status: 'failed', reason: r };
      if (this.o.plant() === 'live-replay-calls') await this.callAgain(piece, String(file.model), r.asks);
      if (params.seek === undefined) return { status: 'done', frames: framesOf(r.steps) };
      const to = Number(params.seek);
      const s = await logic.call({ call: 'seek', session, to });
      if (s.ok !== true) return { status: 'failed', reason: s };
      return { status: 'done', frame: { step: to, frame: s.frame } };
    } finally {
      logic.close();
    }
  }

  private async callAgain(piece: Obj, model: string, asks: unknown): Promise<void> {
    const tool = this.tool(model);
    const templates = templatesOf(piece);
    for (const a of (Array.isArray(asks) ? asks : []).map(obj)) {
      const t = templates.get(String(a.template));
      if (tool && t) await this.draw(tool, t.size, String(a.prompt), Number(a.request));
    }
  }
}
