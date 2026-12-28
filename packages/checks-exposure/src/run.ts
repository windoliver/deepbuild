import type { CheckContext, Failure } from '@deepbuild/conformance';
import { addressOf, openPostgres, PostgresError } from './postgres.js';
import type { ExposureResult, ExposureSpec, ExposureStep, ExposureStepName, Route } from './types.js';

const SECRETS: [string, RegExp][] = [
  ['a private key', /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/],
  ['an AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['an AWS secret key', /aws_?secret_?access_?key["']?\s*[:=]\s*["']?[A-Za-z0-9/+=]{40}/i],
  ['an API secret key', /\b(?:sk|rk)[-_](?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{20,}/],
  ['a webhook signing secret', /\bwhsec_[A-Za-z0-9+/=]{20,}/],
  ['a GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/],
  ['a Supabase secret key', /\bsb_secret_[A-Za-z0-9_-]{20,}/],
  ['a Slack token', /\bxox[abposr]-[A-Za-z0-9-]{10,}/],
];
const TOKEN = /\beyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]+/g;

interface Answer { status: number; body: string; cookie: string | null }
class Unreached extends Error {}

const decoded = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };
const masked = (s: string): string => `${s.slice(0, 4)}… (${s.length} characters)`;
const ok = (status: number): boolean => status >= 200 && status < 300;
const secretsIn = (text: string): [string, string][] => [
  ...SECRETS.flatMap(([what, pattern]): [string, string][] => { const hit = pattern.exec(text); return hit ? [[what, hit[0]]] : []; }),
  ...[...text.matchAll(TOKEN)].filter((m) => /"role"\s*:\s*"service_role"/.test(Buffer.from(m[1]!, 'base64url').toString('utf8'))).slice(0, 1).map((m): [string, string] => ['a database service-role key', m[0]]),
];

export async function runExposure(spec: ExposureSpec, ctx: CheckContext): Promise<ExposureResult> {
  const signal = AbortSignal.timeout(Number.isFinite(ctx.deadline) && ctx.deadline > 0 ? Math.min(ctx.deadline, 2 ** 31 - 1) : 1);
  const steps: ExposureStep[] = [];
  const failures: Failure[] = [];
  const finding = (step: ExposureStepName, message: string, file = spec.address): void => {
    failures.push({ test: `exposure: ${step}`, file, line: 1, stack: null, assertion: true, message: `${step}: ${message}` });
  };
  const blocked = (step: ExposureStepName, message: string): void => {
    failures.push({ test: `exposure: ${step}`, file: spec.address, line: 1, stack: null, assertion: false, message: `${step}: BLOCKED: ${message}` });
    steps.push({ step, outcome: 'blocked' });
  };
  const at = (path: string, from = spec.address): URL => {
    try { return new URL(path, from); } catch { throw new Unreached(`${path} isn't an address the check can call from ${from}`); }
  };
  const call = async (route: Route, cookie: string | null, sent = '{}'): Promise<Answer> => {
    const url = at(route.path);
    const body = route.method === 'GET' || route.method === 'HEAD' ? null : sent;
    try {
      const res = await fetch(url, {
        method: route.method, redirect: 'manual', signal,
        headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body,
      });
      const set = res.headers.getSetCookie().map((c) => c.split(';')[0]!).filter(Boolean);
      return { status: res.status, body: await res.text(), cookie: set.length ? set.join('; ') : null };
    } catch (error) {
      if (signal.aborted) throw error;
      throw new Unreached(`${route.method} ${route.path} couldn't be reached: ${(error as Error).cause ?? (error as Error).message}`);
    }
  };
  const answered = (route: Route, a: Answer, who: string): void => {
    if (a.status >= 500) throw new Unreached(`${route.method} ${route.path} answered ${a.status} to ${who}, so whether it refuses them is unknown`);
  };
  const attempt = async (step: ExposureStepName, work: () => Promise<void>): Promise<boolean> => {
    const before = failures.length;
    try { await work(); } catch (error) {
      if (!(error instanceof Unreached)) throw error;
      blocked(step, error.message);
      return false;
    }
    steps.push({ step, outcome: failures.slice(before).some((f) => f.assertion) ? 'failed' : 'passed' });
    return true;
  };

  try {
    await attempt('served', async () => {
      if (!spec.pages.length) throw new Unreached('the check names no page, so nothing served was read');
      const origin = at('/').origin;
      const seen = new Set<string>();
      const read = async (path: string, map = false): Promise<string | null> => {
        seen.add(path);
        const a = await call({ method: 'GET', path }, null);
        if (map && !ok(a.status)) return null;
        if (!ok(a.status)) throw new Unreached(`GET ${path} answered ${a.status}, so what it serves couldn't be read`);
        scan(path, a.body);
        return a.body;
      };
      const scan = (path: string, text: string): void => {
        for (const [what, hit] of secretsIn(text)) finding('served', `${path} holds ${what} (${masked(hit)}); anyone who loads the site can read it`, path);
      };
      const scripts: string[] = [];
      const follow = (ref: string, from: string): void => {
        const url = at(ref, at(from).href);
        if (url.origin === origin && !seen.has(url.pathname) && !scripts.includes(url.pathname)) scripts.push(url.pathname);
      };
      for (const page of spec.pages) {
        const html = (await read(page))!;
        for (const [, src] of html.matchAll(/<script\b[^>]*(?<![\w-])src\s*=\s*["']?([^"'\s>]+)/gi)) follow(src!, page);
        for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
          const href = /(?<![\w-])href\s*=\s*["']?([^"'\s>]+)/i.exec(tag!);
          if (href && /\brel\s*=\s*["']?modulepreload\b/i.test(tag!)) follow(href[1]!, page);
        }
      }
      for (let path = scripts.shift(); path !== undefined; path = scripts.shift()) {
        const text = (await read(path))!;
        for (const [, ref] of text.matchAll(/\b(?:import\s*\(\s*|from\s*|import\s+)["']((?:\.{1,2})?\/[^"']+)["']/g)) follow(ref!, path);
        const maps = [...text.matchAll(/[#@]\s*sourceMappingURL=(\S+)/g)];
        const map = maps.at(-1)?.[1] ?? `${path}.map`;
        const inline = /^data:[^,]*?(;base64)?,(.*)$/s.exec(map);
        if (inline) scan(`${path} (its inline source map)`, inline[1] ? Buffer.from(inline[2]!, 'base64').toString('utf8') : decoded(inline[2]!));
        else {
          const url = at(map, at(path).href);
          if (url.origin === origin && !seen.has(url.pathname)) await read(url.pathname, true);
        }
      }
    });

    await attempt('stranger', async () => {
      if (!spec.routes.length) throw new Unreached('the check names no route, so a stranger tried nothing');
      for (const route of spec.routes) {
        const a = await call(route, null);
        answered(route, a, 'a stranger');
        if (ok(a.status) && !spec.public.includes(route.path)) {
          finding('stranger', `${route.method} ${route.path} answered ${a.status} to a stranger who never signed in; it isn't on the public list, so anyone on the internet could ${route.method === 'GET' ? 'read' : 'change'} it`, route.path);
        }
      }
    });

    if (spec.signIn || spec.accounts.length || spec.rows.length) {
      const cookies = new Map<string, string>();
      const signedIn = await attempt('sign-in', async () => {
        if (!spec.signIn) throw new Unreached('the check names test accounts but no sign-in route, so it can\'t sign in');
        if (new Set(spec.accounts.map((a) => a.user)).size < 2) throw new Unreached('the check needs two different test accounts to try one against the other\'s rows');
        for (const account of spec.accounts) {
          const a = await call({ method: 'POST', path: spec.signIn.path }, null, JSON.stringify({ user: account.user, password: account.password }));
          if (!a.cookie || !(a.status >= 200 && a.status < 400)) {
            throw new Unreached(`signing in as the test account ${account.user} at POST ${spec.signIn.path} answered ${a.status}${a.cookie ? '' : ' with no session cookie'}, so the steps that need an account didn't run`);
          }
          cookies.set(account.user, a.cookie);
        }
      });
      if (signedIn) {
        await attempt('rows', async () => {
          const idle = [...cookies.keys()].find((user) => !spec.rows.some((r) => r.owner === user));
          if (idle) throw new Unreached(`the test account ${idle} owns no row the check names, so its sign-in is never shown to work`);
          for (const row of spec.rows) {
            const own = cookies.get(row.owner);
            if (!own) throw new Unreached(`the row at ${row.route} in ${row.table} belongs to ${row.owner}, who isn't one of the test accounts`);
            const mine = await call({ method: 'GET', path: row.route }, own);
            if (!ok(mine.status)) throw new Unreached(`${row.owner} couldn't read their own row at GET ${row.route} (answered ${mine.status}), so another account being refused there shows nothing`);
            const kept = await call({ method: 'PATCH', path: row.route }, own, mine.body);
            if (!ok(kept.status)) throw new Unreached(`${row.owner} couldn't change their own row at PATCH ${row.route} with what it holds (answered ${kept.status}), so another account being refused there shows nothing`);
            for (const [user, cookie] of cookies) {
              if (user === row.owner) continue;
              for (const method of ['GET', 'PATCH']) {
                const route = { method, path: row.route };
                const a = await call(route, cookie, mine.body);
                answered(route, a, `the test account ${user}`);
                if (ok(a.status)) finding('rows', `the test account ${user} could ${method === 'GET' ? 'read' : 'change'} ${row.owner}'s row in the table ${row.table} at ${method} ${row.route} (answered ${a.status}); any member could ${method === 'GET' ? 'read' : 'change'} every other member's rows`, row.route);
              }
            }
          }
        });
      }
    }

    if (spec.postgres) {
      const { url, role } = spec.postgres;
      await attempt('database', async () => {
        let db: Awaited<ReturnType<typeof openPostgres>> | undefined;
        try {
          if (/[\\\0]/.test(role)) throw new Unreached(`the role name ${JSON.stringify(role)} can't be read safely, so what the public reaches went unchecked`);
          db = await openPostgres(url, signal);
          const at = addressOf(url);
          const r = `'${role.replaceAll("'", "''")}'`;
          const [who] = await db.query(`SELECT rolsuper::text AS super, rolbypassrls::text AS bypass FROM pg_roles WHERE rolname = ${r}`);
          if (!who) throw new Unreached(`the database at ${at} has no role ${role}, so what the public reaches couldn't be read`);
          if (who.super === 'true' || who.bypass === 'true') finding('database', `the public role ${role} skips every row rule, so anyone can read every table it reaches`, at);
          const can = (what: string): string => `has_any_column_privilege(${r}, c.oid, '${what}')`;
          const reached = await db.query(`SELECT c.oid::text AS id, c.oid::regclass::text AS name, c.relkind AS kind, c.relrowsecurity::text AS rules, coalesce((SELECT option_value::bool FROM pg_options_to_table(c.reloptions) WHERE option_name = 'security_invoker'), false)::text AS invoker, has_table_privilege(${r}, c.oid, 'TRUNCATE')::text AS truncates FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f') AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e') AND has_schema_privilege(${r}, n.oid, 'USAGE') AND (${can('SELECT')} OR ${can('INSERT')} OR ${can('UPDATE')} OR has_table_privilege(${r}, c.oid, 'DELETE') OR has_table_privilege(${r}, c.oid, 'TRUNCATE')) ORDER BY 2`);
          if (!reached.length) throw new Unreached(`the public role ${role} reaches no table at ${at}, so no row rule was read: name the database the app uses`);
          for (const t of reached) {
            if (t.kind === 'v' && t.invoker !== 'true') finding('database', `the public role ${role} reaches the view ${t.name}, which reads as its owner, past the row rules of the tables under it`, t.name!);
            else if (t.kind === 'm' || t.kind === 'f') finding('database', `the public role ${role} reaches ${t.kind === 'm' ? 'the materialized view' : 'the foreign table'} ${t.name}, which has no row rules, so anyone can read every row in it`, t.name!);
            else if ((t.kind === 'r' || t.kind === 'p') && t.rules !== 'true') finding('database', `the public role ${role} reaches the table ${t.name}, which has no row rule, so anyone can read or change every row in it`, t.name!);
            if ((t.kind === 'r' || t.kind === 'p') && t.truncates === 'true') finding('database', `the public role ${role} may empty the table ${t.name} with TRUNCATE, which no row rule stops`, t.name!);
          }
          const applies = (p: string): string => `(${p}.polroles = '{0}' OR EXISTS (SELECT 1 FROM unnest(${p}.polroles) x WHERE pg_has_role(${r}, x, 'USAGE')))`;
          const granted = (p: string): string => `(${p}.polcmd = '*' OR (${p}.polcmd = 'r' AND ${can('SELECT')}) OR (${p}.polcmd = 'a' AND ${can('INSERT')}) OR (${p}.polcmd = 'w' AND ${can('UPDATE')}) OR (${p}.polcmd = 'd' AND has_table_privilege(${r}, c.oid, 'DELETE')))`;
          const open = await db.query(`SELECT c.oid::text AS id, c.oid::regclass::text AS name, p.polname AS rule, p.polcmd AS cmd FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid WHERE p.polpermissive AND ${applies('p')} AND ${granted('p')} AND lower(regexp_replace(coalesce(pg_get_expr(p.polqual, p.polrelid), ''), '[()\\s]', '', 'g')) = 'true' AND NOT EXISTS (SELECT 1 FROM pg_policy q WHERE q.polrelid = p.polrelid AND NOT q.polpermissive AND ${applies('q')} AND (q.polcmd = '*' OR q.polcmd = p.polcmd) AND lower(regexp_replace(coalesce(pg_get_expr(q.polqual, q.polrelid), 'true'), '[()\\s]', '', 'g')) <> 'true') ORDER BY 2, 3`);
          const commands: Record<string, string> = { '*': 'ALL', r: 'SELECT', a: 'INSERT', w: 'UPDATE', d: 'DELETE' };
          for (const p of open.filter((p) => reached.some((t) => t.id === p.id && t.rules === 'true'))) finding('database', `the table ${p.name}'s row rule ${p.rule} (${commands[p.cmd!] ?? p.cmd}) is always true for the public role ${role}: row rules are on, but they keep no one from any row`, p.name!);
        } catch (error) {
          if (signal.aborted) throw error;
          if (error instanceof PostgresError) throw new Unreached(error.message);
          throw error;
        } finally {
          db?.close();
        }
      });
    }
  } catch (error) {
    if (signal.aborted) return { outcome: 'overran', testsRun: 0, failures: [], evidence: [], read: [], mask: null, steps };
    throw error;
  }

  const outcome = failures.some((f) => f.assertion) ? 'failed' : steps.some((s) => s.outcome === 'blocked') ? 'missing' : 'passed';
  return { outcome, testsRun: steps.filter((s) => s.outcome !== 'blocked').length, failures, evidence: [], read: [], mask: null, steps };
}
