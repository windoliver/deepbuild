import { spawn } from 'node:child_process';
import { loadavg } from 'node:os';
import { createInterface } from 'node:readline';
import { SHOW_BIN } from '../3262/side.mjs';
import { docId, figure, show } from '../4215/core.mjs';

export const AC = { 1: 'AC1 #5225.2a90b513', 2: 'AC2 #5225.8f6cf3b9' };

const exited = (said) => ({ answer: { ok: false, code: 'canvas_core_exited', said: said.trim() }, bytes: 0 });

export function openMeasuredSide(bin = SHOW_BIN) {
  const child = spawn(bin, ['canvas'], { stdio: ['pipe', 'pipe', 'pipe'] });
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { said = (said + d).slice(-2000); });
  child.stdin.on('error', () => undefined);
  const waiting = [];
  createInterface({ input: child.stdout, crlfDelay: Infinity }).on('line', (line) => {
    let answer;
    try { answer = JSON.parse(line); } catch { answer = { ok: false, code: 'bad_output', line: line.slice(0, 600) }; }
    waiting.shift()?.({ answer, bytes: Buffer.byteLength(line, 'utf8') });
  });
  const ended = new Promise((done) => { child.once('exit', done); child.once('error', done); });
  void ended.then(() => { for (const wake of waiting.splice(0)) wake(exited(said)); });
  const measured = (line) => new Promise((done) => {
    if (child.exitCode !== null || child.signalCode !== null) return done(exited(said));
    waiting.push(done);
    child.stdin.write(`${JSON.stringify(line)}\n`);
  });
  return {
    measured,
    async send(line) { return (await measured(line)).answer; },
    async close() {
      try { if (child.exitCode === null && child.signalCode === null && child.pid) process.kill(child.pid, 'SIGKILL'); } catch { }
      await ended;
    },
  };
}

export function revision(n, k) {
  const document = figure(n);
  document.items['bar-tests'].params.box = [16, 90, 100 + k, 16];
  return document;
}

export async function measuredWholeRevision(side, n, k) {
  const { answer, bytes } = await side.measured({ call: show(docId(n), revision(n, k)) });
  if (answer?.reply?.outcome !== 'presented') throw Error(`BLOCKED: the whole revision ${k} of document ${n} wasn't presented: ${JSON.stringify(answer).slice(0, 600)}`);
  const layers = Array.isArray(answer.presented?.layers) ? answer.presented.layers.length : 0;
  return { answer, bytes, layers };
}

export const load = () => loadavg().map((l) => Math.round(l * 100) / 100);
