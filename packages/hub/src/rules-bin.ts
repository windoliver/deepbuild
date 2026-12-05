import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { writeSynced } from './vfs.js';

const MAGIC = Buffer.from('DEEPRULE', 'latin1');
const VERSION = 1;

const sha256 = (bytes: Uint8Array): Buffer => createHash('sha256').update(bytes).digest();

const u32 = (n: number): Buffer => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};

function encode(value: unknown, out: Buffer[]): boolean {
  if (value === null) out.push(Buffer.of(0));
  else if (value === true) out.push(Buffer.of(1));
  else if (value === false) out.push(Buffer.of(2));
  else if (typeof value === 'number') {
    const b = Buffer.alloc(9);
    b[0] = 3;
    b.writeDoubleLE(value, 1);
    out.push(b);
  } else if (typeof value === 'string') {
    const text = Buffer.from(value, 'utf8');
    if (text.toString('utf8') !== value) return false;
    out.push(Buffer.of(4), u32(text.length), text);
  } else if (Array.isArray(value)) {
    out.push(Buffer.of(5), u32(value.length));
    return value.every((item) => encode(item, out));
  } else if (typeof value === 'object') {
    const fields = Object.entries(value as Record<string, unknown>);
    out.push(Buffer.of(6), u32(fields.length));
    return fields.every(([key, item]) => {
      const name = Buffer.from(key, 'utf8');
      if (name.toString('utf8') !== key) return false;
      out.push(u32(name.length), name);
      return encode(item, out);
    });
  } else return false;
  return true;
}

export function rulesBin(text: string): Buffer | undefined {
  let value: unknown;
  try { value = JSON.parse(text); } catch { return undefined; }
  if (text !== `${JSON.stringify(value, null, 2)}\n`) return undefined;
  const out = [MAGIC, u32(VERSION), sha256(Buffer.from(text, 'utf8'))];
  if (!encode(value, out)) return undefined;
  const signed = Buffer.concat(out);
  return Buffer.concat([signed, sha256(signed)]);
}

export function writeRulesBin(dir: string, text: string): void {
  const bin = rulesBin(text);
  if (bin) writeSynced(join(dir, 'rules.bin'), bin);
}
