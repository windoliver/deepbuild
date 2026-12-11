import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, WORK, runToTheEnd, withoutGit } from './windows.ts';

const B1 = 'B1 #5309.daac7d12';
const WINDOWS_TARGET = 'x86_64-pc-windows-msvc';
const CREDENTIAL_CALLS = ['CredReadW', 'CredWriteW', 'CredDeleteW'];
const tail = (text: string | null | undefined): string => (text ?? '').trim().split('\n').slice(-20).join('\n');

async function windowsLibIr(): Promise<string> {
  const installed = spawnSync('rustup', ['target', 'list', '--installed'], { encoding: 'utf8', cwd: REPO, env: withoutGit() });
  if (installed.status !== 0 || !installed.stdout.split('\n').includes(WINDOWS_TARGET)) throw Error(`BLOCKED: rustup has no ${WINDOWS_TARGET} target here (rustup target add ${WINDOWS_TARGET})`);
  const targetDir = join(WORK, 'windows');
  const deps = join(targetDir, WINDOWS_TARGET, 'debug', 'deps');
  const irFiles = (): string[] => (existsSync(deps) ? readdirSync(deps).filter((name) => /^deep_supervisor(?:-[0-9a-f]+)?\.ll$/.test(name)) : []);
  const cargo = async (args: string[]) => {
    const ran = await runToTheEnd('cargo', args, { cwd: REPO, timeout: 1_500_000, env: { ...withoutGit(), CARGO_TARGET_DIR: targetDir, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' } });
    if (ran.error) throw Error(`BLOCKED: cargo didn't run (${ran.error.message})`);
    return ran;
  };
  const cleaned = await cargo(['clean', '-p', 'deep-supervisor', '--target', WINDOWS_TARGET]);
  expect(cleaned.status, `cargo clean -p deep-supervisor:\n${tail(cleaned.stderr)}`).toBe(0);
  for (const name of irFiles()) rmSync(join(deps, name));
  const lib = await cargo(['rustc', '--locked', '--target', WINDOWS_TARGET, '-p', 'deep-supervisor', '--lib', '--', '--emit=llvm-ir', '-C', 'codegen-units=1']);
  expect(lib.status, `cargo rustc --lib for ${WINDOWS_TARGET}:\n${tail(lib.stderr)}`).toBe(0);
  expect(irFiles(), 'the lib IR cargo wrote').toHaveLength(1);
  return readFileSync(join(deps, irFiles()[0]!), 'utf8');
}

describe(`${B1} the Windows build of crates/deep-supervisor`, () => {
  it(`${B1} the ${WINDOWS_TARGET} build of crates/deep-supervisor calls the Credential Manager's CredReadW, CredWriteW and CredDeleteW`, async () => {
    const ir = await windowsLibIr();
    expect(CREDENTIAL_CALLS.filter((name) => !new RegExp(`@(?:__imp_)?${name}\\b`).test(ir)), `Credential Manager calls the ${WINDOWS_TARGET} build of crates/deep-supervisor never names as a symbol`).toEqual([]);
  }, 1_800_000);
});
