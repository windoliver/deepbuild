import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const [mainCore, headCore, app, chalkFile, home, pics] = process.argv.slice(2);
const SIZE = [480, 320];
const DOC = '01JB1790D00000000000000041';
const OTHER = '01JB1790D00000000000000042';
const license = { id: 'cc0', terms: 'CC0 1.0', shareable: true, credit: 'a #1790 picture' };
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEEP_') && !k.startsWith('GIT_'))), HOME: home };

function world(evidence, quota, height) {
  return { world: { evidence, record: {}, packs: [], quotas: { alpha: { msg_bytes: quota } },
    sessions: { alpha: { thread: 'thread-alpha', name: 'alpha', process: { pid: 0, start: 0 } } },
    panels: { main: { rect: [0, 0, SIZE[0], height] }, side: { rect: [SIZE[0], 0, SIZE[0], height] } },
    docs: { [DOC]: { panel: 'main' }, [OTHER]: { panel: 'side' } } } };
}
const shown = (doc, document) => ({ call: { call: 'deep_show', session: 'alpha', doc, document } });
const patched = (n, base, sets) => ({ call: { call: 'deep_show', session: 'alpha', doc: DOC, patch: {
  patch: `01JB1790P0000000000000008${n}`, doc: DOC, base, reason: 'a picture',
  ops: sets.map(([id, path, value]) => ({ op: 'set', id, path: `items/${id}/${path}`, value })) } } });
const card = (id, order, box) => ({ id, kind: 'rect@1', name: id, order, params: { box, paint: { fill: { role: 'ink' } } } });
const board = { format: 1, profile: 'board', title: 'Three cards', description: 'Three cards.', size: SIZE,
  items: { card: card('card', 'a0', [40, 40, 120, 100]), other: card('other', 'a1', [40, 200, 120, 80]), last: card('last', 'a2', [380, 40, 40, 40]) } };
function box(size, look) {
  const item = (id, kind, params) => ({ id, name: id, kind, order: id, params });
  const document = { format: 1, profile: 'scene', title: 'A box', description: 'A box a picture shows.', size: SIZE, camera: 'cam', requires: { modules: { scene3d: '^1' } },
    items: { cam: item('cam', 'camera@1', { position: [0, 2, 9], target: [0, 0, 0], fov: 40 }), box: item('box', 'mark.box@1', { size, paint: { fill: { role: 'accent' } } }) } };
  return look ? { ...document, look: { asset: 'chalky@1' }, assets: { chalky: { sha256: look, license } } } : document;
}

async function played(core, evidence, calls) {
  const child = spawn(core, ['canvas'], { env, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let answer;
  for (const call of calls) {
    if (typeof call === 'function') { call(); continue; }
    child.stdin.write(`${JSON.stringify(call)}\n`);
    const { value, done } = await lines.next();
    if (done) throw Error('the core ended before it answered');
    answer = JSON.parse(value);
    const reply = answer.reply;
    if (reply) console.log(`CORE ${evidence.split('/').at(-2)}: ${reply.outcome} rev ${reply.rev} ${reply.code ?? reply.issues?.[0]?.code ?? ''}`);
  }
  child.stdin.end();
  child.kill();
  if (!answer.presented) throw Error(`the last call presents no revision: ${JSON.stringify(answer.reply)}`);
  return answer.presented;
}

const chalk = readFileSync(chalkFile);
const cases = {
  'refused-change': (evidence) => [
    world(evidence, 800, SIZE[1]), shown(DOC, board),
    patched(1, 1, [['other', 'params/box', [320, 200, 120, 80]], ['other', 'name', 'other '.repeat(150)]]),
    patched(2, 1, [['card', 'params/box', [40, 40, 200, 100]]]),
    world(evidence, 4000, SIZE[1]), patched(3, 2, [['last', 'params/box', [380, 40, 40, 100]]]),
  ],
  'refused-look': (evidence) => [
    world(evidence, 100000, SIZE[1]), shown(DOC, box([1, 1, 1])), shown(OTHER, box([1, 1, 1], sha(chalk))),
    () => { const at = join(evidence, sha(chalk).slice(0, 2)); mkdirSync(at, { recursive: true }); writeFileSync(join(at, sha(chalk).slice(2)), chalk); },
    world(evidence, 100001, SIZE[1]), shown(DOC, box([2, 1, 1])),
  ],
};

let missing = 0;
for (const [name, calls] of Object.entries(cases)) for (const [side, core] of [['main', mainCore], ['head', headCore]]) {
  const out = join(home, `${name}-${side}`); const evidence = join(out, 'evidence');
  if (existsSync(out)) throw Error(`${name}-${side} is there already`);
  mkdirSync(evidence, { recursive: true });
  const presented = await played(core, evidence, calls(evidence));
  console.log(`PRESENTED ${name} ${side}: rev ${presented.rev}, session look ${presented.layers.map((l) => l.look ?? null)}, picture ${presented.layers.map((l) => (l.picture ?? '').slice(0, 12))}`);
  if (app === '-') continue;
  const scenario = join(out, 'scenario.json');
  writeFileSync(scenario, JSON.stringify({ evidence, window: SIZE, decode_ms: 0, run_ms: 8000, capture_ms: [6000], out, revisions: [{ at_ms: 0, presented }] }));
  const ran = spawnSync(app, ['--canvas', scenario], { env, encoding: 'utf8', maxBuffer: 2 ** 28, timeout: 90000, killSignal: 'SIGKILL' });
  const line = (ran.stdout ?? '').split('\n').find((l) => l.startsWith('{'));
  const window = line && JSON.parse(line).frames.map((f) => f.capture).find((f) => f && existsSync(f));
  if (window) copyFileSync(window, join(pics, `app-${name}-${side}.png`)); else missing += 1;
  console.log(`LOOK ${name}-${side}: exit ${ran.status}, window captured ${Boolean(window)}${line ? '' : ` stderr ${(ran.stderr ?? '').slice(-600)}`}`);
}
process.exit(missing === 0 ? 0 : 1);
