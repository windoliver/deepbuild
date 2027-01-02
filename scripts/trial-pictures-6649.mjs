import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const [mainCore, headCore, mainApp, headApp, home, pics] = process.argv.slice(2);
const SIZE = [480, 320];
const DOC = '01JD6644000000000000000001';
const CAPTURES = [750, 6000];
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEEP_') && !k.startsWith('GIT_'))), HOME: home };

const block = (name, low, high) => ({ name, cell: 0, hull: [low, high].flatMap((y) => [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([x, z]) => [x, y, z])) });
const asset = Buffer.from(JSON.stringify({ pieces: [block('low', 0, 1), block('high', 1, 2)], bonds: [{ a: 'low', b: 'high' }] }), 'utf8');

function towerNamingItsPiecesBy(pieces) {
  const item = (id, order, body) => ({ id, name: id, order, ...body });
  return {
    format: 1, profile: 'scene', title: 'Tower by hash', description: 'A two-block tower whose breakable names its fracture asset by hash alone.',
    size: SIZE, seed: 6644, camera: 'cam', transport: { frame_rate: [60, 1], span: '1s' }, requires: { modules: { scene3d: '^1' } },
    items: {
      cam: item('cam', 'a0', { kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 8], target: [0, 1, 0], fov: 50, near: 0.1, far: 100 } }),
      sun: item('sun', 'a1', { kind: 'light.sun@1', params: { illuminance: 3, shadow: false }, at: { rot: [-35, 30, 0] } }),
      floor: item('floor', 'a2', { kind: 'mark.box@1', params: { size: [6, 0.02, 6], paint: { fill: { role: 'accent' } } }, at: { pos: [0, -0.01, 0] } }),
    },
    worlds: {
      lab: {
        kind: 'physics.world@1', dimensions: 3, step_rate: 60, gravity: [0, -9.81, 0], seed: 6644, mode: 'dynamic',
        backend: { name: 'rapier3d', version: '=0.36.1' }, capacity: { bodies: 16, shapes: 16, joints: 0, contacts: 256, particles: 0 },
        contact_materials: { ground: { friction: 0.8, restitution: 0, density: 1000 }, stone: { friction: 0.7, restitution: 0, density: 2000 } },
        shapes: { plane: { kind: 'plane', normal: [0, 1, 0] } },
        bodies: { ground: { kind: 'static', shapes: [{ shape: 'plane', contact_material: 'ground' }] } },
        breakables: { tower: { pieces, at: { pos: [0, 0.5, 0] }, contact_material: 'stone', strength: { per_level: [0.001] } } },
      },
    },
  };
}

const world = (evidence) => ({ world: { evidence, record: {}, packs: [], quotas: { alpha: { msg_bytes: 100000 } },
  sessions: { alpha: { thread: 'thread-alpha', name: 'alpha', process: { pid: 0, start: 0 } } },
  panels: { main: { rect: [0, 0, SIZE[0], SIZE[1]] } }, docs: { [DOC]: { panel: 'main' } } } });

async function shownBy(core, evidence) {
  const at = join(evidence, sha(asset).slice(0, 2));
  mkdirSync(at, { recursive: true });
  writeFileSync(join(at, sha(asset).slice(2)), asset);
  const child = spawn(core, ['canvas'], { env, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let answer;
  for (const call of [world(evidence), { call: { call: 'deep_show', session: 'alpha', doc: DOC, document: towerNamingItsPiecesBy(sha(asset)) } }]) {
    child.stdin.write(`${JSON.stringify(call)}\n`);
    const { value, done } = await lines.next();
    if (done) throw Error('the core ended before it answered');
    answer = JSON.parse(value);
  }
  child.stdin.end();
  child.kill();
  const reply = answer.reply ?? {};
  const issue = reply.issues?.[0];
  console.log(`CORE ${evidence.split('/').at(-2)}: ${reply.outcome} rev ${reply.rev ?? '-'} ${reply.code ?? issue?.code ?? ''} ${issue?.path ?? ''}`);
  return answer.presented ?? null;
}

let missing = 0;
for (const [side, core, app] of [['main', mainCore, mainApp], ['head', headCore, headApp]]) {
  const out = join(home, `tower-${side}`);
  const evidence = join(out, 'evidence');
  if (existsSync(out)) throw Error(`tower-${side} is there already`);
  mkdirSync(evidence, { recursive: true });
  const presented = await shownBy(core, evidence);
  console.log(`PRESENTED tower ${side}: ${presented ? `rev ${presented.rev}, picture ${presented.layers.map((l) => (l.picture ?? '').slice(0, 12))}` : 'nothing; the panel is handed no revision'}`);
  const scenario = join(out, 'scenario.json');
  writeFileSync(scenario, JSON.stringify({ evidence, window: SIZE, decode_ms: 0, run_ms: 8000, capture_ms: CAPTURES, out, revisions: presented ? [{ at_ms: 0, presented }] : [] }));
  const ran = spawnSync(app, ['--canvas', scenario], { env, encoding: 'utf8', maxBuffer: 2 ** 28, timeout: 90000, killSignal: 'SIGKILL' });
  const line = (ran.stdout ?? '').split('\n').find((l) => l.startsWith('{'));
  const windows = line ? JSON.parse(line).frames.map((f) => f.capture).filter((f) => f && existsSync(f)) : [];
  windows.slice(0, CAPTURES.length).forEach((f, i) => copyFileSync(f, join(pics, `app-tower-${side}-${CAPTURES[i]}ms.png`)));
  if (windows.length < CAPTURES.length) missing += 1;
  console.log(`LOOK tower-${side}: exit ${ran.status}, windows captured ${windows.length} of ${CAPTURES.length}${line ? '' : ` stderr ${(ran.stderr ?? '').slice(-600)}`}`);
}
process.exit(missing === 0 ? 0 : 1);
