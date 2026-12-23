import { spawnSync } from 'node:child_process';

export const PEER = { pid: 3002, start: 3_000 };
export const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];

export const inPanel = (evidence, doc, calls) => ({ evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [doc]: { panel: 'main' } }, calls });

export function exported(show, what, evidence, doc, document, request) {
  const calls = [{ call: 'deep show', peer: PEER, doc, document }, { call: 'export', doc, ...request }];
  const run = spawnSync(show, ['run'], { input: `${JSON.stringify(inPanel(evidence, doc, calls))}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (run.status !== 0) throw Error(`deep-show run exited ${run.status}: ${run.stderr}`);
  const reply = JSON.parse(run.stdout.trim()).replies?.[1];
  if (reply?.outcome !== 'exported') throw Error(`the ${what} wasn't exported: ${JSON.stringify(reply).slice(0, 2000)}`);
  return reply.receipt;
}
