import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { STEP, oval, walker } from './games.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const [bin, out, ...only] = process.argv.slice(2).map((p, i) => (i < 2 ? resolve(p) : p));
if (!out) throw Error('usage: play.mjs <folder of deep-show, deep-logic and acceptance-416-wat> <out folder> [oval | walker]');
const SETS = { game3d: undefined, full: 'web_picks_full_set' };
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

globalThis.outsideTests = { ...(await import('vitest')), ...Object.fromEntries(['afterAll', 'afterEach', 'beforeAll', 'beforeEach', 'describe', 'it', 'test'].map((name) => [name, () => {}])) };
const vite = await createServer({
  configFile: false, root, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, ssr: { noExternal: ['vitest'] },
  plugins: [{
    name: 'outside-tests', enforce: 'pre', resolveId: (id) => (id === 'vitest' ? '\0vitest' : null),
    load: (id) => (id === '\0vitest' ? `const t = globalThis.outsideTests; ${Object.keys(globalThis.outsideTests).map((name) => `export const ${name} = t.${name};`).join('\n')}` : null),
  }],
});
const suite = (path) => vite.ssrLoadModule(`/tests/acceptance/${path}`);

function assemble(name, text) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-5997-wat-'));
  try {
    writeFileSync(join(dir, `${name}.wat`), text);
    const run = spawnSync(join(bin, 'acceptance-416-wat'), [dir, join(dir, `${name}.wat`)], { encoding: 'utf8' });
    if (run.status !== 0) throw Error(run.stderr);
    const bytes = readFileSync(join(dir, `${name}.wasm`));
    return { bytes, sha: sha256(bytes) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function layout({ program, ...params }, piece) {
  const call = { call: 'check', piece: { seed: 0, ...piece, items: { it: { kind: 'logic@1', params: { program: program.sha, ...params } } }, assets: { [program.sha]: program.bytes.toString('base64') } } };
  const run = spawnSync(join(bin, 'deep-logic'), [], { input: `${JSON.stringify(call)}\n`, encoding: 'utf8', maxBuffer: 1 << 28 });
  const reply = JSON.parse(run.stdout.split('\n')[0]);
  if (!reply.ok) throw Error(`deep-logic refuses the layout probe: ${run.stdout.slice(0, 2000)}`);
  const at = { reads: {}, writes: {} };
  for (const e of reply.items.it.layout.entries) (at[e.region] ??= {})[e.name] = e;
  return at;
}

function differs(seen, app, part) {
  const steps = seen.flatMap((at, k) => (at[part] === app[k][part] ? [] : [k]));
  return { steps: steps.length, first: steps[0] ?? null };
}

async function seek(tab, k, rate) {
  await tab.evaluate(`void (document.querySelector('deep-player').currentTime = ${k / rate})`);
  for (let tries = 0; ; tries++) {
    const p = await tab.probe('the player');
    if (p.step === k) return p;
    if (tries > 500) throw Error(`a seek to step ${k} stays at step ${p.step}`);
    await new Promise((done) => setTimeout(done, 20));
  }
}

async function picture(tab) {
  await tab.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))');
  return Buffer.from((await tab.cdp.send('Page.captureScreenshot', { format: 'png' }, tab.session)).data, 'base64');
}

