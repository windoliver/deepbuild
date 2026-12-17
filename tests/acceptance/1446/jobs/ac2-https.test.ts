import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import {
  AC, MODEL_ID, TIMEOUT, allEvents, answerTo, brief, drawing, filesUnder, holdSecret, imageModel, install, job, message, modelPackage, newKey, none, openFixture, openWorld,
  outputOf, promptOf, sha256, show, statusOf, stored, type Fixture, type Outcome, type World,
} from './helpers.ts';

const PACKAGE = 'test/images-tls';
const NAME = 'inked';
const SECRET = 'images_key';
const PROMPT = 'a lighthouse keeper with a lamp, ink on paper';
const AWAY = 'a lighthouse keeper with a lamp, sent elsewhere';

interface Scene { failures: string[]; w?: World; key: string; fixture?: Fixture; elsewhere?: Fixture; done?: Outcome; away?: Outcome }

function formsOf(key: string): [string, string][] {
  return [
    ['raw', key], ['base64', Buffer.from(key).toString('base64')], ['base64url', Buffer.from(key).toString('base64url')],
    ['URL-encoded', encodeURIComponent(key)], ['hex', Buffer.from(key).toString('hex')],
  ];
}
function keyFormsIn(key: string, where: string, text: string): string[] {
  return formsOf(key).filter(([, form]) => text.includes(form)).map(([name]) => `${where} holds the key's ${name} form`);
}

let made: Promise<Scene> | undefined;
const scene = (): Promise<Scene> => (made ??= build());

async function build(): Promise<Scene> {
  const s: Scene = { failures: [], key: newKey() };
  try { s.w = await openWorld({ tls: true }); } catch (e) { s.failures.push(message(e)); return s; }
  const w = s.w;
  s.fixture = await openFixture({ tls: w.tls!, key: s.key });
  s.elsewhere = await openFixture({ tls: w.tls! });
  holdSecret(w, PACKAGE, SECRET, s.key);
  const installed = await install(w, modelPackage(w, PACKAGE, [imageModel(NAME, s.fixture.endpoint, { secret: SECRET })]));
  if (!installed.open) { s.failures.push(`${PACKAGE}, registering ${NAME} at ${s.fixture.endpoint} with the secret ${SECRET}, isn't installed and loaded: ${installed.reason}`); return s; }
  const elsewhere = s.elsewhere;
  s.fixture.respond = (body) => (String(body.prompt ?? '') === AWAY ? { status: 307, location: `https://localhost:${elsewhere.port}/v1/images/generations` } : answerTo(body));
  s.done = await job(w.mcp, drawing(NAME, PROMPT));
  s.away = await job(w.mcp, drawing(NAME, AWAY));
  return s;
}

function judgeDone(s: Scene): string[] {
  if (!s.w || !s.fixture || !s.done) return s.failures;
  const out: string[] = [];
  const r = s.done;
  if (statusOf(r) !== 'done') return [`the drawing on ${NAME} over https with a secret isn't done: ${brief(r)}`];
  const sent = s.fixture.calls.filter((c) => promptOf(c) === PROMPT && c.sent);
  const frame = outputOf(r, 'frame.0');
  const bytes = stored(s.w, String(frame?.sha256 ?? ''));
  if (sent.length !== 1 || frame?.sha256 !== sent[0]!.sent || !bytes || sha256(bytes) !== sent[0]!.sent) out.push(`frame.0 (${show(frame?.sha256)}) isn't kept by hash with the bytes the https fixture answered (${show(sent.map((c) => c.sent))})`);
  const m = (frame?.made_by ?? {}) as { [key: string]: unknown };
  if (m.tool !== NAME || m.model !== MODEL_ID || m.prompt !== PROMPT || m.synthetic !== true) out.push(`frame.0's made_by isn't filled with the tool ${NAME}, the model ${MODEL_ID}, the prompt and synthetic: true: ${show(m)}`);
  const unauthorized = s.fixture.calls.filter((c) => !c.authorized);
  if (unauthorized.length) out.push(`${unauthorized.length} calls reached the https fixture without Authorization: Bearer <the key>`);
  return out;
}

async function judgeKey(s: Scene): Promise<string[]> {
  if (!s.w || !s.fixture || !s.done || !s.away) return s.failures;
  const out: string[] = [];
  const places: [string, string][] = [
    ['the drawing\'s reply', s.done.text], ['the redirected drawing\'s reply', s.away.text],
    ['the record', JSON.stringify(await allEvents(s.w.hub))], ['the hub\'s output', s.w.said()],
    ...[s.fixture, s.elsewhere!].flatMap((f) => f.calls.map((c): [string, string] => [`the URL or body of a call the fixture got (${c.path})`, `${c.path}${c.query}\n${c.raw}`])),
  ];
  for (const file of filesUnder(s.w.base.home)) places.push([`the file ${file.slice(s.w.base.home.length)} under the hub's home`, readFileSync(file).toString('latin1')]);
  for (const [where, text] of places) out.push(...keyFormsIn(s.key, where, text));
  return out;
}

function judgeRedirect(s: Scene): string[] {
  if (!s.w || !s.away) return s.failures;
  const out: string[] = [];
  const r = s.away;
  const cause = (r.value.cause ?? {}) as { [key: string]: unknown };
  if (statusOf(r) !== 'BLOCKED' || cause.model !== NAME || !String(cause.redirect ?? '').includes('localhost')) out.push(`the drawing whose answer is a redirect to localhost:${s.elsewhere!.port} isn't BLOCKED with a cause naming the model ${NAME} and the redirect's host: ${brief(r)}`);
  if (s.elsewhere!.calls.length) out.push(`the hub followed the redirect off 127.0.0.1: the other host got ${s.elsewhere!.calls.length} calls (${s.elsewhere!.calls.map((c) => `${c.method} ${c.path}`).join(', ')})`);
  if (outputOf(r, 'frame.0')) out.push(`the redirected drawing has a frame.0: ${brief(r)}`);
  return out;
}

describe(`${AC[2]} the same job on an https fixture with a secret differs only in its endpoint and secret, no form of the key is found anywhere, and a redirect to another host ends BLOCKED naming it`, () => {
  it(`${AC[2]} the drawing on an https model with a secret ends done by hash with made_by filled, the key only in its Authorization header and in no form in the replies, record, hub output, home files or call bodies`, async () => {
    const s = await scene();
    none([...judgeDone(s), ...(await judgeKey(s))], 'the https drawing and the scan for its key');
  }, TIMEOUT);

  it(`${AC[2]} an answer that redirects to another host ends the drawing BLOCKED naming the model and that host, and the other host gets no call`, async () => {
    const s = await scene();
    none(judgeRedirect(s), 'the redirected drawing');
  }, TIMEOUT);
});
