import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { REPO, WORK, runToTheEnd, withoutGit } from './spawns.ts';

const B2 = 'B2 #4636.59310996';
const WINDOWS_TARGET = 'x86_64-pc-windows-msvc';
const STANDALONE = join(REPO, 'packages/supervisor/native/helper-windows.rs');
const WINDOWS_CALLS = ['CreateJobObjectW', 'AssignProcessToJobObject', 'CreateToolhelp32Snapshot', 'Process32NextW', 'SetSecurityInfo', 'CreateAppContainerProfile', 'CreateRestrictedToken', 'CreateSemaphoreW', 'ReleaseSemaphore', 'DuplicateHandle'];
const tail = (text: string | null | undefined): string => (text ?? '').trim().split('\n').slice(-20).join('\n');

async function windowsBuildIr(): Promise<string> {
  const installed = spawnSync('rustup', ['target', 'list', '--installed'], { encoding: 'utf8', cwd: REPO, env: withoutGit() });
  if (installed.status !== 0 || !installed.stdout.split('\n').includes(WINDOWS_TARGET)) throw Error(`BLOCKED: rustup has no ${WINDOWS_TARGET} target here (rustup target add ${WINDOWS_TARGET})`);
  const targetDir = join(WORK, 'windows');
  const deps = join(targetDir, WINDOWS_TARGET, 'debug', 'deps');
  const irFiles = (): string[] => (existsSync(deps) ? readdirSync(deps).filter((name) => /^deep_supervisor(?:-[0-9a-f]+)?\.ll$/.test(name)) : []);
  const cargo = async (args: string[]) => {
    const built = await runToTheEnd('cargo', args, { cwd: REPO, timeout: 1_500_000, env: { ...withoutGit(), CARGO_TARGET_DIR: targetDir, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' } });
    if (built.error) throw Error(`BLOCKED: cargo didn't run (${built.error.message})`);
    return built;
  };
  const cleaned = await cargo(['clean', '-p', 'deep-supervisor', '--target', WINDOWS_TARGET]);
  expect(cleaned.status, `cargo clean -p deep-supervisor:\n${tail(cleaned.stderr)}`).toBe(0);
  for (const name of irFiles()) rmSync(join(deps, name));
  const irOf = (part: string[]) => cargo(['rustc', '--locked', '--target', WINDOWS_TARGET, '-p', 'deep-supervisor', ...part, '--', '--emit=llvm-ir', '-C', 'codegen-units=1']);
  const lib = await irOf(['--lib']);
  expect(lib.status, `cargo rustc --lib for ${WINDOWS_TARGET}:\n${tail(lib.stderr)}`).toBe(0);
  const bin = await irOf(['--bin', 'deep-supervisor']);
  expect(irFiles().length, `IR of the lib and of the binary, written before the binary's link, which needs a Windows linker (binary: exit ${bin.status}):\n${tail(bin.stderr)}`).toBeGreaterThanOrEqual(2);
  return irFiles().map((name) => readFileSync(join(deps, name), 'utf8')).join('\n');
}

describe(`${B2} the Windows helper is part of crates/deep-supervisor`, () => {
  it(`${B2} native/helper-windows.rs is gone, and the Windows build of crates/deep-supervisor calls the Job Object, Toolhelp32, pipe security, AppContainer, restricted token, semaphore and handle calls the standalone helper made`, async () => {
    expect.soft(existsSync(STANDALONE), 'packages/supervisor/native/helper-windows.rs is still there').toBe(false);
    const ir = await windowsBuildIr();
    expect(WINDOWS_CALLS.filter((name) => !ir.includes(name)), `Windows calls the ${WINDOWS_TARGET} build of crates/deep-supervisor never names`).toEqual([]);
  }, 1_800_000);

  it(`${B2} on win32, build-helper.mjs builds dist/helper.exe from crates/deep-supervisor with cargo and compiles nothing with rustc`, () => {
    const bin = mkdtempSync(join(tmpdir(), 'deep-4636-tools-'));
    try {
      const log = join(bin, 'calls.log');
      for (const tool of ['cargo', 'cargo.exe', 'rustc', 'rustc.exe']) {
        writeFileSync(join(bin, tool), `#!/bin/sh\nprintf '%s %s\\n' "${tool.replace('.exe', '')}" "$*" >> '${log}'\nexit 0\n`);
        chmodSync(join(bin, tool), 0o755);
      }
      const asWindows = join(bin, 'as-win32.mjs');
      writeFileSync(asWindows, "Object.defineProperty(process, 'platform', { value: 'win32' });\n");
      const targetDir = join(bin, 'target');
      mkdirSync(targetDir);
      const run = spawnSync(process.execPath, ['--import', pathToFileURL(asWindows).href, join(REPO, 'packages/supervisor/build-helper.mjs')], {
        cwd: REPO, encoding: 'utf8', timeout: 120_000,
        env: { ...withoutGit(), PATH: `${bin}${delimiter}${process.env.PATH ?? ''}`, CARGO: join(bin, 'cargo'), RUSTC: join(bin, 'rustc'), CARGO_TARGET_DIR: targetDir },
      });
      const calls = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : [];
      expect(calls.filter((call) => call.startsWith('rustc ')), `rustc calls (build-helper exit ${run.status}: ${tail(run.stderr)})`).toEqual([]);
      expect(calls.filter((call) => /^cargo .*\bbuild\b/.test(call) && /(?:-p|--package)[ =]deep-supervisor\b|--bin[ =]deep-supervisor\b|--manifest-path[ =]\S*crates\/deep-supervisor\/Cargo\.toml/.test(call)).length,
        `cargo builds of crates/deep-supervisor among ${JSON.stringify(calls)}`).toBeGreaterThan(0);
    } finally {
      rmSync(bin, { recursive: true, force: true });
    }
  });

  it(`${B2} on Windows, dist/helper.exe built from the crate answers procs and an unknown subcommand as the standalone helper did`, () => {
    if (process.platform !== 'win32') throw Error(`BLOCKED: no Windows host; ${process.platform} can't run dist/helper.exe, so the subcommands' output and exit codes are unproven here`);
    const exe = join(REPO, 'packages/supervisor/dist/helper.exe');
    const procs = spawnSync(exe, ['procs', String(process.pid)], { encoding: 'utf8', windowsHide: true });
    expect(procs.status, procs.stderr).toBe(0);
    expect(procs.stdout.trim()).toMatch(new RegExp(`^${process.pid} ${process.ppid} 0 \\S+$`));
    const unknown = spawnSync(exe, ['no-such-subcommand'], { encoding: 'utf8', windowsHide: true });
    expect(unknown.status).toBe(1);
    expect(unknown.stderr).toMatch(/^usage: helper own-pipe <pipe> \| .* \| scan \[name \.\.\.\] \| procs \[pid \.\.\.\] \| /);
  });
});
