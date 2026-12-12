import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { generateRust, registry, type Schema } from '../../../packages/contracts/src/index.ts';
import { openExtensionHost, openTrust, packageDigest, type ExtensionHost } from '../../../packages/extension-host/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const AC1 = 'AC1 #5402.52712497';
export const TIMEOUT = 1_800_000;

const folders: string[] = [];
const closing: { close(): Promise<void> }[] = [];
afterAll(async () => {
  for (const c of closing.reverse()) await c.close();
  for (const dir of folders) rmSync(dir, { recursive: true, force: true });
}, 120_000);

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
function tempFolder(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-5402-${tag}-`)));
  folders.push(dir);
  return dir;
}

export async function openHost(): Promise<ExtensionHost> {
  const dir = tempFolder('host');
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  closing.push(record, supervisor);
  const trust = await openTrust({ record, now: Date.now });
  mkdirSync(join(dir, 'home'));
  const host = await openExtensionHost({ record, supervisor, trust, home: join(dir, 'home'), now: Date.now, release: [] });
  closing.push(host);
  await host.ready();
  return host;
}

export function setKindPackage(id: string, kind: string, field: string, rule: Schema, inside: unknown): string {
  const dir = tempFolder('package');
  const set = { type: 'object', properties: { [field]: rule }, additionalProperties: false };
  const descriptor = {
    schema: { params: { type: 'object', properties: { set }, additionalProperties: false }, inputs: {} },
    outputs: { out: { media: 'application/json' } },
    key: ['tool', 'params', 'inputs'],
    output_checks: [],
    qualification: { fixtures: [{ name: 'distinct', params: { set: { [field]: inside } }, inputs: {}, expect: { out: '{}' } }] },
  };
  writeFileSync(join(dir, 'index.ts'), `export default async function (deep: any): Promise<void> {\n  await deep.registerJob(${JSON.stringify(kind)}, ${JSON.stringify(descriptor)});\n}\n`);
  const manifest = { id, version: '1.0.0', digest: '', jobs: [kind], requires: { preview: ['deep.registerJob'] } };
  writeFileSync(join(dir, 'deepbuild.json'), JSON.stringify(manifest));
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), JSON.stringify(manifest));
  return dir;
}

export async function registrationRefusal(host: ExtensionHost, from: string): Promise<string | null> {
  try {
    await host.install({ from, builtBy: null });
    return null;
  } catch (e) {
    return message(e);
  }
}

export function paramsRefusal(host: ExtensionHost, kind: string, params: unknown): string | null {
  try {
    host.jobParams(kind, params);
    return null;
  } catch (e) {
    return message(e);
  }
}

export const contractsReading = (name: string, schema: Schema, text: string): string => (registry([{ name, schema }]).validate(name, JSON.parse(text)).ok ? 'taken' : 'refused');

const RUST_MAIN = `mod generated;
use std::io::{BufRead, Write};
fn main() {
    let schema = std::env::args().nth(1).expect("schema name");
    let mut out = std::io::stdout().lock();
    for line in std::io::stdin().lock().lines() {
        let line = line.expect("stdin");
        match generated::roundtrip(&schema, &line) {
            Ok(_) => writeln!(out, "taken").expect("stdout"),
            Err(_) => writeln!(out, "refused").expect("stdout"),
        }
    }
}
`;

let rustTarget: string | undefined;
export function rustReadings(name: string, schema: Schema, texts: string[]): string[] {
  rustTarget ??= tempFolder('rust-target');
  const crate = tempFolder('rust-crate');
  const bin = `unique-${name.replace(/[^a-z0-9]+/g, '-')}`.replace(/-+$/, '');
  mkdirSync(join(crate, 'src'));
  writeFileSync(join(crate, 'Cargo.toml'), [
    '[package]', `name = ${JSON.stringify(bin)}`, 'version = "0.0.0"', 'edition = "2021"', 'publish = false', '',
    '[dependencies]', `deep-contracts = { path = ${JSON.stringify(join(REPO, 'crates', 'deep-contracts'))} }`, '', '[workspace]', '',
  ].join('\n'));
  writeFileSync(join(crate, 'src', 'generated.rs'), generateRust([{ name, schema }]));
  writeFileSync(join(crate, 'src', 'main.rs'), RUST_MAIN);
  const env = { ...process.env, CARGO_TARGET_DIR: rustTarget, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const built = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--offline', '--quiet'], { cwd: crate, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (built.status !== 0) throw Error(`BLOCKED: cargo build of the generated Rust for ${name} exits ${String(built.status)}: ${built.stderr.slice(-2500)}`);
  const ran = spawnSync(join(rustTarget, 'debug', bin), [name], { input: `${texts.join('\n')}\n`, encoding: 'utf8' });
  if (ran.status !== 0) throw Error(`BLOCKED: the generated Rust for ${name} exits ${String(ran.status)}: ${ran.stderr.slice(-2500)}`);
  return ran.stdout.trim().split('\n');
}
