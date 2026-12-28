import { EventEmitter } from 'node:events';
import { PassThrough, Writable } from 'node:stream';

export const CORE_PATH = /\/packages\/hub\/(?:src|dist)\/deep-show$/;

type Line = Record<string, unknown>;
const isObject = (value: unknown): value is Line => typeof value === 'object' && value !== null && !Array.isArray(value);

export const core = (() => {
  const reads: string[] = [];
  const awaited = new Map<string, () => void>();
  let holdTitle: string | null = null;
  let held: Line[] | null = null;
  let print: (answer: Line) => void = () => undefined;
  const state = {
    reads,
    holdAnswerTo: (title: string) => { holdTitle = title; },
    release: () => {
      const queued = held ?? [];
      held = null;
      holdTitle = null;
      for (const answer of queued) print(answer);
    },
    read: (title: string) => (reads.includes(title) ? Promise.resolve() : new Promise<void>((done) => { awaited.set(title, done); })),
    answerLine: (text: string) => {
      const line: unknown = JSON.parse(text);
      if (!isObject(line)) return;
      const { world, call, ...members } = line;
      const out = (answer: Line): void => { if (held) held.push(answer); else print(answer); };
      if (isObject(world)) return out({ ...members, ok: true });
      if (!isObject(call)) return out({ ...members, ok: false, code: 'bad_input' });
      const title = isObject(call.document) && typeof call.document.title === 'string' ? call.document.title : String(call.doc ?? '');
      reads.push(title);
      awaited.get(title)?.();
      if (title === holdTitle && !held) held = [];
      out({ ...members, ok: true, reply: { outcome: 'presented', made_for: title, revisions: [], issues: [], snapshots: [] }, presented: null, held: 0 });
    },
    attach: (stdout: PassThrough) => { print = (answer) => { stdout.write(`${JSON.stringify(answer)}\n`); }; },
  };
  return state;
})();

export function standInProcess(): EventEmitter {
  const child = new EventEmitter() as EventEmitter & { stdin: Writable; stdout: PassThrough; stderr: PassThrough; kill: () => boolean; pid: number };
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  core.attach(child.stdout);
  let partial = '';
  child.stdin = new Writable({
    write(chunk: Buffer, _encoding, done) {
      partial += chunk.toString('utf8');
      for (let at = partial.indexOf('\n'); at >= 0; at = partial.indexOf('\n')) {
        const text = partial.slice(0, at);
        partial = partial.slice(at + 1);
        core.answerLine(text);
      }
      done();
    },
  });
  child.pid = 0;
  child.kill = () => {
    child.stdout.end();
    child.stderr.end();
    child.emit('exit', null, 'SIGTERM');
    return true;
  };
  return child;
}
