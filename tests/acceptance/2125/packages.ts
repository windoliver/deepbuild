import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { InstallFrom } from '../../../packages/extension-host/src/index.ts';
import { HOUR, makePackage, tempDir } from './world.ts';

export const TIMER = 'test/timer';
export const BEAT = 'ext.timer.beat';
export const timer = (version: string, every: number): string => makePackage({ id: TIMER, version, requires: { preview: ['deep.schedule'] } }, `export default async function (deep: any): Promise<void> {
  await deep.schedule('${BEAT}', { every: ${every}, deadline: 10000, declares: { readings: [], notices: [], stores: [], sends: [], noop: true } }, async () => ({ noop: 'nothing to do' }));
}
`);

export const TRACKER_HOST = 'api.tracker.example';
export const TRACKER_SOURCE = 'ext.tracker.issues';
export const TRACKER_GRANT: NonNullable<InstallFrom['grant']> = { hosts: [{ host: TRACKER_HOST, quota: { calls: 1_000_000, per_ms: HOUR } }] };
export const tracker = (): string => makePackage({
  id: 'test/tracker', access: { words: ['hosts'] }, requires: { preview: ['deep.registerSource'] },
  sources: [{ name: TRACKER_SOURCE, variant: 'stream', reading: 'work.item@1' }],
}, `interface Answer { status: number; headers: Record<string, string>; body: string }
interface Ctx { fetch(r: { method: string; path: string; headers?: Record<string, string>; body?: string }): Promise<Answer> }
const at = (id: string): string => '/items/' + encodeURIComponent(id);

export default function (deep: any): void {
  deep.registerSource('${TRACKER_SOURCE}', {
    variant: 'stream',
    host: '${TRACKER_HOST}',
    quota: { per_minute: 600, per_day: 100000 },
    delivers: 'comment',
    read(stream: { events: unknown[] }, cursor: string | null, limit: number) {
      const start = cursor === null ? 0 : Number(cursor);
      const events = stream.events.slice(start, start + limit);
      return { events, cursor: String(start + events.length) };
    },
    async list() {
      return { items: [], cursor: null };
    },
    async item(ctx: Ctx, q: { id: string }) {
      const a = await ctx.fetch({ method: 'GET', path: at(q.id) });
      if (a.status !== 200) return { failed: 'error', status: a.status };
      const reading = JSON.parse(a.body);
      return { events: [{ id: q.id + '@' + reading.updated, kind: 'item', at: reading.updated, marker: null, mention: false, data: reading }] };
    },
    async deliver(ctx: Ctx, d: { id: string; key: string; text: string }) {
      const a = await ctx.fetch({ method: 'POST', path: at(d.id) + '/comments', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: d.key, text: d.text }) });
      if (a.status === 201) return { outcome: 'sent' };
      throw Error('the tracker answered ' + a.status);
    },
    async find(ctx: Ctx, d: { id: string; key: string }) {
      const a = await ctx.fetch({ method: 'GET', path: at(d.id) + '/comments' });
      if (a.status !== 200) throw Error('the tracker answered ' + a.status);
      return JSON.parse(a.body).some((c: { key: string }) => c.key === d.key);
    },
  });
}
`);

export const GOOD_PACK = 'test/board';
export const BAD_PACK = 'test/stray';
export const BOARD_VIEW = 'ext.board.main';
export function projectWithAGoodAndAFailingPack(): string {
  const project = tempDir('project');
  makePackage({ id: GOOD_PACK, requires: { preview: ['deep.registerView'] } }, `export default async function (deep: any): Promise<void> {
  await deep.registerView('${BOARD_VIEW}', 'panel', 'sidebar', {});
}
`, { 'panel/main.js': 'export default function panel() { return \'The board\'; }\n' }, join(project, 'packs/board'));
  makePackage({ id: BAD_PACK, checks: [] }, `export default function (deep: any): void {
  deep.registerCheck('ext.stray.lint', () => ({ outcome: 'passed', testsRun: 1, failures: [], evidence: [], read: [], mask: null }));
}
`, {}, join(project, 'packs/stray'));
  mkdirSync(join(project, '.deepbuild'));
  writeFileSync(join(project, '.deepbuild/packs.json'), JSON.stringify({ packs: ['packs/board', 'packs/stray'] }));
  return project;
}

