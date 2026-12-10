import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { childEnv, own, tempDir } from '../16/helpers.ts';
import { driveBin } from '../1101/helpers.ts';
import { flat, type SNode } from '../1461/helpers.ts';
import { Replica as Client } from '../1808/helpers.ts';
import {
  ACCEPT, ARM_AFTER_MS, BACK, askOf, blocked, isArmed, look, makeWorld, openOn, optionOf, REPO, said, Trace, wordsOf,
  type Replica, type Snapshot, type World,
} from '../3234/helpers.ts';

export { cleanup, MIN, type World } from '../3234/helpers.ts';

export const ID = {
  whole: '#5148.7a4fb237',
  edge: '#5148.de4526fe',
  plant: '#5148.2d7bfc46',
} as const;

export const PLANT = { fixedLane: 'ask-page-fixed-lane' } as const;

export const OPENING = { width: 960, height: 640 } as const;
const PICTURE: [number, number] = [320, 200];
const ASK = 'header';
const QUESTION = 'Which header for the checkout page?';
const SETTLE_MS = 3000;
const STEP_MS = 100;

export const makeAskWorld = (): Promise<World> =>
  makeWorld([{ key: 'checkout', title: 'Checkout header', asks: [{ key: ASK, question: QUESTION, pictures: [PICTURE] }] }]);

export const pictureOf = (w: World): string => askOf(w, ASK).pictures[0]!.sha;

async function replicaAt(w: World, size: { width: number; height: number }, plant?: string): Promise<Replica> {
  if (process.platform !== 'darwin') blocked(`the replica draws on macOS only; this is ${process.platform}`);
  const bin = await driveBin(plant !== undefined);
  const dir = tempDir();
  const out = join(dir, 'out');
  mkdirSync(out, { recursive: true });
  const confirm = join(dir, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const child = spawn(bin, ['--out', out], { cwd: REPO, env: childEnv(w.home, { DEEP_HUB_PLANT: plant, DEEP_APP_TEST_CONFIRM: confirm }), stdio: ['pipe', 'pipe', 'pipe'] });
  own(child.pid);
  const r = new (Client as unknown as new (c: ChildProcess) => Replica)(child);
  const ready = await (r as unknown as { next(ms: number): Promise<Record<string, unknown>> }).next(600_000);
  if (ready.ready !== true) blocked(`deep-drive didn't say {"ready": true}: ${said(ready)}`);
  await r.launch({ from: 'record_copy', size: [size.width, size.height] });
  return r;
}

const rightEdgeOf = (n: SNode): number => n.bounds[0]! + n.bounds[2]!;

function partsOf(s: Snapshot): [string, SNode[]][] {
  const all = flat(s.tree);
  return [
    ['the lane (node lane)', all.filter((n) => n.id === 'lane')],
    [`the card's option ${ACCEPT} (node card-option:${ACCEPT})`, all.filter((n) => n.id === `card-option:${ACCEPT}`)],
    [`the card's option ${BACK} (node card-option:${BACK})`, all.filter((n) => n.id === `card-option:${BACK}`)],
    ['the box (node box)', all.filter((n) => n.id === 'box')],
  ];
}

function pastRightEdge(s: Snapshot): [string, string][] {
  const edge = s.window.size[0]! * s.window.scale;
  const out: [string, string][] = [];
  for (const [what, nodes] of partsOf(s)) {
    for (const n of nodes) {
      const over = rightEdgeOf(n) - edge;
      if (over > 1) out.push([what, `${what} ends at ${rightEdgeOf(n) / s.window.scale} pt, ${over / s.window.scale} pt past the window's right edge at ${s.window.size[0]} pt`]);
    }
  }
  return out;
}

const missingParts = (s: Snapshot): string[] => partsOf(s).filter(([, nodes]) => !nodes.length).map(([what]) => `the page draws no ${what}`);

export interface Run { whole: string[]; edge: string[] }

export async function runAt(w: World, size: { width: number; height: number }, plant?: string): Promise<Run> {
  const ask = askOf(w, ASK);
  const p = ask.pictures[0]!;
  const card = `the card for ${ask.handle} ("${ask.question}") at ${size.width}x${size.height}`;
  const trace = new Trace(ask.pictures);
  const edge = new Map<string, string>();
  const readEdges = (s: Snapshot): void => {
    for (const [what, failure] of pastRightEdge(s)) if (!edge.has(what)) edge.set(what, failure);
  };
  const r = await replicaAt(w, size, plant);
  try {
    let x = await openOn(r, ask.handle, trace);
    const opened = x.s.window.size;
    if (opened[0] !== size.width || opened[1] !== size.height) blocked(`the replica opened at ${opened.join('x')} pt, not ${size.width}x${size.height}`);
    readEdges(x.s);
    for (let waited = 0; waited < SETTLE_MS && !(trace.shown(p.sha) && isArmed(optionOf(x.s, ACCEPT))); waited += STEP_MS) {
      await r.wait(STEP_MS);
      x = await look(r);
      trace.add(x.t, x.s);
      readEdges(x.s);
    }
    const option = optionOf(x.s, ACCEPT);
    const reads = `its accepting option reads ${said(option?.value ?? null)} "${wordsOf(x.s, option).replaceAll('\n', ' ')}"`;
    const whole: string[] = [];
    if (trace.never(p.sha)) whole.push(`${card} never draws its picture ${p.sha} whole inside the window in ${SETTLE_MS} ms; ${reads}`);
    else if (!trace.shown(p.sha)) whole.push(`${card} draws its picture ${p.sha} whole only at scale ${trace.scale(p.sha).toFixed(3)}, never at half its ${p.size.join(' × ')} px or more for ${ARM_AFTER_MS} ms; ${reads}`);
    if (!option) whole.push(`${card} draws no accepting option (card-option:${ACCEPT})`);
    else if (!isArmed(option)) whole.push(`${card}'s accepting option never armed in ${SETTLE_MS} ms with its picture ${p.sha}; ${reads}`);
    return { whole, edge: [...missingParts(x.s), ...edge.values()] };
  } finally {
    await r.stop();
  }
}
