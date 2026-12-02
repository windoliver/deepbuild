import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AC2, MINUTE, NODE, cleanup, deep, expectCountedOnce, expectOpen, makeWorld, requireWindows, said, seedAuthorityAsk, shown, startHub } from '../../acceptance/1355/helpers.ts';

afterEach(cleanup, 3 * MINUTE);

const SIGNS_AS_WINDOWS_HELLO_WOULD = [
  "const { createPrivateKey, sign } = require('node:crypto');",
  "const { readFileSync } = require('node:fs');",
  'const sent = readFileSync(0);',
  "const covered = process.env.DH1355_COVERS === 'another confirmation' ? Buffer.from('another confirmation') : sent.subarray(0, sent.length - 1);",
  "console.log(JSON.stringify({ signature: sign('sha256', covered, createPrivateKey(readFileSync(process.env.DH1355_KEY))).toString('base64url') }));",
].join(String.fromCharCode(10));

async function answeredWithAProofOver(covers: 'this confirmation' | 'another confirmation') {
  requireWindows();
  const w = makeWorld();
  const handle = await seedAuthorityAsk(w, 'feature/login');
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const key = join(w.dir, 'hello-key.pem');
  writeFileSync(key, privateKey.export({ type: 'pkcs8', format: 'pem' }));
  writeFileSync(join(w.dir, 'sign'), SIGNS_AS_WINDOWS_HELLO_WOULD);
  mkdirSync(w.root, { recursive: true });
  writeFileSync(join(w.root, 'devices.json'), JSON.stringify([{ device: 'device:dh1355', name: 'Windows Hello on this PC', kind: 'enclave', public_key: publicKey.export({ type: 'spki', format: 'der' }).toString('base64url'), paired: Date.now() }]));
  const hub = await startHub(w, { DEEP_HUB_TEST_HELLO: NODE, DH1355_KEY: key, DH1355_COVERS: covers });
  return { hub, handle, answered: await deep(w, ['inbox', 'answer', handle, 'decline']) };
}

describe(`${AC2} the hub counts an answer on Windows only by a proof the key Windows Hello holds made over that confirmation`, () => {
  it(`${AC2} a proof made by the recorded key over this confirmation's own challenge counts the answer once`, async () => {
    const { hub, handle, answered } = await answeredWithAProofOver('this confirmation');
    expect(answered.code, `${AC2} with a proof over its own challenge, deep inbox answer ${handle} exits 0: ${shown(answered)}`).toBe(0);
    await expectCountedOnce(hub, handle, 'decline', 'once the recorded key proved this confirmation');
  }, 10 * MINUTE);

  it(`${AC2} a proof made by the recorded key over another confirmation is refused, naming Windows Hello, and the ask stays open`, async () => {
    const { hub, handle, answered } = await answeredWithAProofOver('another confirmation');
    await expectOpen(hub, handle, 'answered decline with a proof over another confirmation');
    expect(answered.code, `${AC2} with a proof over another confirmation, deep inbox answer ${handle} exits 3: ${shown(answered)}`).toBe(3);
    expect(said(answered), `${AC2} the refusal names Windows Hello: ${shown(answered)}`).toMatch(/Windows Hello/);
  }, 10 * MINUTE);
});
