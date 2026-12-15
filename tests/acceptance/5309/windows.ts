import { syncBuiltinESMExports } from 'node:module';
import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { expect } from 'vitest';
import type { SecretStore } from '../../../packages/extension-host/src/index.ts';

export const REPO = resolve(import.meta.dirname, '../../..');
export const WORK = join(REPO, 'target/acceptance-5309');
export const withoutGit = (env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith('GIT_')));

const seen: string[][] = [];
let recording = false;
const cp = process.getBuiltinModule('node:child_process');
const prototype = cp.ChildProcess.prototype as ChildProcess & { spawn(options: { file: string; args?: string[] }): unknown };
const asyncSpawn = prototype.spawn;
prototype.spawn = function (this: ChildProcess, options: { file: string; args?: string[] }) {
  if (recording) seen.push([options.file, ...(options.args ?? []).slice(1)]);
  return asyncSpawn.call(this, options);
};
for (const name of ['spawnSync', 'execFileSync', 'execSync'] as const) {
  const real = cp[name] as (...args: unknown[]) => unknown;
  (cp as Record<string, unknown>)[name] = (file: string, args?: unknown, ...rest: unknown[]) => {
    if (recording) seen.push([file, ...(Array.isArray(args) ? args.map(String) : [])]);
    return real(file, args, ...rest);
  };
}
syncBuiltinESMExports();

export interface Finished { status: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string; error?: Error }
export function runToTheEnd(file: string, args: string[], options: SpawnOptions = {}): Promise<Finished> {
  return new Promise((done) => {
    const child = cp.spawn(file, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout?.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk; });
    child.stderr?.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk; });
    child.on('error', (error) => done({ status: null, signal: null, stdout, stderr, error }));
    child.on('close', (status, signal) => done({ status, signal, stdout, stderr }));
  });
}

const HELPER = resolve(REPO, 'packages/supervisor/dist/helper').toLowerCase();
const isTheHelper = (file: string): boolean => resolve(file).toLowerCase().replace(/\.exe$/, '') === HELPER;
const formsOf = (value: string): string[] => {
  const bytes = Buffer.from(value, 'utf8');
  const wide = Buffer.from(value, 'utf16le');
  return [value, bytes.toString('hex'), bytes.toString('base64'), bytes.toString('base64url'), wide.toString('hex'), wide.toString('base64'), encodeURIComponent(value)];
};
const carries = (argv: readonly string[], value: string): boolean => {
  const line = argv.join(' ');
  return formsOf(value).some((form) => line.includes(form) || line.toLowerCase().includes(form.toLowerCase()));
};

export async function throughTheHelperOnly<T>(call: () => Promise<T>, values: readonly string[]): Promise<T> {
  seen.length = 0;
  recording = true;
  let settled: PromiseSettledResult<T>;
  try {
    [settled] = await Promise.allSettled([call()]) as [PromiseSettledResult<T>];
  } finally {
    recording = false;
  }
  const spawned = seen.map((argv) => [...argv]);
  expect(spawned.filter(([file = '']) => !isTheHelper(file)), 'programs the store call spawned besides packages/supervisor/dist/helper').toEqual([]);
  expect(spawned.filter((argv) => values.some((value) => carries(argv, value))), 'spawned command lines that carry the value, raw or encoded').toEqual([]);
  expect(settled, 'the store call').toMatchObject({ status: 'fulfilled' });
  return (settled as PromiseFulfilledResult<T>).value;
}

export async function windowsSecretStore(): Promise<SecretStore> {
  if (process.platform !== 'win32') throw Error(`BLOCKED: no Windows host; ${process.platform} has no Credential Manager and can't run packages/supervisor/dist/helper.exe, so the Windows store is unproven here`);
  if (!existsSync(join(REPO, 'packages/supervisor/dist/helper.exe'))) throw Error('BLOCKED: no packages/supervisor/dist/helper.exe; npm run build --workspaces builds it from crates/deep-supervisor');
  const { osSecrets } = await import('../../../packages/extension-host/src/sources.ts');
  return osSecrets();
}

export const keyOf = (name: string): string => `deepbuild/acceptance-5309/${name}_${process.pid}_${randomBytes(4).toString('hex')}`;
export const targetOf = (key: string): string => `deepbuild.secret/${key}`;
export const utf8Hex = (value: string): string => Buffer.from(value, 'utf8').toString('hex');