const CONFORMANCE = fileURLToPath(new URL('../../../packages/conformance/dist/index.js', import.meta.url));
export const STAGE = 'test/stage';
export const STAGE_ENVIRONMENT = 'stage';
export const stageWhoseDownThrowsOnceTheFlagExists = (flag: string): string => makePackage({ id: STAGE, environments: [STAGE_ENVIRONMENT], requires: { preview: ['deep.registerEnvironment'] } }, `import { existsSync } from 'node:fs';
let reference: Promise<any> | undefined;
const fill = (): Promise<any> => reference ??= import(${JSON.stringify(CONFORMANCE)}).then(({ cleanFills, slotKits }) => cleanFills(slotKits().find((k: any) => k.slot === 'environment@1'))[0]);

export default function (deep: any): void {
  deep.registerEnvironment('${STAGE_ENVIRONMENT}', {
    slot: 'environment@1', revision: 1,
    async up(spec: unknown, lease: unknown, checkout: unknown) { return (await fill()).up(spec, lease, checkout); },
    async down(handle: unknown) {
      await (await fill()).down(handle);
      if (existsSync(${JSON.stringify(flag)})) throw Error('the stage did not come down');
    },
  });
}
`);

export const SHELL = 'test/shell';
export const SHELL_OPENS = 'ext.shell.opens';
export const shellThatOpensATerminal = (cwd: string): string => makePackage({ id: SHELL, access: { words: ['run_as_you'] }, checks: [SHELL_OPENS], requires: { preview: ['deep.terminal.open'] } }, `export default function (deep: any): void {
  deep.registerCheck('${SHELL_OPENS}', async () => {
    const opened = await deep.terminal.open({ argv: ['/bin/sh', '-c', 'exec /bin/sleep 3600'], cwd: ${JSON.stringify(cwd)}, cols: 80, rows: 24, title: 'held' });
    return { outcome: 'failed', testsRun: 1, failures: [{ test: 'opened', file: '', line: 0, stack: null, assertion: false, message: JSON.stringify(opened) }], evidence: [], read: [], mask: null };
  });
}
`);

export const READER = 'test/reader';
export const READS_CANVAS = 'ext.reader.reads';
export const READS_NOTHING = 'ext.reader.plain';
export const DOOR = 'door';
export const readerWithTwoKinds = (gates: { read: string; release: string }): string => makePackage({
  id: READER, checks: [READS_CANVAS, READS_NOTHING], access: { words: ['canvas'] }, requires: { preview: ['deep.canvas.read'] },
}, `import { existsSync, readFileSync, writeFileSync } from 'node:fs';

export default function (deep: any): void {
  const gates = JSON.parse(readFileSync(new URL('./gates.json', import.meta.url), 'utf8')) as { read: string; release: string };
  const passedWithNoEvidence = { outcome: 'passed', testsRun: 1, failures: [], evidence: [], read: [], mask: null };
  deep.registerCheck('${READS_CANVAS}', async () => {
    await deep.canvas.read('${DOOR}@1', { paths: ['/open'] });
    writeFileSync(gates.read, 'read');
    while (!existsSync(gates.release)) await new Promise((resolve) => setImmediate(resolve));
    return passedWithNoEvidence;
  });
  deep.registerCheck('${READS_NOTHING}', async () => passedWithNoEvidence);
}
`, { 'gates.json': JSON.stringify(gates) });

export const LATE = 'test/late';
export const late = (): string => makePackage({ id: LATE }, `export default function (): void {}
`);
