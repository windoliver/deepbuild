import type { CheckResult, Failure } from '@deepbuild/conformance';
import { lower, partyLegs } from './bots.ts';
import { partyOf } from './iface.ts';
import { ended, failure, runSeed, said, toldRefusal } from './run.ts';
import type { Play, PlayAnswer, PlaytestInput } from './types.ts';

export interface AccessSide { name: string; role: string }
export interface AccessClass { name: string; items: string; role: string; shape?: string; danger?: boolean }
export interface AccessInput extends PlaytestInput { meaningful?: string[]; hud?: string[]; sides?: AccessSide[]; classes?: AccessClass[]; tiers?: string[] }
export type View = 'seen' | 'deuteranopia' | 'protanopia' | 'tritanopia';
export const VIEWS: readonly View[] = ['seen', 'deuteranopia', 'protanopia', 'tritanopia'];

interface Control { bindings: string; toggle: string; actions: Record<string, { release: boolean }> }
interface Shown { kind: string; step: number; spawn: string; text: string | null; shown: number }
interface Fit { item: string; size: number | null; fits: boolean; width?: number; box_w?: number; height?: number; box_h?: number | null; lines?: number; why?: string }
interface Flash { items: string[]; step: number; flashes: number }
interface Shake { shot: string | null; step: number; by: number }
interface Report {
  controls: Record<string, Control>; settings: string[]; roles: Record<string, string>; data_distance: number;
  classes: { name: string; items: { id: string; px: number; distance: number | null }[] }[];
  captions: Shown[]; min_dur: number | null; fits: Fit[]; flashes: Flash[]; shakes: Shake[]; frames?: { what: string; sha256: string }[];
}

const CLASS_APART = 0.15;
const DANGER_LIGHTER = 0.12;
const MIN_PX = 12;

