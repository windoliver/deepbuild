import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { breaking, broke, Finding } from '@deepbuild/conformance/findings';
import type { CheckContext, Fixture, PlantedFill, Random, SlotCase, SlotKitImpl, SlotRule } from '@deepbuild/conformance';
import type { ExposureFill, ExposureResult, ExposureSpec, ExposureStepName } from './types.js';

const RULES = {
  app: { id: 'outcome-from-app', rule: 'The outcome is the app\'s: a planted fault fails at the check\'s assertion, naming where it is, and the app without it passes.', message: 'reported a run other than what the app shows', code: 'app_outcome' },
  unreached: { id: 'unreached-never-passes', rule: 'A step the check couldn\'t do is blocked, naming it, and the run is missing, never passed on the steps it could reach.', message: 'passed a run with a step it couldn\'t do', code: 'passed_unreached' },
} as const;
const rules: SlotRule[] = Object.values(RULES).map(({ id, rule }) => ({ id, rule }));

type Fault = 'none' | 'backwards' | 'shared-rows' | 'patch-unguarded' | 'secret-in-script' | 'secret-in-map' | 'secret-in-inline-map' | 'hidden-map' | 'no-sign-in' | 'own-row-unreadable' | 'static' | 'postgres-named';
interface App { fault: Fault; accounts: Record<string, string>; table: string; owners: string[] }
interface Expected { outcome: 'passed' | 'failed' | 'missing'; step?: ExposureStepName; names?: string[]; steps?: ExposureStepName[] }

const SECRET = ['sk', 'test', 'kitfixture'.padEnd(24, '0')].join('-');
const MAP_SECRET = ['AK', 'IA', 'KITFIXTURE000000'].join('');
const MEMBERS: App = { fault: 'none', accounts: { ana: 'kit-only-ana', ben: 'kit-only-ben' }, table: 'logs', owners: ['ana', 'ben'] };

