import { generateKeyPairSync } from 'node:crypto';

const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const str = (s) => { const b = Buffer.from(s); return Buffer.concat([u32(b.length), b]); };

export function hardware(name) {
  const pair = generateKeyPairSync('ed25519');
  const type = 'sk-ssh-ed25519@openssh.com', app = 'ssh:3850';
  const blob = Buffer.concat([str(type), str(Buffer.from(pair.publicKey.export({ format: 'jwk' }).x, 'base64url')), str(app)]);
  return { name, type, blob, pair, app, line: `${name} namespaces="git" ${type} ${blob.toString('base64')}\n` };
}
