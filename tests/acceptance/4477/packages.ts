import { generateKeyPairSync, sign } from 'node:crypto';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { canonicalize } from '../../../packages/contracts/src/index.ts';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';
import { tempDir, type Line } from './temp.ts';

export const CHECK_KIND = 'ext.ruler.probe';
export const JOB_KIND = 'acme.upper';

const NOTHING = 'export default function (_deep: unknown): void {}\n';
const CHECK = `export default async function (deep: any): Promise<void> {
  await deep.registerCheck('${CHECK_KIND}', async () => ({ outcome: 'passed', testsRun: 1, evidence: [], read: [], mask: null, failures: [] }));
}
`;
const JOB = `export default async function (deep: any): Promise<void> {
  await deep.registerCheck('ext.press.any', async () => ({ outcome: 'passed', testsRun: 1, evidence: [], read: [], mask: null, failures: [] }));
  await deep.registerJob('${JOB_KIND}', {
    schema: { params: { type: 'object', properties: {}, additionalProperties: false }, inputs: { text: { media: 'text/plain' } } },
    outputs: { text: { media: 'text/plain' } },
    key: ['tool', 'params', 'inputs'],
    output_checks: ['ext.press.any'],
    qualification: { fixtures: [{ name: 'fx', params: {}, inputs: { text: 'a' }, expect: { text: 'A' } }] },
  });
}
`;

export const manifestOf = (folder: string): Line => JSON.parse(readFileSync(join(folder, 'deepbuild.json'), 'utf8')) as Line;
const writeManifest = (folder: string, manifest: Line): void => writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify(manifest, null, 2));

export function restamped(folder: string, change: Line): string {
  writeManifest(folder, { ...manifestOf(folder), ...change });
  const digest = packageDigest(folder);
  writeManifest(folder, { ...manifestOf(folder), digest });
  return digest;
}
export function plainPackage(id: string, manifest: Line = {}, code: string = NOTHING): string {
  const folder = tempDir(`pkg-${id.replace('/', '-')}`);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'index.ts'), code);
  writeManifest(folder, { id, version: '1.0.0', digest: '' });
  restamped(folder, manifest);
  return folder;
}
export const checkPackage = (id: string): string => plainPackage(id, { checks: [CHECK_KIND] }, CHECK);
export const jobPackage = (id: string): string => plainPackage(id, { checks: ['ext.press.any'], jobs: [JOB_KIND], requires: { preview: ['deep.registerJob'] } }, JOB);
export const digestOf = (folder: string): string => packageDigest(folder);

export interface Signed { folder: string; digest: string; raw: Buffer }
export function signedPackage(id: string): Signed {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  const publisher_key = `ed25519:${raw.toString('hex')}`;
  const folder = plainPackage(id, { publisher_key });
  const { version, digest } = manifestOf(folder) as { version: string; digest: string };
  const signature = sign(null, canonicalize({ id, version, digest, publisher_key }), privateKey).toString('hex');
  writeManifest(folder, { ...manifestOf(folder), signature });
  return { folder, digest, raw };
}

const SHORTEST_FINGERPRINT = 16;
export function showsFingerprint(words: string, raw: Buffer): boolean {
  const hashed = [raw, Buffer.from(`ed25519:${raw.toString('hex')}`)].map((bytes) => createHash('sha256').update(bytes).digest());
  const hexes = [raw, ...hashed].map((bytes) => bytes.toString('hex').slice(0, SHORTEST_FINGERPRINT));
  const base64s = hashed.map((bytes) => bytes.toString('base64').slice(0, SHORTEST_FINGERPRINT));
  const joined = words.toLowerCase().replace(/[\s:]/g, '');
  return hexes.some((hex) => joined.includes(hex)) || base64s.some((text) => words.includes(text));
}
