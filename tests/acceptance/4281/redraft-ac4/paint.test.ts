import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const AC4 = 'AC4 #4281.438d81ba';
const MINUTE = 60_000;
const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const PROBE = fileURLToPath(new URL('./probe/', import.meta.url));
const TARGET = join(REPO, 'target', 'acceptance-4281-redraft-ac4');
const POWERSHELL = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const PLANT = 'validates_after_paint';

interface Painted { n: number; began_us: number; ended_us: number }
interface Report { probe: string; planted: string | null; frames_wanted: number; paint_ms: number; ended_by: string; frames: Painted[]; error?: string }

const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
const tilde = (text: string): string => text.replaceAll(homedir(), '~').replaceAll(homedir().replaceAll('\\', '/'), '~');

const folders: string[] = [];
afterAll(() => { for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); });
function tempFolder(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh4281ac4-')));
  folders.push(dir);
  return dir;
}

function requireWindows(): void {
  if (process.platform !== 'win32') blocked(`this criterion is the Windows app window's own and this machine runs ${process.platform}; run it on the reference Windows machine (README: How to run)`);
}

function buildProbe(features: string[], as: string): string {
  requireWindows();
  const dir = tempFolder();
  cpSync(PROBE, dir, { recursive: true });
  copyFileSync(join(REPO, 'Cargo.lock'), join(dir, 'Cargo.lock'));
  const env = { ...process.env, PATH: `${join(homedir(), '.cargo', 'bin')}${delimiter}${process.env.PATH ?? ''}`, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const args = ['build', '--manifest-path', join(dir, 'Cargo.toml'), ...(features.length ? ['--features', features.join(',')] : [])];
  const r = spawnSync('cargo', args, { cwd: REPO, env, encoding: 'utf8', timeout: 60 * MINUTE, maxBuffer: 1 << 26, windowsHide: true });
  const built = join(TARGET, 'debug', 'ac4-paint-probe.exe');
  if (r.status !== 0 || !existsSync(built)) blocked(`cargo ${args.slice(0, 1).concat(args.slice(3)).join(' ')} of the probe against vendor/gpui-pre-windows failed: exit ${r.status ?? r.signal}, stderr ${JSON.stringify(tilde(r.stderr ?? '').slice(-2500))}`);
  const copy = join(dir, `${as}.exe`);
  copyFileSync(built, copy);
  return copy;
}

function refreshPeriodMs(): number {
  const r = spawnSync(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_VideoController | ForEach-Object { $_.CurrentRefreshRate }'], { encoding: 'utf8', windowsHide: true, timeout: MINUTE });
  const rates = (r.stdout ?? '').split(/\s+/).map(Number).filter((hz) => Number.isFinite(hz) && hz > 1);
  if (!rates.length) blocked(`no display reports a refresh rate through Win32_VideoController (stdout ${JSON.stringify(r.stdout)}), so a refresh can't be measured; run signed in with a display attached`);
  return 1000 / Math.min(...rates);
}

function paint(bin: string): Report {
  const r = spawnSync(bin, [], { encoding: 'utf8', timeout: 2 * MINUTE, maxBuffer: 1 << 24, windowsHide: false });
  const said = tilde(`exit ${r.status ?? r.signal}, stdout ${JSON.stringify((r.stdout ?? '').slice(0, 1500))}, stderr ${JSON.stringify((r.stderr ?? '').slice(-1500))}`);
  let report: Report | undefined;
  try { report = JSON.parse((r.stdout ?? '').split('\n')[0] ?? '') as Report; } catch { blocked(`the probe printed no report: ${said}`); }
  if (!report || report.probe !== 'ac4-paint' || report.error !== undefined || !Array.isArray(report.frames)) return blocked(`the probe opened no window that drew: ${said}`);
  if (report.frames.length < 2) blocked(`the probe's window drew ${report.frames.length} frame(s), too few to ask for a frame while one paints: ${said}`);
  return report;
}

function missed(report: Report, periodMs: number): string[] {
  const bound = 2 * periodMs;
  const problems: string[] = [];
  const byN = new Map(report.frames.map((f) => [f.n, f]));
  for (let n = 1; n < report.frames_wanted; n++) {
    const asked = byN.get(n);
    const next = byN.get(n + 1);
    if (!asked) { problems.push(`frame ${n} was never drawn`); break; }
    if (!next) { problems.push(`frame ${n} asked for frame ${n + 1} while it painted, and no frame drew it (the probe ended by ${report.ended_by}, ${report.frames.length} frames drawn)`); break; }
    const gap = (next.began_us - asked.ended_us) / 1000;
    if (gap > bound) problems.push(`frame ${n + 1}, asked for while frame ${n} painted, began ${gap.toFixed(1)} ms after that paint, past the next frame's ${bound.toFixed(1)} ms (two refreshes of ${periodMs.toFixed(2)} ms)`);
  }
  return problems;
}

describe(`${AC4} An invalidation that arrives while a frame paints is drawn by the next frame`, () => {
  it(`${AC4} a Windows app window whose every paint asks for another frame while it paints draws each asked-for frame as the very next one`, () => {
    const bin = buildProbe([], 'ac4-paint-probe');
    const periodMs = refreshPeriodMs();
    const report = paint(bin);
    expect(report.planted, 'the probe built without the plant runs no plant').toBeNull();
    expect(missed(report, periodMs), `frames ${JSON.stringify(report.frames.slice(0, 40))}`).toEqual([]);
  }, 70 * MINUTE);

  it(`${AC4} (wrong program) a paint that validates its window after its callbacks run loses the frame asked for mid-paint, and the check fails it`, () => {
    const bin = buildProbe(['twin', 'gpui_windows/test-faults'], 'ac4-paint-probe-twin');
    const periodMs = refreshPeriodMs();
    const report = paint(bin);
    expect(report.planted, 'the twin build runs the plant gpui_windows::frame_path::plant_validates_after_paint').toBe(PLANT);
    const problems = missed(report, periodMs);
    expect(problems.length, `the check passed the planted twin: frames ${JSON.stringify(report.frames.slice(0, 40))}`).toBeGreaterThan(0);
    expect(problems[0]).toMatch(/^frame \d+(, asked for while frame \d+ painted, began| asked for frame \d+ while it painted)/);
  }, 70 * MINUTE);
});
