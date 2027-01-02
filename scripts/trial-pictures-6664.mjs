import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const [mainCore, headCore, app, home, pics] = process.argv.slice(2);
const SIZE = [480, 320];
const DOC = '01JB1790D00000000000000041';
const LOST = createHash('sha256').update('a map the store lacks').digest('hex');
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEEP_') && !k.startsWith('GIT_'))), HOME: home };

const world = (evidence) => ({ world: { evidence, record: {}, packs: [],
  sessions: { alpha: { thread: 'thread-alpha', name: 'alpha', process: { pid: 0, start: 0 } } },
  panels: { main: { rect: [0, 0, ...SIZE] } }, docs: { [DOC]: { panel: 'main' } } } });
const shown = (document) => ({ call: { call: 'deep_show', session: 'alpha', doc: DOC, document } });
const current = { call: { call: 'presented', doc: DOC } };
const card = (id, order, box) => ({ id, kind: 'rect@1', name: id, order, params: { box, paint: { fill: { role: 'ink' } } } });
const board = (left) => ({ format: 1, profile: 'board', title: 'Two cards', description: 'Two cards.', size: SIZE,
  assets: { spare: { sha256: createHash('sha256').update(`unused ${left}`).digest('hex'), license: { id: 'cc0', terms: 'CC0 1.0', shareable: true, credit: 'a #1790 trial fixture' } } },
  items: { card: card('card', 'a0', [left, 40, 120, 100]), other: card('other', 'a1', [40, 200, 120, 80]) } });
function boxes(size, maps) {
  const item = (id, kind, params, more = {}) => ({ id, name: id, kind, order: id, params, ...more });
  return { format: 1, profile: 'scene', title: 'Two boxes', description: 'Two boxes, one of which wears a material.', size: SIZE, camera: 'cam', requires: { modules: { scene3d: '^1' } },
    items: { cam: item('cam', 'camera@1', { position: [0, 2, 9], target: [0, 0, 0], fov: 40 }),
      box: item('box', 'mark.box@1', { size, paint: { fill: { role: 'accent' } } }),
      paper: item('paper', 'material@1', { base_color: [0.8, 0.8, 0.8, 1], maps }),
      tile: item('tile', 'mark.box@1', { size: [1, 1, 1] }, { at: { pos: [0, -1.6, 0] }, material: 'paper' }) } };
}

async function played(name, core, evidence, calls) {
  const child = spawn(core, ['canvas'], { env, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let answer;
  let handed;
  for (const call of calls) {
    if (typeof call === 'function') { call(); continue; }
    child.stdin.write(`${JSON.stringify(call)}\n`);
    const { value, done } = await lines.next();
    if (done) throw Error('the core ended before it answered');
    answer = JSON.parse(value);
    handed = answer.presented ?? handed;
    const reply = answer.reply;
    if (reply?.outcome) console.log(`CORE ${name}: ${reply.outcome} rev ${reply.rev} ${reply.code ?? reply.issues?.[0]?.code ?? ''}`);
  }
  child.stdin.end();
  child.kill();
  if (!handed) throw Error(`no call presents a revision: ${JSON.stringify(answer)}`);
  return handed;
}

const folder = (...at) => { const made = join(...at); mkdirSync(made, { recursive: true }); return made; };
const cases = {
  'unwritable-listing': async (name, core, evidence, out) => {
    const { closure } = await played(`${name}-whole`, core, folder(out, 'whole'), [world(join(out, 'whole')), shown(board(40)), shown(board(320))]);
    return [world(evidence), shown(board(40)), () => writeFileSync(join(evidence, closure.slice(0, 2)), 'a file where its folder goes', { flag: 'wx' }), shown(board(320)), current];
  },
  'missing-file': async (_name, _core, evidence) => [world(evidence), shown(boxes([1, 1, 1], {})), shown(boxes([4, 1, 1], { occlusion: LOST })), current],
};
const EXPECTED = { before: 2, after: 1 };

let wrong = 0;
for (const [name, calls] of Object.entries(cases)) for (const [side, core] of [['before', mainCore], ['after', headCore]]) {
  if (core === '-') continue;
  const out = join(home, `${name}-${side}`);
  if (existsSync(out)) throw Error(`${name}-${side} is there already`);
  const evidence = folder(out, 'evidence');
  const presented = await played(`${name}-${side}`, core, evidence, await calls(`${name}-${side}`, core, evidence, out));
  console.log(`PRESENTED ${name} ${side}: rev ${presented.rev}, expected ${EXPECTED[side]}, pictures ${presented.layers.map((l) => (l.picture ?? '').slice(0, 12))}`);
  if (presented.rev !== EXPECTED[side]) wrong += 1;
  if (app === '-') continue;
  const scenario = join(out, 'scenario.json');
  writeFileSync(scenario, JSON.stringify({ evidence, window: SIZE, decode_ms: 0, run_ms: 8000, capture_ms: [6000], out, revisions: [{ at_ms: 0, presented }] }));
  const ran = spawnSync(app, ['--canvas', scenario], { env, encoding: 'utf8', maxBuffer: 2 ** 28, timeout: 90000, killSignal: 'SIGKILL' });
  const line = (ran.stdout ?? '').split('\n').find((l) => l.startsWith('{'));
  const window = line && JSON.parse(line).frames.map((f) => f.capture).find((f) => f && existsSync(f));
  if (window) copyFileSync(window, join(pics, `app-${name}-${side}.png`)); else wrong += 1;
  console.log(`LOOK ${name}-${side}: exit ${ran.status}, window captured ${Boolean(window)}${line ? '' : ` stderr ${(ran.stderr ?? '').slice(-600)}`}`);
}
process.exit(wrong === 0 ? 0 : 1);