const MACHADO: Record<Exclude<View, 'seen'>, number[][]> = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
};
const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export function oklab(hex: string, view: View = 'seen'): [number, number, number] {
  const c = [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const [r, g, b] = view === 'seen' ? c : MACHADO[view].map((m) => Math.min(1, Math.max(0, m[0]! * c[0]! + m[1]! * c[1]! + m[2]! * c[2]!)));
  const l = Math.cbrt(0.4122214708 * r! + 0.5363325363 * g! + 0.0514459929 * b!);
  const m = Math.cbrt(0.2119034982 * r! + 0.6806995451 * g! + 0.1073969566 * b!);
  const s = Math.cbrt(0.0883024619 * r! + 0.2817188376 * g! + 0.6299787005 * b!);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
const apart = (a: string, b: string, view: View): number => { const p = oklab(a, view); const q = oklab(b, view); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
const chroma = (hex: string): number => { const o = oklab(hex); return Math.hypot(o[1], o[2]); };
const fixed = (n: number): string => n.toFixed(3);
const pairs = <T>(list: T[]): [T, T][] => list.flatMap((a, i) => list.slice(i + 1).map((b): [T, T] => [a, b]));

function access(input: AccessInput, frames: boolean): Record<string, unknown> {
  return { meaningful: input.meaningful ?? [], hud: input.hud ?? [], sides: input.sides ?? [], classes: input.classes ?? [], ...(frames ? { frames: true } : {}) };
}

function controlsOnce(r: Report, fail: (code: string, message: string) => void): void {
  for (const [id, c] of Object.entries(r.controls)) {
    for (const action of Object.keys(c.actions)) {
      if (c.bindings === 'none') fail('access.rebind', `control ${id}'s action ${action} can't be rebound: the control's bindings is none`);
      else if (!r.settings.includes(`bindings.${action}`)) fail('access.rebind', `control ${id}'s action ${action} can't be rebound: no settings row writes bindings.${action}`);
    }
    for (const [action, a] of Object.entries(c.actions)) {
      if (!a.release) continue;
      if (c.toggle === 'none') fail('access.hold', `control ${id}'s held action ${action} has no toggle: the control names no toggle slot`);
      else if (!r.settings.includes(`toggle.${action}`)) fail('access.hold', `control ${id}'s held action ${action} has no toggle: no settings row writes toggle.${action}`);
    }
  }
}

function lookOnce(r: Report, input: AccessInput, views: readonly View[], fail: (code: string, message: string) => void): void {
  const color = (role: string): string | undefined => r.roles[role];
  for (const [a, b] of pairs(input.sides ?? [])) {
    const [p, q] = [color(a.role), color(b.role)];
    if (!p || !q) { fail('access.color', `sides ${a.name} and ${b.name}: the look has no role ${p ? b.role : a.role}`); continue; }
    for (const v of views) {
      const d = apart(p, q, v);
      if (d < r.data_distance) fail('access.color', `sides ${a.name} (${p}) and ${b.name} (${q}) are ΔE ${fixed(d)} apart under ${v}, under the look's data distance ${r.data_distance}`);
    }
  }
  const classes = input.classes ?? [];
  for (const [a, b] of pairs(classes)) {
    const [p, q] = [color(a.role), color(b.role)];
    if (!p || !q) { fail('access.color', `classes ${a.name} and ${b.name}: the look has no role ${p ? b.role : a.role}`); continue; }
    const close = views.map((v): [View, number] => [v, apart(p, q, v)]).filter(([, d]) => d < CLASS_APART);
    if (close.length) fail('access.color', `classes ${a.name} (${p}) and ${b.name} (${q}) are ΔE ${close.map(([v, d]) => `${fixed(d)} under ${v}`).join(', ')}, under ${CLASS_APART}`);
    for (const [hot, other] of [[a, b], [b, a]] as const) {
      if (!hot.danger || (hot.shape && hot.shape !== 'none')) continue;
      const dl = Math.abs(oklab(color(hot.role)!)[0] - oklab(color(other.role)!)[0]);
      if (dl < DANGER_LIGHTER) fail('access.color', `danger class ${hot.name} is told from ${other.name} by hue alone: ΔL ${fixed(dl)}, under ${DANGER_LIGHTER}, and its shape is none`);
    }
  }
  for (const c of r.classes) {
    for (const item of c.items) {
      if (item.px >= MIN_PX) continue;
      const from = item.distance === null ? '' : ` seen from ${Number(item.distance.toFixed(2))} m`;
      fail('access.color', `class ${c.name}'s item ${item.id}${from} projects ${item.px.toFixed(2)} px at 1080p, under min_px ${MIN_PX}`);
    }
  }
  const tiers = input.tiers ?? [];
  tiers.slice(1).forEach((name, k) => {
    const lo = classes.find((c) => c.name === tiers[k]);
    const hi = classes.find((c) => c.name === name);
    const [p, q] = [lo && color(lo.role), hi && color(hi.role)];
    if (!p || !q) { fail('access.color', `tiers ${tiers[k]} and ${name}: no class or look role gives each its color`); return; }
    if (chroma(q) > chroma(p) || oklab(q)[0] > oklab(p)[0]) return;
    fail('access.color', `tier ${name} (${q}) doesn't rise over tier ${tiers[k]} (${p}): chroma ${fixed(chroma(q))} against ${fixed(chroma(p))}, lightness ${fixed(oklab(q)[0])} against ${fixed(oklab(p)[0])}`);
  });
  for (const f of r.fits) {
    if (f.fits) continue;
    const at = f.size === null ? '' : ` at ${f.size}% text size`;
    const why = f.why ?? `it needs ${f.lines ?? '?'} lines, ${Math.round(f.height ?? 0)} px tall, in a box ${f.box_w ?? '?'}×${f.box_h ?? '?'}`;
    fail('access.text', `HUD text ${f.item} doesn't fit its box${at}: ${why}`);
  }
}

function runOnce(r: Report, run: number, fail: (code: string, message: string) => void): void {
  const min = r.min_dur ?? 0;
  for (const c of r.captions) {
    const at = `${c.kind} at run ${run}, step ${c.step}`;
    if (c.text === null) fail('access.caption', `${at} plays ${c.spawn}'s sound with no caption`);
    else if (c.shown < min) fail('access.caption', `${at}: ${c.spawn}'s caption shows for ${c.shown} s, under the caption profile's ${min} s`);
  }
  for (const f of r.flashes) fail('access.motion', `with reduced motion on, ${f.items.join(', ') || 'the frame'} flashes ${f.flashes} times in a second at run ${run}, step ${f.step}`);
  for (const s of r.shakes) fail('access.motion', `with reduced motion on, shot ${s.shot ?? '(none)'}'s shake still moves the camera by ${s.by.toFixed(6)} at run ${run}, step ${s.step}`);
}

export async function runAccess(input: AccessInput, play: Play, views: readonly View[] = VIEWS): Promise<CheckResult> {
  const runs = input.runs ?? 5;
  const common = { span: input.span ?? { steps: 720 }, frames: [] as number[], ...(input.play ? { play: input.play } : {}), ...(input.clock ? { clock: input.clock } : {}) };
  let probe: PlayAnswer;
  try {
    probe = await play(input.piece, { ...common, seed: input.seed, span: { steps: 0 }, values: [], access: access(input, false) });
  } catch (e) {
    return ended([failure('play', toldRefusal(e, 'refused before any run'), false)]);
  }
  const values = [...new Set(Object.values((probe.access as Report | undefined)?.controls ?? {}).flatMap((c) => [c.bindings, c.toggle]).filter((p) => p !== 'none'))];
  const failures: Failure[] = [];
  const seen = new Set<string>();
  const fail = (code: string, message: string): void => { if (!seen.has(message)) { seen.add(message); failures.push(failure(code, `${code}: ${message}`)); } };
  const evidence: string[] = [];
  let testsRun = 0;
  for (const bot of input.bots) {
    for (let i = 0; i < runs; i++) {
      const pictures = i === 0 && input.frames !== undefined;
      let answer: PlayAnswer;
      try {
        answer = await play(input.piece, { ...common, seed: runSeed(input.seed, i), bot: lower(bot), ...partyLegs(lower(bot), input.goals, partyOf(input.play)), values, access: access(input, pictures) });
      } catch (e) {
        failures.push(failure(`run ${i}`, `run ${i} refused: ${said(e)}`, false));
        continue;
      }
      testsRun++;
      evidence.push(answer.track);
      const report = answer.access as Report | undefined;
      if (!report) { failures.push(failure(`run ${i}`, `run ${i}'s play answered no access report`, false)); continue; }
      if (testsRun === 1) { controlsOnce(report, fail); lookOnce(report, input, views, fail); }
      runOnce(report, i, fail);
      for (const f of report.frames ?? []) evidence.push(f.sha256);
    }
  }
  const outcome = failures.length ? (failures.every((f) => !f.assertion) ? 'ran_nothing' : 'failed') : 'passed';
  return { outcome, testsRun, failures, evidence, read: [], mask: null };
}
