import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, expect } from 'vitest';
import { REPO, Pool, canon, driveBin, pieceOf, putPiece, runSeed, show, word, type Obj } from '../184/helpers.ts';
import { obj, type JsonObject } from '../190/helpers.ts';
import { piece, type ItemSpec } from '../416/interfaces/helpers.ts';
import { DOC, lockPlay, openHub, playtestSpec, runCheck, shown, type Hub, type Result } from '../556/helpers.ts';
import { moduleOf, packOf, readOffset, sideLib, writeOffsets } from '../939/helpers.ts';
import { stuckOf } from '../1069/judges.ts';
import { CONTROLS, FORM, HALF, HERO, PAD, POS, RUNS, SEED, bytesOf, hazardInput, sideIface, type Box, type Level } from './fixtures.ts';
import { hazardProgram, hazardWrites } from './programs.ts';

export { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
export { canon, driveBin, lockPlay, playtestSpec, runCheck, runSeed, show, shown, word, type Hub, type Obj, type Result };

export function hazardPiece(l: Level): JsonObject {
  const lib = sideLib();
  const writes = hazardWrites(Object.keys(l.regions), l.movers.length, l.spare);
  const program = hazardProgram(writeOffsets(writes, [PAD]), moduleOf(lib), {
    rate: l.rate, form: FORM, start: l.start, half: HALF, regions: l.regions, movers: l.movers, pad: readOffset(writes, PAD),
  });
  const item = { program, writes: writes as never, stepRate: l.rate, assets: [bytesOf(l)], links: [lib] } as ItemSpec;
  const p = piece(SEED, { [HERO]: item }, [packOf(lib)]);
  p['controls'] = CONTROLS;
  p['class'] = 'figure';
  obj(obj(obj(p['items'], 'items')[HERO], HERO)['params'], 'params')['reads'] = [PAD];
  return p;
}

export interface Stage { pool: Pool; hub: Hub; what: string }
const stages = new Map<string, Promise<Stage>>();
async function opened(bin: () => string, n: number, what: string, plant?: string): Promise<Stage> {
  const path = bin();
  let pool: Pool;
  try {
    pool = await Pool.open(Array.from({ length: n }, () => ({ bin: path, ...(plant ? { plant } : {}) })));
  } catch (e) {
    const why = String((e as Error)?.message ?? e).slice(0, 600);
    if (plant) return expect.fail(`the replica takes the plant ${plant} (DEEP_DRIVE_PLANT, the env-plants build): ${why}`);
    throw Error(`BLOCKED: ${what} did not start: ${why}`);
  }
  const hub = await openHub({ hub: pool.hub } as unknown as Parameters<typeof openHub>[0]);
  return { pool, hub, what };
}
export function stage(plant?: string): Promise<Stage> {
  const key = plant ?? 'clean';
  if (!stages.has(key)) stages.set(key, opened(() => driveBin('debug'), plant ? 1 : 2, plant ? `deep-drive with ${plant}` : 'deep-drive', plant));
  return stages.get(key)!;
}
export function baseStage(): Promise<Stage> {
  if (!stages.has('base')) stages.set('base', opened(() => baseDrive().bin, 2, 'the merge base\'s deep-drive'));
  return stages.get('base')!;
}

const docs = Object.values(DOC);
const kept = new Map<string, string>();
export function keepPiece(key: string, make: () => JsonObject): string {
  const known = kept.get(key);
  if (known) return known;
  expect(kept.size, 'this suite keeps at most as many pieces as the hub\'s grant names documents').toBeLessThan(docs.length);
  const at = putPiece(docs[kept.size]!, make() as Obj);
  kept.set(key, at);
  return at;
}
export const keep = (l: Level): string => keepPiece(l.name, () => hazardPiece(l));

export interface RunPlay { i: number; seed: number; call: Obj; run: Obj; replay: Obj | undefined }
export function runsOf(s: Stage, at: string, from: number, runs: number, seed = SEED): RunPlay[] {
  const log = s.pool.log.slice(from);
  return Array.from({ length: runs }, (_, i) => runSeed(seed, i)).flatMap((sd, i) => {
    const run = log.find((p) => p.piece === at && p.call['seed'] === sd && p.call['bot'] && 'jumper' in p.call['bot'] && p.reply['ok'] === true && Number(p.reply['steps']) > 0);
    const replay = log.find((p) => p.piece === at && p.call['seed'] === sd && !p.call['bot'] && Array.isArray(p.call['track']) && p.reply['ok'] === true);
    return run ? [{ i, seed: sd, call: run.call, run: run.reply, replay: replay?.reply }] : [];
  });
}
export const stepped = (s: Stage, from: number): Obj[] => s.pool.log.slice(from).filter((p) => p.reply['ok'] === true && Number(p.reply['steps']) > 0);

export interface Played { r: Result; runs: RunPlay[]; at: string; level: Level }
const played = new WeakMap<Stage, Map<string, Promise<Played>>>();
export function playLevel(s: Stage, l: Level, o: { band?: boolean; runs?: number; hazards?: JsonObject | null } = {}): Promise<Played> {
  const mine = played.get(s) ?? new Map<string, Promise<Played>>();
  played.set(s, mine);
  const key = canon([l.name, o]);
  if (!mine.has(key)) {
    mine.set(key, (async () => {
      const at = keep(l);
      const play = await lockPlay(sideIface(l, o.hazards) as Obj);
      const from = s.pool.log.length;
      const r = await runCheck(s.hub, playtestSpec(hazardInput(at, l, play as JsonObject, o) as Obj));
      return { r, runs: runsOf(s, at, from, o.runs ?? RUNS), at, level: l };
    })());
  }
  return mine.get(key)!;
}

export async function ownPlay(s: Stage, at: string, run: Obj): Promise<Obj> {
  const reply = await s.pool.play({ ...run, piece: pieceOf(at) });
  expect(reply['ok'], `this suite's own play of ${at} answers ok: ${show(reply, 600)}`).toBe(true);
  return reply;
}

export const positions = (reply: Obj): number[][] => ((reply['values']?.[POS] as unknown[] | undefined) ?? []).map((v) => (Array.isArray(v) && Array.isArray(v[0]) ? (v[0] as number[]) : (v as number[])));
export const valuesAt = (reply: Obj, path: string): number[] => ((reply['values']?.[path] as unknown[] | undefined) ?? []).map((v) => Number(Array.isArray(v) ? v[0] : v));
export const overlaps = (p: readonly number[], b: Box): boolean => p[0]! - HALF < b.x1 && p[0]! + HALF > b.x0 && p[1]! - HALF < b.y1 && p[1]! + HALF > b.y0;
export const stepsIn = (xy: readonly (readonly number[])[], b: (k: number) => Box): number[] => xy.flatMap((p, k) => (overlaps(p, b(k)) ? [k] : []));

export interface Copy { from: number; to: number; step: number; copies: number }
export function copiesOf(reply: Obj): Copy[] | undefined {
  const list = reply['copies'];
  if (!Array.isArray(list)) return undefined;
  return list.map((c: Obj) => ({ from: Number(c?.['from']), to: Number(c?.['to']), step: Number(c?.['step']), copies: Number(c?.['copies']) }));
}

export function firstDiffering(run: Obj, replay: Obj): number | undefined {
  const map = (r: Obj): Map<number, string> => new Map(((r['checkpoints'] as Obj[] | undefined) ?? []).map((c) => [Number(c['step']), String(c['hash'])]));
  const [ours, theirs] = [map(run), map(replay)];
  const k = [...new Set([...ours.keys(), ...theirs.keys()])].sort((a, b) => a - b).find((x) => ours.get(x) !== theirs.get(x));
  if (k !== undefined) return k;
  return run['final'] !== replay['final'] ? Math.min(Number(run['steps']), Number(replay['steps'])) : undefined;
}

export function refusedBeforeAnyRun(r: Result, s: Stage, from: number, what: string): string {
  expect(r.outcome, `${what} doesn't pass: ${shown(r)}`).not.toBe('passed');
  expect(r.testsRun, `${what} counts no run: ${shown(r)}`).toBe(0);
  expect(stepped(s, from).map((p) => p.call['seed']), `${what}: no replica call played a step`).toEqual([]);
  expect(r.failures.length, `${what} says why: ${shown(r)}`).toBeGreaterThan(0);
  return r.failures.map((f) => f.message).join(' | ');
}

export const stuckRun = (xy: readonly (readonly number[])[], rate: number, within: number): { from: number; at: number } | undefined => stuckOf(xy, 1, within * rate);

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BINS = ['/opt/homebrew/opt/rustup/bin', join(process.env['HOME'] ?? '', '.cargo', 'bin')].filter((d) => existsSync(d));
let bins = '';
let base: { bin: string; rev: string; error: string } | undefined;
export function baseDrive(): { bin: string; rev: string } {
  if (!base) {
    const head = driveBin('debug');
    const mb = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
    const rev = (mb.stdout ?? '').trim();
    let error = mb.status === 0 && rev ? '' : `BLOCKED: git merge-base HEAD origin/main gave no merge base: ${mb.error?.message ?? mb.stderr}`;
    bins ||= mkdtempSync(join(tmpdir(), 'deep-6001-bins-'));
    const bin = join(bins, 'deep-drive-base');
    if (!error) {
      const src = mkdtempSync(join(tmpdir(), 'deep-6001-base-'));
      const tar = `${src}.tar`;
      try {
        const a = spawnSync('git', ['archive', '--format=tar', '-o', tar, rev], { cwd: REPO, encoding: 'utf8' });
        const x = a.status === 0 ? spawnSync('tar', ['-xf', tar, '-C', src], { encoding: 'utf8' }) : a;
        if (x.status !== 0) error = `BLOCKED: exporting the merge base ${rev} failed: ${x.error?.message ?? x.stderr}`;
        else {
          const args = ['build', '--locked', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants'];
          const run = spawnSync('cargo', args, {
            cwd: src, encoding: 'utf8', maxBuffer: 1 << 28,
            env: {
              ...process.env, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
              ...(RUSTUP_BINS.length ? { PATH: `${RUSTUP_BINS.join(':')}:${process.env['PATH'] ?? ''}` } : {}),
            },
          });
          if (run.error) error = `BLOCKED: cargo could not run: ${run.error.message}`;
          else if (run.status !== 0) error = `deep-drive does not build at the merge base ${rev}: ${(run.stderr ?? '').split('\n').filter((l) => /error/.test(l)).slice(0, 12).join('\n')}`;
          else {
            copyFileSync(join(TARGET, 'debug', 'deep-drive'), bin);
            copyFileSync(head, join(TARGET, 'debug', 'deep-drive'));
          }
        }
      } finally {
        rmSync(tar, { force: true });
        rmSync(src, { recursive: true, force: true });
      }
    }
    base = { bin, rev, error };
  }
  if (base.error.startsWith('BLOCKED')) throw Error(base.error);
  expect(base.error, `deep-drive builds at the merge base ${base.rev}`).toBe('');
  return { bin: base.bin, rev: base.rev };
}
afterAll(() => { if (bins) rmSync(bins, { recursive: true, force: true }); bins = ''; base = undefined; });

