import { afterEach, describe, expect, it } from 'vitest';
import { openEvidenceStore, type TextRequest } from '../../../packages/evidence/src/index.ts';
import { ALNUM, T0, anyUse, base64Form, everyForm, filesContaining, mulberry32, removeRoots, storeText, stored, tempRoot, text, utf8, word } from '../15/helpers.ts';

afterEach(removeRoots);

async function storeLog(run: TextRequest['run'], chunks: (string | Uint8Array)[]) {
  const root = tempRoot();
  const store = await openEvidenceStore({ root, now: () => T0 });
  const writer = store.connect({ role: 'deepbuild', via: 'job' });
  const result = await storeText(writer, { kind: 'log', source: 'job:test-run', redaction: 'complete', license: anyUse, ...(run && { run }) }, chunks);
  const hash = stored(result);
  const label = result.status === 'stored' ? result.evidence.redaction : 'refused';
  return { root, label, out: text(await store.read(hash)) };
}

function expectGone(root: string, out: string, needle: string, what: string) {
  expect(out.includes(needle), `${what} survived in the stored output`).toBe(false);
  expect(filesContaining(root, needle), `${what} is in a file the store wrote`).toEqual([]);
}

describe('#15.3ce12c4e A planted fake API key in a log is redacted before storage', () => {
  it('#15.3ce12c4e a planted AWS access key and GitHub token are gone from every stored file, the rest of the log kept', async () => {
    const rng = mulberry32(3124);
    const keys = [
      { name: 'the planted AWS access key', key: `AKIA${word(rng, 16, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567')}` },
      { name: 'the planted GitHub token', key: `ghp_${word(rng, 36)}` },
    ];
    const log = `deploy: step 3 of 5\naws_access_key_id=${keys[0]!.key}\npushing with ${keys[1]!.key}\ndeploy: done\n`;
    const { root, label, out } = await storeLog(undefined, [log]);
    for (const { name, key } of keys) expectGone(root, out, key, name);
    expect(out).toContain('deploy: step 3 of 5\n');
    expect(out).toContain('deploy: done\n');
    expect(label).toBe('complete');
  });
});

describe('#15.a6e6d90c A planted secret with no recognizable pattern, printed by a test as plain text, base64 and URL-encoded and split across two output chunks, is scrubbed from all three before storage, and output that can\'t be scrubbed is labelled redaction: incomplete', () => {
  const rng = mulberry32(0xa6e6);
  const secret = `${word(rng, 12)}/${word(rng, 6)}+${word(rng, 6)}`;
  const wanted = ['raw', 'URL-encoded, upper-case hex', 'base64 standard at offset 0'];
  const forms = everyForm(secret).filter((form) => wanted.includes(form.name));
  const lines = forms.map((form) => `  received ${form.printed}\n`);
  const output = `test: checkout › pays\n${lines.join('')}  ok\n`;

  it.each(forms.map((form, n) => ({ split: form.name, n })))('#15.a6e6d90c the secret is scrubbed in all three forms when the output is cut in the middle of its $split form', async ({ n }) => {
    const at = output.indexOf(lines[n]!) + 11 + Math.floor(forms[n]!.printed.length / 2);
    const { root, label, out } = await storeLog({ held: [secret] }, [output.slice(0, at), output.slice(at)]);
    for (const form of forms) expectGone(root, out, form.core, `the secret's ${form.name} form`);
    expectGone(root, out, secret, 'the raw secret');
    expect(out.startsWith('test: checkout › pays\n'), 'the line before the secret changed').toBe(true);
    expect(out.endsWith('  ok\n'), 'the line after the secret changed').toBe(true);
    expect(label).toBe('complete');
  });

  it('#15.a6e6d90c output the scrub cannot read, bytes that are not UTF-8, is labelled redaction: incomplete', async () => {
    const { label } = await storeLog({ held: [secret] }, ['test: binary dump\n', new Uint8Array([0x6f, 0x6b, 0x20, 0xff, 0xfe, 0xc3, 0x0a])]);
    expect(label, 'output that cannot be scrubbed kept the label complete').toBe('incomplete');
  });
});

