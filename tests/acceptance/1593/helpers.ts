import { spawnSync } from 'node:child_process';
import { contrast, distance, oklab, over, parseColor, realGuard, surfaces } from '../1003/common.mjs';

export const AC = {
  shipped: 'AC1 #1593.f3dc4ec8',
  distance: 'AC2 #1593.ee1522ef',
  accent: 'AC3 #1593.02f512e3',
  ring: 'AC4 #1593.d57c49ff',
  more: 'AC5 #1593.0044f5a5',
  shown: 'AC6 #1593.f8c673ec',
} as const;

export const STATES = ['pass', 'fail', 'invalid', 'blocked', 'inconclusive', 'running', 'needs_you', 'stale', 'idle'] as const;
export const THEMES = ['light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
export const STATUS_FLOOR = 3;
export const ACCENT_FLOOR = 4.5;
export const MORE_CONTRAST_FLOOR = 7;
export const PLANTED_ACCENT = 4.4;
export const PLANTED_DISTANCE = 0.05;
export const IGNORES_MORE_CONTRAST = 'ignores_increase_contrast';

type Rgb = number[];
type Roles = Record<string, string>;
export type Answer = Record<string, any>;
export type Look = Record<string, any>;

function builtGuard(path: string, line: Record<string, unknown>): Answer {
  const run = spawnSync(path, ['look'], { input: `${JSON.stringify(line)}\n`, encoding: 'utf8', timeout: 300_000, maxBuffer: 64 * 1024 * 1024 });
  const first = `${run.stdout ?? ''}`.split('\n').find(Boolean);
  if (!first) throw Error(`${path} look answered nothing (exit ${run.status}): ${`${run.stderr}`.slice(0, 400)}`);
  return JSON.parse(first) as Answer;
}

export const ask = (line: Record<string, unknown>): Answer =>
  process.env.DA1593_GUARD ? builtGuard(process.env.DA1593_GUARD, line) : (realGuard([line])[0] as Answer);
export const shippedIds = (): string[] => {
  const listed = ask({ list: 'shipped' });
  if (!Array.isArray(listed.shipped) || listed.shipped.length === 0) throw Error(`deep-canvas-render look lists no shipped looks: ${JSON.stringify(listed)}`);
  return listed.shipped as string[];
};
export const shown = (answer: Answer): string =>
  JSON.stringify(answer?.ok === true ? { ok: true, roles: '(roles)' } : answer).slice(0, 500);
export const copy = <T>(value: T): T => structuredClone(value);
export const fixed = (n: number, digits = 2): string => n.toFixed(digits);
export const hexOf = (rgb: Rgb): string => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

export function statusIn(look: Look, theme: Theme): Record<string, string> {
  return { ...(look?.status ?? {}), ...(look?.themes?.[theme]?.status ?? {}) };
}

export function rolesIn(answer: Answer, theme: Theme): Roles {
  return (answer?.roles?.[theme] ?? {}) as Roles;
}

export function fills(roles: Roles): [string, Rgb][] {
  return surfaces(roles) as [string, Rgb][];
}

export function shownOn(color: string, surface: Rgb): Rgb {
  const c = parseColor(color)!;
  return c.a === 1 ? c.rgb : over(c, surface);
}

export function statusContrastFailures(id: string, answer: Answer): string[] {
  if (answer?.ok !== true) return [`${id}: #1003's guard refuses it: ${shown(answer)}`];
  const failures: string[] = [];
  if (answer.look?.status_treatment?.outline !== undefined) failures.push(`${id}: its status marks lean on the outline fallback, status_treatment.outline ${JSON.stringify(answer.look.status_treatment.outline)}`);
  for (const theme of THEMES) {
    const on = fills(rolesIn(answer, theme));
    if (on.length === 0) {
      failures.push(`${id} (${theme}): the guard's answer gives no ground to hold status on`);
      continue;
    }
    const status = statusIn(answer.look, theme);
    for (const state of STATES) {
      const color = parseColor(status[state]);
      if (!color || color.a !== 1) {
        failures.push(`${id} (${theme}) ${state}: no opaque status color, ${JSON.stringify(status[state])}`);
        continue;
      }
      const under = on.map(([fill, rgb]) => [fill, contrast(color.rgb, rgb)] as const).filter(([, r]) => r < STATUS_FLOOR);
      if (under.length) failures.push(`${id} (${theme}) ${state} ${status[state]}: ${under.map(([fill, r]) => `${fixed(r)}:1 on ${fill}`).join(', ')}, under ${STATUS_FLOOR}:1 by its own color`);
    }
  }
  return failures;
}

export function dataColors(roles: Roles): [string, Rgb][] {
  const on = fills(roles);
  const ground = on.find(([n]) => n === 'ground')?.[1];
  const raised = on.find(([n]) => n === 'raised')?.[1];
  const out: [string, Rgb][] = [];
  for (const [role, text] of Object.entries(roles)) {
    if (role === 'ground') continue;
    const c = parseColor(text);
    if (!c) continue;
    if (c.a === 1) out.push([role, c.rgb]);
    else for (const [base, rgb] of [['ground', ground], ['raised', raised]] as const) if (rgb) out.push([`${role} over ${base}`, over(c, rgb)]);
  }
  return out;
}

export function statusDistanceFailures(id: string, answer: Answer): string[] {
  if (answer?.ok !== true) return [`${id}: #1003's guard refuses it: ${shown(answer)}`];
  const min = typeof answer.look?.min_distance === 'number' ? answer.look.min_distance : 0.1;
  const failures: string[] = [];
  for (const theme of THEMES) {
    const status = statusIn(answer.look, theme);
    const colors = STATES.map((s) => [s, parseColor(status[s])?.rgb] as const);
    for (const [state, rgb] of colors) if (!rgb) failures.push(`${id} (${theme}) ${state}: no status color`);
    const known = colors.filter((c): c is readonly [(typeof STATES)[number], number[]] => !!c[1]);
    for (let i = 0; i < known.length; i++) {
      for (const [other, rgb] of known.slice(i + 1)) {
        const d = distance(known[i]![1], rgb);
        if (d < min) failures.push(`${id} (${theme}) ${known[i]![0]} and ${other} are ${fixed(d, 3)} apart in OKLab, under min_distance ${min}`);
      }
    }
    for (const [role, rgb] of dataColors(rolesIn(answer, theme))) {
      for (const [state, s] of known) {
        const d = distance(s, rgb);
        if (d < min) failures.push(`${id} (${theme}) ${state} is ${fixed(d, 3)} from the role ${role}, under min_distance ${min}`);
      }
    }
  }
  return failures;
}

function fromOklab([L, a, b]: number[]): Rgb | null {
  const l = (L! + 0.3963377774 * a! + 0.2158037573 * b!) ** 3;
  const m = (L! - 0.1055613458 * a! - 0.0638541728 * b!) ** 3;
  const s = (L! - 0.0894841775 * a! - 1.291485548 * b!) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  if (linear.some((v) => v < -1e-4 || v > 1 + 1e-4)) return null;
  return linear.map((v) => {
    const c = Math.min(1, Math.max(0, v));
    return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
  });
}

function labelHolds(rgb: Rgb, roles: Roles): boolean {
  const ink = parseColor(roles.ink)?.rgb;
  const ground = parseColor(roles.ground)?.rgb;
  return [ink, ground].some((x) => x && contrast(rgb, x) >= 4.6);
}

export interface PlantedPair { look: Look; themes: Theme[]; pair: [string, string]; color: string; apart: number }

function withStatus(look: Look, theme: Theme, state: string, color: string): Look {
  const planted = copy(look);
  if (planted.themes?.[theme]?.status?.[state] !== undefined) planted.themes[theme].status[state] = color;
  else planted.status = { ...(planted.status ?? {}), [state]: color };
  return planted;
}

function pairUnderIn(clean: Answer, planted: Look, moved: string, near: string, color: string, min: number): Theme[] | null {
  const under: Theme[] = [];
  const rgb = parseColor(color)!.rgb;
  for (const theme of THEMES) {
    const status = statusIn(planted, theme);
    if (status[moved] !== color) continue;
    const roles = rolesIn(clean, theme);
    if (fills(roles).some(([, s]) => contrast(rgb, s) < STATUS_FLOOR + 0.05) || !labelHolds(rgb, roles)) return null;
    for (const other of STATES.filter((s) => s !== moved)) {
      const c = parseColor(status[other])?.rgb;
      if (!c) return null;
      const d = distance(rgb, c);
      if (other === near && d < min - 0.02) under.push(theme);
      else if (d < min + 0.01) return null;
    }
    if (dataColors(roles).some(([, c]) => distance(rgb, c) < min + 0.01)) return null;
  }
  return under.length ? under : null;
}

export function plantPairUnderDistance(clean: Answer, theme: Theme = 'dark'): PlantedPair | string {
  const look = clean.look as Look;
  const min = typeof look?.min_distance === 'number' ? look.min_distance : 0.1;
  const status = statusIn(look, theme);
  const axes = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (const near of STATES) {
    const target = parseColor(status[near])?.rgb;
    if (!target) continue;
    for (const moved of STATES) {
      if (moved === near) continue;
      for (const axis of axes) {
        const rgb = fromOklab(oklab(target).map((v: number, i: number) => v + PLANTED_DISTANCE * axis[i]!));
        if (!rgb) continue;
        const apart = distance(rgb, target);
        if (apart < 0.02 || apart > min - 0.02) continue;
        const planted = withStatus(look, theme, moved, hexOf(rgb));
        const themes = pairUnderIn(clean, planted, moved, near, hexOf(rgb), min);
        if (themes?.includes(theme)) return { look: planted, themes, pair: [moved, near], color: hexOf(rgb), apart };
      }
    }
  }
  return `no state's ${theme} value could be moved to ${PLANTED_DISTANCE} from another's while keeping ${min} from every other state and role and ${STATUS_FLOOR}:1 on every fill it shows on`;
}

export interface PlantedAccent { look: Look; color: string; onRaised: number; onGround: number }

export function plantAccentOnRaised(clean: Answer): PlantedAccent | string {
  const look = clean.look as Look;
  const min = typeof look?.min_distance === 'number' ? look.min_distance : 0.1;
  const roles = rolesIn(clean, 'light');
  const ground = parseColor(roles.ground)?.rgb;
  const raised = parseColor(roles.raised)?.rgb;
  if (!ground || !raised) return 'the shipped clean look gives no light ground or raised ground';
  const status = statusIn(look, 'light');
  const states = STATES.map((s) => parseColor(status[s])?.rgb).filter((c): c is Rgb => !!c);
  for (let hue = 0; hue < 360; hue += 10) {
    for (const chroma of [0.12, 0.09, 0.15, 0.06]) {
      let [lo, hi] = [0, 1];
      let found: Rgb | null = null;
      for (let step = 0; step < 40; step++) {
        const L = (lo + hi) / 2;
        const rgb = fromOklab([L, chroma * Math.cos((hue * Math.PI) / 180), chroma * Math.sin((hue * Math.PI) / 180)]);
        if (!rgb) break;
        const r = contrast(rgb, raised);
        if (Math.abs(r - PLANTED_ACCENT) < 0.01) { found = rgb; break; }
        if (r > PLANTED_ACCENT) lo = L;
        else hi = L;
      }
      if (!found) continue;
      const onRaised = contrast(found, raised);
      const onGround = contrast(found, ground);
      if (Math.abs(onRaised - PLANTED_ACCENT) > 0.02 || onGround < ACCENT_FLOOR + 0.05) continue;
      if (states.some((c) => distance(found!, c) < min + 0.02)) continue;
      const planted = copy(look);
      planted.palette = { ...(planted.palette ?? {}), planted_accent_1593: hexOf(found) };
      planted.themes ??= {};
      planted.themes.light = { ...(planted.themes.light ?? {}), roles: { ...(planted.themes.light?.roles ?? {}), accent: 'planted_accent_1593' } };
      return { look: planted, color: hexOf(found), onRaised, onGround };
    }
  }
  return `no accent could be made at ${PLANTED_ACCENT}:1 on the light raised ground and ${ACCENT_FLOOR}:1 on the ground, ${min} from every status color: the raised ground may be too close to the ground`;
}

export function accentFailures(id: string, answer: Answer): string[] {
  if (answer?.ok !== true) return [`${id}: #1003's guard refuses it: ${shown(answer)}`];
  const failures: string[] = [];
  for (const theme of THEMES) {
    const roles = rolesIn(answer, theme);
    if (!parseColor(roles.accent)) {
      failures.push(`${id} (${theme}): no accent role`);
      continue;
    }
    for (const [fill, rgb] of fills(roles)) {
      const r = contrast(shownOn(roles.accent!, rgb), rgb);
      if (r < ACCENT_FLOOR) failures.push(`${id} (${theme}) accent ${roles.accent}: ${fixed(r)}:1 on ${fill}, under ${ACCENT_FLOOR}:1`);
    }
  }
  return failures;
}

export const textRoles = (roles: Roles): string[] =>
  Object.keys(roles).filter((r) => (r === 'ink' || r.startsWith('ink_')) && r !== 'ink_disabled').sort();

export function textUnderFloor(roles: Roles, floor = MORE_CONTRAST_FLOOR): { role: string; fill: string; ratio: number }[] {
  const out: { role: string; fill: string; ratio: number }[] = [];
  for (const role of textRoles(roles)) {
    for (const [fill, rgb] of fills(roles)) {
      const r = contrast(shownOn(roles[role]!, rgb), rgb);
      if (r < floor) out.push({ role, fill, ratio: r });
    }
  }
  return out;
}

export function moreContrastFailures(id: string, answer: Answer): string[] {
  if (answer?.ok !== true) return [`${id}: the guard refuses it with Increase Contrast on: ${shown(answer)}`];
  const failures: string[] = [];
  for (const theme of THEMES) {
    const roles = rolesIn(answer, theme);
    if (textRoles(roles).length === 0) failures.push(`${id} (${theme}): the answer gives no text role`);
    for (const { role, fill, ratio } of textUnderFloor(roles)) failures.push(`${id} (${theme}) ${role} on ${fill}: ${fixed(ratio)}:1 with Increase Contrast on, under ${MORE_CONTRAST_FLOOR}:1`);
  }
  return failures;
}

export interface WeakSecondary { look: Look; theme: Theme; alpha: string; under: { role: string; fill: string; ratio: number }[] }

export function lookWithWeakSecondary(clean: Answer): WeakSecondary | string {
  const look = clean.look as Look;
  const min = typeof look?.min_distance === 'number' ? look.min_distance : 0.1;
  for (const theme of THEMES) {
    const roles = rolesIn(clean, theme);
    const ink = parseColor(roles.ink);
    if (!ink || ink.a !== 1) continue;
    const status = statusIn(look, theme);
    const states = STATES.map((s) => parseColor(status[s])?.rgb).filter((c): c is Rgb => !!c);
    const on = fills(roles);
    const bases = on.filter(([n]) => n === 'ground' || n === 'raised').map(([, rgb]) => rgb);
    for (let a = 250; a >= 80; a -= 2) {
      const color = `${hexOf(ink.rgb)}${a.toString(16).padStart(2, '0')}`;
      const ratios = on.map(([, rgb]) => contrast(shownOn(color, rgb), rgb));
      if (Math.min(...ratios) < ACCENT_FLOOR + 0.1 || Math.min(...ratios) > MORE_CONTRAST_FLOOR - 0.5) continue;
      const parsed = parseColor(color)!;
      if (bases.some((b) => states.some((s) => distance(over(parsed, b), s) < min + 0.01))) continue;
      const planted = copy(look);
      planted.palette = { ...(planted.palette ?? {}), planted_secondary_1593: color };
      planted.themes ??= {};
      planted.themes[theme] = { ...(planted.themes[theme] ?? {}), roles: { ...(planted.themes[theme]?.roles ?? {}), ink_secondary: 'planted_secondary_1593' } };
      const under = textUnderFloor({ ...roles, ink_secondary: color }).filter((u) => u.role === 'ink_secondary');
      return { look: planted, theme, alpha: color, under };
    }
  }
  return `no secondary ink could be made from the shipped clean look's ink at an alpha between ${ACCENT_FLOOR}:1 and ${MORE_CONTRAST_FLOOR}:1 on every fill, ${min} from every status color`;
}