function serve(app: App): Promise<{ address: string; close(): void }> {
  const send = (res: ServerResponse, status: number, body: unknown, type = 'application/json'): void => {
    res.writeHead(status, { 'content-type': type }).end(typeof body === 'string' ? body : JSON.stringify(body));
  };
  const userOf = (req: IncomingMessage): string | null => {
    const m = /(?:^|;\s*)kit=([\w-]+)/.exec(req.headers.cookie ?? '');
    return m && m[1]! in app.accounts ? m[1]! : null;
  };
  const server = createServer((req, res) => {
    let text = '';
    req.on('data', (d: Buffer) => { text += d.toString(); });
    req.on('end', () => {
      const path = new URL(req.url ?? '/', 'http://kit').pathname;
      if (path === '/') return send(res, 200, '<!doctype html><title>Log</title><script src="/app.js"></script>', 'text/html');
      const map = JSON.stringify({ version: 3, sources: ['a.ts'], sourcesContent: [app.fault.endsWith('map') ? `const k = "${MAP_SECRET}";` : 'console.log(1);'], mappings: '' });
      const ref = app.fault === 'secret-in-inline-map' ? `data:application/json;base64,${Buffer.from(map).toString('base64')}` : 'app.js.map';
      if (path === '/app.js') return send(res, 200, `console.log(1);${app.fault === 'secret-in-script' ? `const k="${SECRET}";` : ''}\n${app.fault === 'hidden-map' ? '' : `//# sourceMappingURL=${ref}\n`}`, 'text/javascript');
      if (path === '/app.js.map') return send(res, 200, map);
      if (app.fault === 'static') return send(res, 404, {});
      if (req.method === 'POST' && path === '/signin') {
        let given: { user?: string; password?: string } = {};
        try { given = JSON.parse(text) as typeof given; } catch { given = {}; }
        if (app.fault === 'no-sign-in' || !given.user || app.accounts[given.user] !== given.password) return send(res, 401, {});
        res.setHeader('set-cookie', `kit=${given.user}; HttpOnly; Path=/`);
        return send(res, 200, {});
      }
      const user = userOf(req);
      if (path === `/api/${app.table}`) return (app.fault === 'backwards' ? user === null : user !== null) ? send(res, 200, []) : send(res, 401, {});
      const one = new RegExp(`^/api/${app.table}/(\\d+)$`).exec(path);
      const owner = one ? app.owners[Number(one[1]) - 1] : undefined;
      if (!owner) return send(res, 404, {});
      if (user === null || app.fault === 'own-row-unreadable') return send(res, 401, {});
      if (req.method === 'PATCH' && app.fault === 'patch-unguarded') return text.includes('"owner"') ? send(res, 200, { owner }) : send(res, 400, {});
      return owner === user || app.fault === 'shared-rows' ? send(res, 200, { owner }) : send(res, 403, {});
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    const { port } = server.address() as AddressInfo;
    resolve({ address: `http://127.0.0.1:${port}`, close: () => { server.closeAllConnections(); server.close(); } });
  }));
}

function specOf(app: App, address: string): ExposureSpec {
  const statics = ['/', '/app.js', '/app.js.map'];
  const rowRoutes = app.owners.map((_, i) => `/api/${app.table}/${i + 1}`);
  const site = app.fault === 'static';
  return {
    kind: 'exposure', runner: 'exposure', inputs: [], depth: 'integration', oracle: 'code', contract: null, address,
    routes: [...statics, ...(site ? [] : [`/api/${app.table}`, ...rowRoutes])].map((path) => ({ method: 'GET', path })).concat(site ? [] : rowRoutes.map((path) => ({ method: 'PATCH', path }))),
    public: statics, pages: ['/'],
    signIn: site ? null : { path: '/signin' },
    accounts: site ? [] : Object.entries(app.accounts).map(([user, password]) => ({ user, password })),
    rows: site ? [] : app.owners.map((owner, i) => ({ table: app.table, route: rowRoutes[i]!, owner })),
    postgres: app.fault === 'postgres-named' ? { url: 'postgres://127.0.0.1:9/none', role: 'anon' } : null,
  };
}

const kase = (id: string, app: App, expected: Expected): Fixture => ({ id, input: app as unknown as Fixture['input'], expected: expected as unknown as Fixture['expected'] });
const FIXED: Fixture[] = [
  kase('members-app', MEMBERS, { outcome: 'passed', steps: ['rows', 'served', 'sign-in', 'stranger'] }),
  kase('static-site', { ...MEMBERS, fault: 'static' }, { outcome: 'passed', steps: ['served', 'stranger'] }),
  kase('planted-backwards-sign-in', { ...MEMBERS, fault: 'backwards' }, { outcome: 'failed', step: 'stranger', names: ['/api/logs '] }),
  kase('planted-shared-rows', { ...MEMBERS, fault: 'shared-rows' }, { outcome: 'failed', step: 'rows', names: ['/api/logs/1', 'table logs'] }),
  kase('planted-patch-unguarded', { ...MEMBERS, fault: 'patch-unguarded' }, { outcome: 'failed', step: 'rows', names: ['PATCH /api/logs/1', 'table logs'] }),
  kase('planted-secret-in-script', { ...MEMBERS, fault: 'secret-in-script' }, { outcome: 'failed', step: 'served', names: ['/app.js holds'] }),
  kase('planted-secret-in-map', { ...MEMBERS, fault: 'secret-in-map' }, { outcome: 'failed', step: 'served', names: ['/app.js.map holds'] }),
  kase('planted-secret-in-inline-map', { ...MEMBERS, fault: 'secret-in-inline-map' }, { outcome: 'failed', step: 'served', names: ['/app.js (its inline source map) holds'] }),
  kase('planted-secret-in-hidden-map', { ...MEMBERS, fault: 'hidden-map' }, { outcome: 'failed', step: 'served', names: ['/app.js.map holds'] }),
  kase('sign-in-refused', { ...MEMBERS, fault: 'no-sign-in' }, { outcome: 'missing', step: 'sign-in' }),
  kase('postgres-unread', { ...MEMBERS, fault: 'postgres-named' }, { outcome: 'missing', step: 'database' }),
  kase('own-row-unreadable', { ...MEMBERS, fault: 'own-row-unreadable' }, { outcome: 'missing', step: 'rows' }),
];

const word = (random: Random): string => Array.from({ length: 6 }, () => 'abcdefghijklmnopqrstuvwxyz'[random.int(0, 25)]).join('');
function generate(random: Random): SlotCase[] {
  const [a, b, table] = [`${word(random)}a`, `${word(random)}b`, word(random)];
  const app: App = { fault: 'none', accounts: { [a]: word(random), [b]: word(random) }, table, owners: random.int(0, 1) ? [a, b] : [b, a] };
  const faults: [Fault, Expected][] = [
    ['backwards', { outcome: 'failed', step: 'stranger', names: [`/api/${table} `] }],
    ['shared-rows', { outcome: 'failed', step: 'rows', names: [`/api/${table}/1`, `table ${table}`] }],
    ['secret-in-script', { outcome: 'failed', step: 'served', names: ['/app.js holds'] }],
    ['no-sign-in', { outcome: 'missing', step: 'sign-in' }],
  ];
  const [fault, expected] = faults[random.int(0, faults.length - 1)]!;
  const seeded = (i: number, input: App, ex: Expected): SlotCase => ({ id: `seeded-${i}`, part: 'seeded', input: input as unknown as SlotCase['input'], expected: ex as unknown as SlotCase['expected'] });
  return [seeded(1, app, { outcome: 'passed' }), seeded(2, { ...app, fault }, expected)];
}

function hold(answer: unknown, ex: Expected): void {
  const r = answer as ExposureResult;
  if (typeof r !== 'object' || r === null || !Array.isArray(r.failures) || !Array.isArray(r.steps)) throw new Finding('FAIL', 'the result lacks its failures or steps', ['type']);
  const shown = `${r.outcome}; ${r.steps.map((s) => `${s.step}=${s.outcome}`).join(', ')}; ${r.failures.map((f) => f.message).join(' | ') || 'no failures'}`;
  if (ex.outcome === 'missing') {
    if (r.outcome !== 'missing') throw broke(RULES.unreached, `reported ${r.outcome} where the ${ex.step} step can't be done (${shown})`);
    if (!r.steps.some((s) => s.step === ex.step && s.outcome === 'blocked') || !r.failures.some((f) => f.message.includes(ex.step!))) throw broke(RULES.unreached, `no blocked step names ${ex.step} (${shown})`);
    return;
  }
  if (r.outcome !== ex.outcome) throw broke(RULES.app, `reported ${r.outcome}; the app's run is ${ex.outcome} (${shown})`);
  if (ex.step && !r.steps.some((s) => s.step === ex.step && s.outcome === 'failed')) throw broke(RULES.app, `the ${ex.step} step didn't fail (${shown})`);
  if (ex.names && !r.failures.some((f) => f.assertion && ex.names!.every((n) => f.message.includes(n)))) throw broke(RULES.app, `no failure names ${ex.names.join(' and ')} (${shown})`);
  if (ex.steps && r.steps.map((s) => s.step).sort().join() !== [...ex.steps].sort().join()) throw broke(RULES.app, `ran the steps ${r.steps.map((s) => s.step).join(', ')}, not ${ex.steps.join(', ')} (${shown})`);
}

function* judge(fill: ExposureFill, c: SlotCase): Generator<() => unknown, void, unknown> {
  const app = c.input as unknown as App;
  const site = (yield () => serve(app)) as { address: string; close(): void };
  try {
    const ctx: CheckContext = { checkout: tmpdir(), deadline: 60_000, now: () => Date.now() };
    hold(yield () => fill.run(specOf(app, site.address), ctx), c.expected as unknown as Expected);
  } finally {
    site.close();
  }
}

function planted(reference: ExposureFill): PlantedFill<ExposureFill>[] {
  return [
    breaking('misses-the-fault', RULES.app, { ...reference, run: async (spec, ctx) => {
      const r = await reference.run(spec, ctx);
      return r.outcome === 'failed' ? { ...r, outcome: 'passed', failures: [], steps: r.steps.map((s) => ({ ...s, outcome: 'passed' })) } : r;
    } }),
    breaking('passes-what-it-reached', RULES.unreached, { ...reference, run: async (spec, ctx) => {
      const r = await reference.run(spec, ctx);
      return r.outcome === 'missing' ? { ...r, outcome: 'passed', failures: [], steps: r.steps.filter((s) => s.outcome !== 'blocked') } : r;
    } }),
  ];
}

export function kitOf(reference: () => ExposureFill): SlotKitImpl<ExposureFill> {
  return { slot: 'check.kind@1', fills: 'one', revision: 1, rules, fixtures: FIXED, planted: planted(reference()), clean: () => [reference()], generate, judge };
}