describe('#15.119605ac A run passed `CI=true`, `NODE_ENV=test`, `TZ=UTC`, a leased `PORT=3000`, `API_TOKEN=k3yZ9` and `BUILD_ID` set to a 24-character random word keeps `http://localhost:3000/cart`, `NODE_ENV=test` and `12:00 UTC` in its stored output byte for byte, while `k3yZ9` and the 24-character word are scrubbed in every form; a scrub of every passed value strips `test` and `3000` and fails this test, naming the line, and one that goes by names alone misses the 24-character word and fails it too', () => {
  it('#15.119605ac short plain values stay byte for byte; k3yZ9 and the 24-character BUILD_ID are scrubbed in every form', async () => {
    const buildId = word(mulberry32(119_605), 24);
    const env = { CI: 'true', NODE_ENV: 'test', TZ: 'UTC', PORT: '3000', API_TOKEN: 'k3yZ9', BUILD_ID: buildId };
    const kept = ['GET http://localhost:3000/cart -> 200', 'NODE_ENV=test', 'cart closes at 12:00 UTC'];
    const secrets = [{ name: 'API_TOKEN k3yZ9', value: 'k3yZ9' }, { name: `BUILD_ID ${buildId}`, value: buildId }];
    const printed = secrets.flatMap(({ value }) => everyForm(value).map((form) => `value: ${form.printed}`));
    const { root, out } = await storeLog({ env }, [`${[...kept, ...printed].join('\n')}\n`]);
    for (const line of kept) expect(out.split('\n'), `the stored output changed the line ${JSON.stringify(line)}`).toContain(line);
    for (const { name, value } of secrets) {
      for (const form of everyForm(value)) expectGone(root, out, form.core, `${name} in its ${form.name} form`);
    }
  });
});

describe('#15.9ac8218e A planted secret base64-encoded after 0, 1 and 2 leading bytes, as in the `Authorization: Basic` value for `user:<secret>`, in both the standard and URL-safe alphabets, is scrubbed from all six forms before storage; a scrub that matches only the secret\'s own base64 misses offsets 1 and 2, and one that knows only the standard alphabet misses the URL-safe forms, and each fails this test, naming the form it missed', () => {
  it('#15.9ac8218e the secret in Authorization: Basic values for al:, bob: and user: is scrubbed in both alphabets', async () => {
    const rng = mulberry32(0x9ac8);
    const users = ['al', 'bob', 'user'];
    let secret = '';
    for (;;) {
      secret = word(rng, 24, `${ALNUM}~!?`);
      if (users.every((user) => /[+/]/.test(base64Form(utf8(secret), utf8(`${user}:`), 'standard').core))) break;
    }
    const forms = users.flatMap((user, offset) => (['standard', 'url-safe'] as const).map((alphabet) => ({
      name: `base64 ${alphabet} at offset ${offset} (${user}:<secret>)`,
      alphabet,
      ...base64Form(utf8(secret), utf8(`${user}:`), alphabet),
    })));
    const lines = forms.map((form) => (form.alphabet === 'standard' ? `Authorization: Basic ${form.printed}` : `GET /hook?auth=${form.printed}`));
    const { root, out } = await storeLog({ held: [secret] }, [`${lines.join('\n')}\n`]);
    expect(forms[0]!.core, 'offset 0 is the secret\'s own base64').toBe(Buffer.from(secret).toString('base64'));
    for (const form of forms.filter((f) => f.alphabet === 'url-safe')) expect(form.core, `${form.name} equals its standard form`).toMatch(/[-_]/);
    for (const form of forms) expectGone(root, out, form.core, `the secret's ${form.name} form`);
    expectGone(root, out, secret, 'the raw secret');
    expect(out.split('\n').filter((line) => line.startsWith('Authorization: Basic ')), 'an Authorization line lost its prefix').toHaveLength(3);
  });
});
