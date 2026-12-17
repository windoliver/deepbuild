import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';
import { App, appBinary, hookBinary, REPO, t26 } from '../1462/helpers.ts';

export const NOTHING = 'export default function (_deep: unknown): void {}\n';
export const CHANGED = 'export default function (_deep: unknown): void { void "changed"; }\n';
export const STRAY_KIND = 'acme.stray';
export const STRAY = `export default async function (deep: any): Promise<void> {
  await deep.registerCheck('${STRAY_KIND}', async () => ({ outcome: 'passed', testsRun: 1, evidence: [], read: [], mask: null, failures: [] }));
}
`;

type Line = Record<string, unknown>;
const manifestOf = (folder: string): Line => JSON.parse(readFileSync(join(folder, 'deepbuild.json'), 'utf8')) as Line;
const writeManifest = (folder: string, manifest: Line): void => writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify(manifest, null, 2));

export function writePackage(folder: string, id: string, manifest: Line = {}, code: string = NOTHING): string {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'index.ts'), code);
  writeManifest(folder, { id, version: '1.0.0', digest: '' });
  return restamp(folder, manifest);
}
export function restamp(folder: string, change: Line = {}): string {
  writeManifest(folder, { ...manifestOf(folder), ...change });
  const digest = packageDigest(folder);
  writeManifest(folder, { ...manifestOf(folder), digest });
  return digest;
}
export function rewriteCode(folder: string, code: string): string {
  writeFileSync(join(folder, 'index.ts'), code);
  return restamp(folder);
}

export interface Notice { id: string; words: string }
export async function notices(app: App): Promise<Notice[]> {
  const found = new Map<string, string>();
  for (const n of await app.nodes()) {
    if (!n.identifier || !/^notice(:|$)/.test(n.identifier)) continue;
    const words = [n.title, n.description, n.value].filter((w): w is string => !!w).join(' ');
    found.set(n.identifier, [found.get(n.identifier), words].filter(Boolean).join(' '));
  }
  return [...found].map(([id, words]) => ({ id, words }));
}
export const naming = (all: readonly Notice[], id: string): Notice[] => all.filter((n) => n.words.includes(id));
export const fresh = (seen: ReadonlySet<string>, all: readonly Notice[], id: string): Notice[] => naming(all, id).filter((n) => !seen.has(n.id));
export const SHOWS_MS = 60_000;
export const QUIET_MS = 30_000;

export async function watch(app: App, until: (all: Notice[]) => boolean, ms: number): Promise<Notice[]> {
  const end = Date.now() + ms;
  for (;;) {
    const all = await notices(app);
    if (until(all) || Date.now() > end) return all;
  }
}

export async function settledAfter(app: App, id: string, seen: ReadonlySet<string> = new Set()): Promise<Notice[]> {
  const quiet = Date.now() + QUIET_MS;
  await watch(app, (now) => fresh(seen, now, id).length > 0, SHOWS_MS);
  return watch(app, () => Date.now() > quiet, QUIET_MS);
}

export interface World {
  home: string;
  hub: t26.Hub;
  app: App;
  agent: t26.Agent;
  project: string;
  pack: string;
  sessions: t26.Session[];
  start(): Promise<t26.Session>;
  end(s: t26.Session): Promise<void>;
  hubLog(): string;
  close(): Promise<void>;
}

export interface Pack { id: string; manifest?: Line; code?: string }
export interface Setup { installed?: string[]; pack: Pack }

export async function binaries(): Promise<string> {
  await hookBinary();
  return appBinary();
}

export async function openWorld(appBin: string, setup: Setup): Promise<World> {
  const { tmp, home } = t26.makeHome();
  const root = t26.rootOf(home);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const version = (JSON.parse(readFileSync(join(REPO, 'packages/cli/package.json'), 'utf8')) as { version: string }).version;
  writeFileSync(join(root, 'setup-finished.json'), JSON.stringify({ version }));
  const hub = await t26.startHub(home);
  for (const id of setup.installed ?? []) {
    const folder = join(tmp, 'installed', id.replace('/', '-'));
    writePackage(folder, id);
    const ran = await t26.deep(home, ['install', folder]);
    if (ran.code !== 0) throw Error(`BLOCKED: deep install of ${id} exited ${ran.code}: ${(ran.stdout + ran.stderr).slice(-800)}`);
  }
  const project = join(tmp, 'team-project');
  const pack = join(project, 'pack');
  mkdirSync(join(project, '.deepbuild'), { recursive: true });
  writeFileSync(join(project, '.deepbuild', 'packs.json'), JSON.stringify({ packs: ['pack'] }));
  writePackage(pack, setup.pack.id, setup.pack.manifest ?? {}, setup.pack.code ?? NOTHING);
  const conn = await t26.control(hub);
  try {
    const trusted = await conn.call('project.trust', { folder: project, trusted: true });
    if (!trusted.result || trusted.result.trusted !== true) throw Error(`BLOCKED: the hub didn't take your trust in ${project}: ${JSON.stringify(trusted).slice(0, 600)}`);
  } finally {
    conn.close();
  }
  const app = await App.launch(home, appBin);
  const agent = t26.Agent.start(home, project);
  const sessions: t26.Session[] = [];
  return {
    home, hub, app, agent, project, pack, sessions,
    async start() {
      const s = agent.session(project);
      sessions.push(s);
      await agent.hook(hub, s, 'SessionStart');
      return s;
    },
    async end(s) { await agent.end(hub, s); },
    hubLog: () => hub.output().slice(-1500),
    async close() {
      await app.stop();
      await t26.stopHub(hub);
    },
  };
}
