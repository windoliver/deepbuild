import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { atEnd, tempDir, type Line } from './temp.ts';

const ISOLATED = '#4477.a58754c7';
const PLANTED = '#4477.0a89869a';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const FEATURES = ['--features', 'deep-app/panel-check'];

function builtApp(): string {
  const built = spawnSync('cargo', ['build', '--locked', '-p', 'deep-app', ...FEATURES, '--message-format=json'], { cwd: REPO, env: { ...process.env, HOME: userInfo().homedir }, encoding: 'utf8', maxBuffer: 1024 ** 3 });
  if (built.status !== 0) throw Error(`BLOCKED: deep-app with panel-check didn't build: ${built.error?.message ?? built.stderr.trim().split('\n').slice(-3).join(' | ')}`);
  const app = built.stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line) as Line).find((message) => message.reason === 'compiler-artifact' && message.target?.name === 'deep-app' && message.executable);
  if (!app) throw Error('BLOCKED: cargo built no deep-app executable');
  return String(app.executable);
}
const textsOf = (node: Line): string[] => [...(node.text === undefined ? [] : [String(node.text)]), ...((node.children ?? []) as Line[]).flatMap(textsOf)];
const childrenOf = (pid: number): string[] => spawnSync('ps', ['-A', '-o', 'ppid=,pid=,comm='], { encoding: 'utf8' }).stdout.split('\n').filter((row) => Number(row.trim().split(/\s+/)[0]) === pid);

function homeWithSecrets(): { home: string; secrets: Record<string, string> } {
  const home = join(tempDir('user'), 'person');
  const secrets = { '.deepbuild/control.token': 'canary-deepbuild-token', '.deepbuild/kept.js': 'export const kept = "canary-deepbuild-script";', '.ssh/id_ed25519': 'canary-ssh-key', '.ssh/kept.js': 'export const kept = "canary-ssh-script";' };
  for (const [path, text] of Object.entries(secrets)) {
    mkdirSync(dirname(join(home, path)), { recursive: true });
    writeFileSync(join(home, path), text);
  }
  return { home, secrets };
}
function pryingPanel(paths: string[]): string {
  const folder = tempDir('panel');
  const source = readFileSync(new URL('./prying-panel.js.fixture', import.meta.url), 'utf8');
  writeFileSync(join(folder, 'main.js'), source.replace('__PATHS__', JSON.stringify(paths.map((path) => [...path].map((letter) => letter.charCodeAt(0))))));
  return folder;
}
async function drawnBy(app: string, panel: string, home: string): Promise<{ texts: string[]; children: string[] }> {
  const out = join(tempDir('check'), 'check.json');
  const args = ['panel-check', '--panel', panel, '--origin', 'agent_built', '--window', '1512x982', '--scale', '2', '--panel-area', '120,110,500,400', '--updates', '3', '--out', out, '--serve'];
  const child = spawn(app, args, { env: { HOME: home, PATH: '/usr/bin:/bin', TMPDIR: process.env.TMPDIR }, stdio: ['pipe', 'pipe', 'pipe'] });
  const exited = new Promise<void>((done) => child.once('close', () => done()));
  atEnd(async () => { child.kill('SIGKILL'); await exited; });
  let err = '';
  child.stderr.setEncoding('utf8').on('data', (text: string) => (err += text));
  const replies = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const reply = async (wanted: string): Promise<Line> => {
    for (let next = await replies.next(); !next.done; next = await replies.next()) if (next.value.startsWith('{')) {
      const line = JSON.parse(next.value) as Line;
      if (wanted in line) return line;
      if ('error' in line) throw Error(`the panel drew nothing: ${next.value.slice(0, 600)}`);
    }
    throw Error(`BLOCKED: panel-check ended before it said ${wanted}: ${err.slice(-1500)}`);
  };
  await reply('ready');
  const children = childrenOf(child.pid!);
  child.stdin.write(`${JSON.stringify({ cmd: 'invalidate' })}\n`);
  const { tree } = await reply('tree');
  children.push(...childrenOf(child.pid!));
  child.stdin.end();
  await exited;
  const { trees } = JSON.parse(readFileSync(out, 'utf8')) as { trees: Line[] };
  return { texts: [...trees, tree as Line].flatMap(textsOf), children };
}

it(`${ISOLATED} ${PLANTED} an agent-built panel that searches everything it is handed and tries every file read its JavaScript could make never finds your HOME path, reads nothing of ~/.deepbuild or ~/.ssh, and runs in no process of its own`, async () => {
  const app = builtApp();
  const { home, secrets } = homeWithSecrets();
  const { texts, children } = await drawnBy(app, pryingPanel(Object.keys(secrets).map((path) => join(home, path))), home);
  const drawn = texts.join('\n');
  expect(drawn, 'the panel sees what the app hands it, so a HOME handed to it would show').toContain('handed:true');
  expect(drawn, 'the panel finds no path under your HOME').not.toContain(home);
  expect(drawn, 'the panel reads no file of ~/.deepbuild or ~/.ssh').not.toContain('canary-');
  expect(children, 'the panel has no process that could be given your HOME').toEqual([]);
}, 2_400_000);
