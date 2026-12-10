import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const USAGE = 'DEEP_CHANNEL_TOKEN=<token> node scripts/channel-record.mjs --channel <chat|email|text|paseo> --ack <the reply field that acknowledges a send> [--answers <seconds to wait for your answer>] [--redact <value>=<stand-in>]...';
const { values } = parseArgs({ options: { channel: { type: 'string' }, ack: { type: 'string' }, answers: { type: 'string', default: '0' }, redact: { type: 'string', multiple: true } } });
const stop = (why) => {
  process.stderr.write(`channel-record: ${why}\n  ${USAGE}\n`);
  process.exit(2);
};
if (!values.channel || !/^[a-z][a-z0-9-]*$/.test(values.channel)) stop('--channel names one of packages/channels');
if (!values.ack) stop('--ack is missing');
const ROOT = new URL('..', import.meta.url);
const file = join(process.env.HOME ?? homedir(), '.deepbuild', 'channels.json');
let entry;
try { entry = JSON.parse(readFileSync(file, 'utf8')).channels?.[values.channel]; } catch (e) { stop(`${file}: ${e.message}`); }
if (typeof entry?.api !== 'string') stop(`${file} has no ${values.channel} entry with an api`);
let fill;
(await import(new URL(`packages/channels/${values.channel}/index.ts`, ROOT).href)).default({ registerChannel: (_name, registered) => { fill = registered; } });
if (!fill?.provider) stop(`packages/channels/${values.channel} names no provider`);

const { token: _token, secret: _secret, person: _person, ...settings } = entry;
const token = process.env.DEEP_CHANNEL_TOKEN;
const api = new URL(settings.api);
const exchanges = [];
const ctx = {
  settings,
  fetch: async (request) => {
    const url = new URL(request.path, api);
    if (url.origin !== api.origin) throw Error(`a channel calls only its own api, ${api.origin}`);
    const form = request.form === undefined ? undefined : new URLSearchParams(request.form);
    const authorization = token === undefined ? undefined : settings.auth === 'basic' ? `Basic ${Buffer.from(`${String(settings.user ?? '')}:${token}`).toString('base64')}` : `Bearer ${token}`;
    const type = form ? 'application/x-www-form-urlencoded' : request.body !== undefined ? 'application/json' : undefined;
    const reply = await fetch(url, {
      method: request.method, redirect: 'manual', signal: AbortSignal.timeout(15_000),
      headers: { ...(type ? { 'content-type': type } : {}), ...(authorization ? { authorization } : {}) },
      ...(form ? { body: form } : request.body !== undefined ? { body: JSON.stringify(request.body) } : {}),
    });
    const text = await reply.text();
    let body = text;
    try { body = JSON.parse(text); } catch { body = text; }
    exchanges.push({ request: { method: request.method, path: `${url.pathname}${url.search}`, ...(form ? { form: request.form } : request.body !== undefined ? { body: request.body } : {}) }, reply: { status: reply.status, body } });
    process.stdout.write(`${request.method} ${url.pathname} -> ${reply.status}\n`);
    return { status: reply.status, body };
  },
};

const key = 'ask:01KITCHANNEL00000000000001';
const item = { thread_key: key, summary: 'Keep the cache in SQLite?', link: `deepbuild://ask/${key.slice(4)}`, answerable: 'answer', options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }], revision: 1, hub: 'hub:01KITHUB', refused: null };
const sent = await fill.deliver(item, ctx);
process.stdout.write(`deliver: ${JSON.stringify(sent)}\n`);
if (sent?.outcome !== 'delivered') {
  process.stderr.write(`channel-record: ${fill.provider} didn't acknowledge the send, so nothing is written\n`);
  process.exit(1);
}
const until = Date.now() + Number(values.answers) * 1000;
if (until > Date.now()) process.stdout.write(`answer "${item.summary}" in ${fill.provider} within ${values.answers} s\n`);
for (;;) {
  const got = await fill.receive(ctx);
  process.stdout.write(`receive: ${JSON.stringify(got)}\n`);
  if (got.answers?.length || Date.now() >= until) break;
  await new Promise((resolve) => setTimeout(resolve, 3000));
}

const given = (values.redact ?? []).map((pair) => [pair.slice(0, pair.lastIndexOf('=')), pair.slice(pair.lastIndexOf('=') + 1)]);
const SLACK = fill.provider === 'slack' ? [[/\bU[A-Z0-9]{8,11}\b/g, 'U0000000000'], [/\bT[A-Z0-9]{8,11}\b/g, 'T0000000000'], [/\bB[A-Z0-9]{8,11}\b/g, 'B0000000000'], [/\bA[A-Z0-9]{8,11}\b/g, 'A0000000000'], [/\b[CDG][A-Z0-9]{8,11}\b/g, 'C0000000000']] : [];
const PATTERNS = [[/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, 'you@example.com'], [/\+\d{8,15}\b/g, '+15555550100'], [/\bAC[0-9a-f]{32}\b/g, `AC${'0'.repeat(32)}`], [/\bsrv_[\w-]{6,}\b/g, 'srv_kitpaseo0001'], ...SLACK];
const scrub = (text) => [...given, ...PATTERNS].reduce((t, [from, to]) => t.replaceAll(from, to), text);
const { api: _api, ...kept } = settings;
const run = { provider: fill.provider, ack: values.ack, recorded: new Date().toISOString().slice(0, 10), of: api.origin, settings: kept, exchanges };
const out = new URL(`packages/conformance/fixtures/channel/${fill.provider}.json`, ROOT);
writeFileSync(out, `${scrub(JSON.stringify(run, null, 2))}\n`);
process.stdout.write(`wrote ${out.pathname}: ${exchanges.length} calls, redacted; read it before you commit it\n`);