try {
  const { Chrome, Server } = await suite('172/helpers.ts');
  const { present, putEvidence, scenarioOf } = { ...(await suite('169/helpers.ts')), ...(await suite('501/helpers.ts')) };
  const games = [
    oval(await suite('923/fixtures.ts'), layout, assemble), walker(layout, assemble),
  ].filter((g) => !only.length || only.includes(g.name));
  const deepShow = (scenario) => {
    const run = spawnSync(join(bin, 'deep-show'), ['run'], { cwd: root, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
    const answer = run.stdout ? JSON.parse(run.stdout.split('\n')[0]) : { ok: false, stderr: run.stderr.slice(-2000) };
    if (!answer.ok) throw Error(`deep-show refuses the run: ${JSON.stringify(answer).slice(0, 4000)}`);
    return answer.replies;
  };
  const report = {};
  for (const game of games) {
    const { document, track, rate } = game, doc = document.id, steps = Number.parseFloat(document.transport.span) * rate;
    const evidence = join(out, game.name, 'evidence');
    mkdirSync(evidence, { recursive: true });
    for (const bytes of game.bytes) putEvidence(evidence, bytes);
    writeFileSync(join(out, game.name, 'game.json'), JSON.stringify({ document, track }, null, 1));
    const shown = (replies) => {
      const [shownAs] = replies;
      if (shownAs.outcome !== 'presented') throw Error(`${game.name} isn't presented: ${JSON.stringify(shownAs).slice(0, 4000)}`);
      return replies;
    };
    const hashes = (inputs) => {
      const [, logic, world] = shown(deepShow(scenarioOf({ evidence, docs: [doc], calls: [present(doc, document), { call: 'logic', doc, steps, track: inputs }, { call: 'physics_bake', doc, world: game.world, track: inputs }] })));
      if (!world.ok || !logic.steps) throw Error(`${game.name}: ${JSON.stringify([logic, world]).slice(0, 3000)}`);
      return Array.from({ length: steps + 1 }, (_, k) => [world.step_hashes[k], k ? logic.steps[k - 1].hash[game.logic] : null]);
    };
    const app = hashes(track), late = hashes(track.map((entry, i) => (i ? entry : { ...entry, t: entry.t + STEP })));
    writeFileSync(join(out, game.name, 'app-steps.json'), JSON.stringify(app));
    const said = (report[game.name] = { steps, rate, app: sha256(JSON.stringify(app)), sets: {} });
    const [, smallest] = shown(deepShow(scenarioOf({ evidence, docs: [doc], planted: 'web_picks_smallest_set', calls: [present(doc, document), { call: 'export', doc, out: join(out, game.name, 'smallest'), video: { codec: 'web' }, track }] })));
    said.uses_past_figure = smallest.refused.map((r) => r.module);
    for (const [name, planted] of Object.entries(SETS)) {
      const folder = join(out, game.name, name);
      const [, exported] = shown(deepShow(scenarioOf({ evidence, docs: [doc], ...(planted ? { planted } : {}), calls: [present(doc, document), { call: 'export', doc, out: folder, video: { codec: 'web' }, track }] })));
      if (exported.outcome !== 'exported') throw Error(`${game.name} in ${name}: ${JSON.stringify({ ...exported, frame_hashes: undefined }).slice(0, 4000)}`);
      const { player, bytes, refused } = exported.receipt;
      const server = new Server(), origin = await server.start(folder), chrome = await Chrome.open(), frames = join(out, game.name, `${name}-frames`);
      mkdirSync(frames, { recursive: true });
      try {
        const tab = await chrome.open(`${origin}/index.html`, { viewport: [640, 360] });
        const ready = await tab.ready(120_000);
        if (!ready.ready) throw Error(`${game.name} in ${name} isn't ready: ${JSON.stringify([ready, tab.errors]).slice(0, 2000)}`);
        await tab.evaluate("document.querySelector('deep-player').pause()");
        const seen = [];
        for (let k = 0; k < app.length; k++) {
          const p = await seek(tab, k, rate);
          const at = [p.step_hash[game.world], k ? p.step_hash[game.logic] : null];
          seen.push(at);
          if (k % (rate / 30) === 0) writeFileSync(join(frames, `${String((k * 30) / rate).padStart(4, '0')}.png`), await picture(tab));
        }
        writeFileSync(join(out, game.name, `${name}-steps.json`), JSON.stringify(seen));
        await tab.playToEnd(name);
        const last = await tab.probe(name);
        const errors = tab.errors.length;
        said.sets[name] = { module_set: player.module_set, player: player.hash, bundle_bytes: bytes, refused, steps_probed: seen.length, world_differs_from_app: differs(seen, app, 0), logic_differs_from_app: differs(seen, app, 1), world_differs_from_app_a_step_late: differs(seen, late, 0), hashes: sha256(JSON.stringify(seen)), played_to_step: last.step, adapter: last.adapter, backend: last.backend, errors };
      } finally {
        await chrome.close();
        await server.stop();
      }
    }
    const pictures = Object.keys(SETS).map((name) => readdirSync(join(out, game.name, `${name}-frames`)).sort().map((file) => sha256(readFileSync(join(out, game.name, `${name}-frames`, file)))));
    said.pictures = { taken: pictures[0].length, same_in_both: pictures[0].filter((hash, i) => hash === pictures[1][i]).length };
    writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
    console.log(JSON.stringify(said, null, 1));
  }
} finally {
  await vite.close();
}