const CREDENTIALS_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$request = [Console]::In.ReadToEnd() | ConvertFrom-Json
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public class Credential5309Seen {
  public bool Found { get; set; }
  public uint Type { get; set; }
  public uint Persist { get; set; }
  public string TargetName { get; set; }
  public string UserName { get; set; }
  public string Blob { get; set; }
}
public static class Credential5309 {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct CREDENTIAL {
    public uint Flags;
    public uint Type;
    public string TargetName;
    public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public uint CredentialBlobSize;
    public IntPtr CredentialBlob;
    public uint Persist;
    public uint AttributeCount;
    public IntPtr Attributes;
    public string TargetAlias;
    public string UserName;
  }
  [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CredRead(string target, uint type, uint flags, out IntPtr credential);
  [DllImport("advapi32.dll", EntryPoint = "CredWriteW", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CredWrite(ref CREDENTIAL credential, uint flags);
  [DllImport("advapi32.dll", EntryPoint = "CredDeleteW", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CredDelete(string target, uint type, uint flags);
  [DllImport("advapi32.dll", EntryPoint = "CredFree")]
  static extern void CredFree(IntPtr buffer);
  const int NOT_FOUND = 1168;
  public static Credential5309Seen Read(string target) {
    IntPtr found;
    if (!CredRead(target, 1, 0, out found)) {
      int error = Marshal.GetLastWin32Error();
      if (error == NOT_FOUND) return new Credential5309Seen();
      throw new Win32Exception(error);
    }
    try {
      CREDENTIAL credential = (CREDENTIAL)Marshal.PtrToStructure(found, typeof(CREDENTIAL));
      byte[] blob = new byte[credential.CredentialBlobSize];
      if (blob.Length > 0) Marshal.Copy(credential.CredentialBlob, blob, 0, blob.Length);
      Credential5309Seen seen = new Credential5309Seen();
      seen.Found = true;
      seen.Type = credential.Type;
      seen.Persist = credential.Persist;
      seen.TargetName = credential.TargetName;
      seen.UserName = credential.UserName;
      seen.Blob = BitConverter.ToString(blob).Replace("-", "").ToLowerInvariant();
      return seen;
    } finally {
      CredFree(found);
    }
  }
  public static void Write(string target, string user, string blobHex) {
    byte[] blob = new byte[blobHex.Length / 2];
    for (int i = 0; i < blob.Length; i++) blob[i] = Convert.ToByte(blobHex.Substring(i * 2, 2), 16);
    CREDENTIAL credential = new CREDENTIAL();
    credential.Type = 1;
    credential.Persist = 2;
    credential.TargetName = target;
    credential.UserName = user;
    credential.CredentialBlobSize = (uint)blob.Length;
    credential.CredentialBlob = Marshal.AllocHGlobal(Math.Max(blob.Length, 1));
    try {
      Marshal.Copy(blob, 0, credential.CredentialBlob, blob.Length);
      if (!CredWrite(ref credential, 0)) throw new Win32Exception(Marshal.GetLastWin32Error());
    } finally {
      Marshal.FreeHGlobal(credential.CredentialBlob);
    }
  }
  public static void Delete(string target) {
    if (!CredDelete(target, 1, 0)) {
      int error = Marshal.GetLastWin32Error();
      if (error != NOT_FOUND) throw new Win32Exception(error);
    }
  }
}
'@
switch ($request.op) {
  'read' { [Credential5309]::Read($request.target) | ConvertTo-Json -Compress }
  'write' { [Credential5309]::Write($request.target, $request.user, $request.blob); 'written' }
  'delete' { [Credential5309]::Delete($request.target); 'deleted' }
}
`;

function credentialManager(request: Record<string, string>): string {
  const folder = mkdtempSync(join(tmpdir(), 'deep-5309-credentials-'));
  try {
    const script = join(folder, 'credentials.ps1');
    writeFileSync(script, CREDENTIALS_SCRIPT);
    const powershell = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const ran = cp.spawnSync(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { input: JSON.stringify(request), encoding: 'utf8', windowsHide: true, timeout: 120_000 });
    if (ran.status !== 0) throw Error(`BLOCKED: PowerShell's Credential Manager ${request.op} of ${request.target} didn't run (exit ${ran.status}): ${(ran.stderr || ran.error?.message || '').trim().slice(0, 600)}`);
    return ran.stdout.trim().split(/\r?\n/).at(-1) ?? '';
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

export interface CredentialSeen { Found: boolean; Type?: number; Persist?: number; TargetName?: string; UserName?: string; Blob?: string }
export const credentialAt = (target: string): CredentialSeen => JSON.parse(credentialManager({ op: 'read', target })) as CredentialSeen;
export const writeCredential = (target: string, user: string, value: string): void => { credentialManager({ op: 'write', target, user, blob: utf8Hex(value) }); };
export const eraseCredential = (target: string): void => { credentialManager({ op: 'delete', target }); };
