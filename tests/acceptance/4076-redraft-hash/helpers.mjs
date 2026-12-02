import { spawnSync } from 'node:child_process';
import { mkdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CRITERION = '#4076.c0b11656';
export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const WORK = join(realpathSync(tmpdir()), 'deep-4076-redraft');
export const SETS = ['figure', 'game2d', 'full'];
export const HOUR = 3_600_000;

export const ENV = {
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
  PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? ''}`,
  CARGO_TARGET_DIR: join(WORK, 'target'),
};

export function leased(cwd, command) {
  const run = spawnSync('sh', [join(CHECKOUT, 'scripts', 'lease'), ...command], { cwd, env: ENV, encoding: 'utf8', maxBuffer: 2 ** 30 });
  const said = `${run.stdout ?? ''}\n${run.stderr ?? ''}`;
  if (/^(?:INCONCLUSIVE no grant|BLOCKED throttle)\b/m.test(said)) throw Error(`INCONCLUSIVE: the throttle gave ${command.join(' ')} no grant:\n${said.slice(-3000)}`);
  return { status: run.status, shown: `${command.join(' ')}: exit ${run.status}\nstdout:\n${(run.stdout ?? '').slice(-3000)}\nstderr:\n${(run.stderr ?? '').slice(-6000)}` };
}

export const buildShow = () => leased(CHECKOUT, ['cargo', 'build', '--locked', '--bin', 'deep-show']);
export const showBinary = () => join(ENV.CARGO_TARGET_DIR, 'debug', 'deep-show');

const ulid = (k) => `01JB4076D${String(k).padStart(17, '0')}`;
const order = (k) => `a${String(k).padStart(4, '0')}`;
const rect = (id, box, role, k) => ({ id, kind: 'rect@1', name: id, role: 'decoration', order: order(k), params: { box, paint: { fill: { role } } }, at: { pos: [0, 0, 0] } });

function flatDoc(id, title, extra = {}) {
  const items = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000cam', params: { projection: 'orthographic', target: [160, 90, 0], view_width: 320 } },
    rect('back', [0, 0, 320, 180], 'ground', 1),
    rect('band', [0, 120, 320, 60], 'ink', 2),
    rect('dot', [40, 40, 12, 12], 'accent', 3),
  ];
  return {
    format: 1, id, profile: 'film', title, description: `${title}: a piece the #4076 acceptance tests export to the web.`,
    size: [320, 180], camera: 'cam', transport: { span: '4s', frame_rate: [30, 1] },
    items: Object.fromEntries(items.map((item) => [item.id, item])), ...extra,
  };
}

function sceneDoc(id, title) {
  const items = {
    cam: { id: 'cam', kind: 'camera@1', name: 'cam', order: order(0), params: { projection: 'perspective', position: [4, 3, 12], target: [0, 0.5, 0], fov: 40 } },
    block: { id: 'block', kind: 'mark.box@1', name: 'block', order: order(1), params: { size: [1, 1, 1] } },
  };
  return {
    format: 1, id, profile: 'scene', title, description: `${title}: a piece the #4076 acceptance tests export to the web.`, size: [640, 360], camera: 'cam', seed: 4076,
    transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1' } }, items,
  };
}

export const DOCS = {
  figure: flatDoc(ulid(1), 'A flat card'),
  game2d: flatDoc(ulid(2), 'A flat card that needs physics', { requires: { modules: { physics: '^1' } } }),
  full: sceneDoc(ulid(3), 'A block in a scene'),
};

const AGENT = { id: 'sess-4076', thread: 'thread-4076', name: 'Test agent: the web player sets', process: { pid: 4100, start: 1_000 } };
const PROCESSES = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
  { pid: 4100, ppid: 3001, start: 1_000 }, { pid: 4101, ppid: 4100, start: 1_100 }, { pid: 4102, ppid: 4101, start: 1_200 },
];

function exportScenario(evidence, document, out) {
  return {
    evidence, sessions: { [AGENT.id]: { thread: AGENT.thread, name: AGENT.name, process: { ...AGENT.process } } }, processes: PROCESSES,
    panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [document.id]: { panel: 'main' } }, record: {},
    calls: [
      { call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: document.id, document, include: ['issues'] },
      { call: 'export', doc: document.id, out, video: { codec: 'web' } },
    ],
  };
}

export function webExport(document, scratch) {
  const evidence = join(scratch, `evidence-${document.id}`), out = join(scratch, `bundle-${document.id}`);
  mkdirSync(evidence, { recursive: true });
  const run = spawnSync(showBinary(), ['run'], { cwd: CHECKOUT, env: ENV, input: `${JSON.stringify(exportScenario(evidence, document, out))}\n`, encoding: 'utf8', maxBuffer: 2 ** 30 });
  const shown = `deep-show run (${document.title}): exit ${run.status}\nstdout:\n${(run.stdout ?? '').slice(0, 4000)}\nstderr:\n${(run.stderr ?? '').slice(-3000)}`;
  let answer = null;
  try {
    answer = JSON.parse((run.stdout ?? '').split('\n').filter(Boolean)[0]);
  } catch {}
  return { reply: answer?.replies?.[1] ?? null, shown };
}
