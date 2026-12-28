import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';
import * as t26 from '../26/helpers.ts';
import { AC2, argsOf, build, childrenNamed, debugBin, foldersIn, MINUTE, panelDirOf, pause, poll, removeTemps, scriptOf, sha256 } from './helpers.ts';

const VIEW = 'status';
const HOST = 'deep-panel-host';

interface Pack { id: string; dir: string; text: string; script: string }

const panelSource = (text: string): string => `import { View, div } from "@deepbuild/panel";

export default class Status extends View {
  init(props) {
    this.page = props && props.page ? props.page : null;
  }

  render() {
    const words = this.page ? "${text} page" : "${text}";
    return div().size_full().p(8).bg("#ffffff").text_color("#111111").child(words);
  }
}
`;

function writePack(root: string, id: string, text: string): Pack {
  const dir = join(root, id.replace('/', '-'));
  mkdirSync(join(dir, 'panel'), { recursive: true });
  const source = panelSource(text);
  writeFileSync(join(dir, 'panel', 'main.js'), source);
  writeFileSync(join(dir, 'index.ts'), `export default async function (deep: any): Promise<void> {
  await deep.registerView('${VIEW}', 'panel', 'sidebar', { pages: [{ name: '${text}', param: 'part', values: ['now'] }] });
}
`);
  const manifest: Record<string, unknown> = {
    id, version: '1.0.0', digest: '', access: { words: ['record'] },
    panels: [{ name: VIEW, area: 'sidebar' }], requires: { preview: ['deep.registerView'] },
  };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return { id, dir, text, script: sha256(source) };
}

afterAll(async () => { await t26.cleanup(); removeTemps(); }, MINUTE);

describe('#2135 AC2 two installed packages with a view of one name each keep their own panel in the app', () => {
  it(`AC2 ${AC2} two installed packages that each register a view status with different main.js: when the app loads installed views, two folders exist under app/panels/ and each package's page mounts its own script`, async () => {
    build(['-p', 'deep-app', '--bin', 'deep-app', '-p', HOST, '--bin', HOST, '-p', 'deep-replica', '--bin', 'deep-replica', '-p', 'deep-show', '--bin', 'deep-show', '-p', 'deep-hook', '--bin', 'deep-hook']);
    const { home } = t26.makeHome();
    const hub = await t26.startHub(home);
    const root = t26.rootOf(home);
    const version = (JSON.parse(readFileSync(join(t26.REPO, 'packages/cli/package.json'), 'utf8')) as { version: string }).version;
    writeFileSync(join(root, 'setup-finished.json'), JSON.stringify({ version }));
    const packs = [writePack(t26.tempDir(), 'test/status-a', 'Status of package A'), writePack(t26.tempDir(), 'test/status-b', 'Status of package B')];
    expect(packs[0]!.script, 'set-up: the two packages\' main.js differ').not.toBe(packs[1]!.script);
    for (const pack of packs) {
      const installed = await t26.deep(home, ['install', pack.dir]);
      const said = `${installed.stdout}\n${installed.stderr}`;
      if (/platform sandbox: it exited \(SIG/.test(said)) throw Error(`BLOCKED: this Mac can't run a sandboxed package, so nothing installed loads: ${said.trim().slice(-300)}`);
      if (/reads BLOCKED on panel@1/.test(said)) throw Error(`BLOCKED: panel@1 couldn't run here, so no installed panel loads: ${said.trim().slice(-300)}`);
      expect(installed.code, `${pack.id}, registering view ${VIEW}, installs with deep install: ${said.trim().slice(-800)}`).toBe(0);
      expect(said, `${pack.id}, registering view ${VIEW}, is loaded`).not.toMatch(/not loaded/i);
    }

    const app = spawn(debugBin('deep-app'), [], { cwd: t26.REPO, env: t26.childEnv(home), stdio: ['ignore', 'ignore', 'pipe'] });
    t26.own(app.pid);
    let log = '';
    app.stderr!.setEncoding('utf8').on('data', (d: string) => { log += d; });
    const hosts = new Set<number>();
    try {
      const panels = join(root, 'app', 'panels');
      const owner = (dir: string | undefined): string => packs.find((p) => p.script === scriptOf(dir))?.id ?? (dir === undefined ? 'none' : `no package's (${scriptOf(dir) ?? 'no main.js'})`);
      const reading = (): { folders: [string, string][]; mounted: [string, string][] } => {
        const running = childrenNamed(app.pid!, HOST);
        for (const p of running) hosts.add(p.pid);
        return {
          folders: foldersIn(panels).map((dir) => [dir, owner(dir)]),
          mounted: running.map((p) => panelDirOf(argsOf(p.pid))).map((dir) => [dir ?? '(no --panel)', owner(dir)]),
        };
      };
      const both = (r: ReturnType<typeof reading>): boolean => packs.every((p) => r.mounted.some(([, id]) => id === p.id));
      const seen = await poll(() => { const r = reading(); return both(r) ? r : undefined; }, 3 * MINUTE) ?? reading();
      const say = `app/panels holds ${JSON.stringify(seen.folders.map(([dir, id]) => [dir.slice(panels.length + 1), id]))}; the ${HOST}s the app started mount ${JSON.stringify(seen.mounted.map(([dir, id]) => [dir.startsWith(panels) ? dir.slice(panels.length + 1) : dir, id]))}; app log: ${log.slice(-600)}`;
      const held = Object.fromEntries(packs.map((p) => [p.id, seen.folders.filter(([, id]) => id === p.id).length]));
      expect(held, `the folders under app/panels/ holding each package's own main.js: ${say}`).toEqual(Object.fromEntries(packs.map((p) => [p.id, 1])));
      for (const pack of packs) {
        const own = seen.mounted.filter(([, id]) => id === pack.id).map(([dir]) => dir);
        expect(own.length, `${pack.id}'s view ${VIEW}: a ${HOST} the app started mounts ${pack.id}'s own main.js ("${pack.text}"): ${say}`).toBeGreaterThan(0);
      }
      const dirs = packs.map((p) => seen.mounted.find(([, id]) => id === p.id)?.[0]);
      expect(new Set(dirs).size, `each package's panel mounts from its own folder: ${say}`).toBe(packs.length);
    } finally {
      for (const p of childrenNamed(app.pid!, HOST)) hosts.add(p.pid);
      if (app.exitCode === null && app.signalCode === null) app.kill('SIGTERM');
      for (let tries = 0; tries < 60 && app.exitCode === null && app.signalCode === null; tries++) await pause(50);
      if (app.exitCode === null && app.signalCode === null) app.kill('SIGKILL');
      for (const pid of hosts) if (t26.alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { continue; }
      await t26.stopHub(hub);
    }
  }, 75 * MINUTE);
});
