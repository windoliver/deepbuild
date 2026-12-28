import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { granted, ran, release, scratch, tail, threadEnv } from '../4393/helpers.mjs';
import { sceneOf10k } from '../4393/stages.mjs';

export const ID = {
  1: '#5068.5e61acf0',
  2: '#5068.34f8378f',
};
export const ONE_THREAD = () => threadEnv(1);

export function builtDeepShow() {
  const run = granted('build', ['cargo', 'build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show']);
  if (run.status !== 0) assert.fail(`BLOCKED: cargo build --locked --release -p deep-show exited ${run.status}: ${tail(run.stderr)}`);
  return release('deep-show');
}

export function sceneOf(boxes) {
  const doc = sceneOf10k();
  const kept = Object.entries(doc.items).filter(([id]) => !id.startsWith('box') || Number(id.slice(3)) < boxes);
  return { ...doc, items: Object.fromEntries(kept) };
}

export function msOfDeepShowRun(document, calls, env) {
  const evidence = scratch('evidence-5068');
  try {
    const scenario = {
      evidence,
      sessions: { 's-4393': { thread: 'thread-4393', name: 'Probe', process: { pid: 4100, start: 1000 } } },
      processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }],
      panels: { main: { rect: [0, 0, 1280, 720] } },
      docs: { [document.id]: { panel: 'main' } },
      calls,
    };
    const r = ran(release('deep-show'), ['run'], { input: `${JSON.stringify(scenario)}\n`, env });
    const answer = JSON.parse(String(r.stdout).trim().split('\n').at(-1));
    const refused = (answer.replies ?? []).filter((reply) => reply?.outcome === 'refused' || reply?.ok === false);
    if (answer.ok !== true || refused.length) throw Error(`deep-show run refused the scene: ${JSON.stringify(answer).slice(0, 1500)}`);
    return r.ms;
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export const startupMs = (env) => msOfDeepShowRun(sceneOf10k(), [], env);

export function deepShowCallMs(boxes, env) {
  const document = sceneOf(boxes);
  return msOfDeepShowRun(document, [{ call: 'deep_show', session: 's-4393', doc: document.id, document }], env) - startupMs(env);
}

export const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
