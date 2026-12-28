import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { distance, hex, oklab, parseColor, repoRoot } from '../1003/common.mjs';
import { STATES, THEMES, statusIn, type Look, type Theme } from '../1593/helpers.ts';
import { VERDICT, film, look3, nearest8, writeJson } from '../382/helpers.ts';
import { scenario, show } from '../388/helpers.ts';

export const AC = {
  dark: 'AC1 #5294.9de9c04c',
  pairs: 'AC2 #5294.6bcaa7a9',
} as const;

export const PLANT = 'status_colors_in_dark';
export const CALLERS = ['the canvas', 'the 3D status layer', 'the show'] as const;
export type Caller = (typeof CALLERS)[number];
export const PLANTED_APART = 0.05;

type Answer = Record<string, any>;
export interface Swatch { state: string; color: unknown }
export interface Drawn { caller: Caller; error?: string; marks: Swatch[]; legend: Swatch[] }

const shown = (value: unknown): string => (JSON.stringify(value) ?? 'nothing').slice(0, 600);

const scratched: string[] = [];
process.on('exit', () => { for (const dir of scratched) rmSync(dir, { recursive: true, force: true }); });
const scratch = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'da5294-'));
  scratched.push(dir);
  return dir;
};

const built = new Map<string, string>();
export function binary(bin: string): string {
  if (!built.has(bin)) {
    const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    const run = spawnSync('cargo', ['build', '--locked', '--bin', bin], { cwd: repoRoot, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 3_600_000 });
    if (run.error || run.status !== 0) {
      const lines = `${run.stderr ?? ''}`.split('\n').filter((l) => /^error|^\s+-->/.test(l));
      throw Error(`cargo build --locked --bin ${bin} failed: ${run.error?.message ?? lines.slice(0, 12).join('\n')}`);
    }
    const path = join(scratch(), bin);
    copyFileSync(join(process.env.CARGO_TARGET_DIR ?? join(repoRoot, 'target'), 'debug', bin), path);
    built.set(bin, path);
  }
  return built.get(bin)!;
}

function linesOf(bin: string, args: string[], inputs: unknown[]): { lines: Answer[]; why: string } {
  const run = spawnSync(binary(bin), args, {
    cwd: repoRoot, input: `${inputs.map((i) => JSON.stringify(i)).join('\n')}\n`, encoding: 'utf8',
    maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL',
  });
  const lines = `${run.stdout ?? ''}`.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l) as Answer; } catch { return { unparsed: l }; } });
  return { lines, why: `${bin} ${args.join(' ')} exited ${run.status ?? run.signal}${run.error ? ` (${run.error.message})` : ''}: ${`${run.stderr ?? ''}`.slice(-600)}` };
}

export const ask = (line: Record<string, unknown>): Answer => linesOf('deep-canvas-render', ['look'], [line]).lines[0] ?? {};

export function cleanLook(): Look {
  const answer = ask({ look: 'clean' });
  if (answer.ok !== true) throw Error(`the guard refuses the shipped clean look: ${shown(answer)}`);
  return answer.look as Look;
}

const ASK_LINE = JSON.parse(readFileSync(join(repoRoot, 'tests/acceptance/392/fixtures/ask-line.json'), 'utf8')) as Answer;
const STATE_OF: Record<string, string> = Object.fromEntries(
  Object.entries(ASK_LINE.status_bindings as Record<string, { source: string }>).map(([id, b]) => [b.source, id.slice(2)]),
);

const swatches = (list: unknown): Swatch[] =>
  (Array.isArray(list) ? list : []).map((m: Answer) => ({ state: String(m?.state), color: m?.color }));

export function canvasInDark(planted?: string): Drawn {
  const caller = 'the canvas';
  const line = { out: join(scratch(), 'dark.png'), doc: ASK_LINE, look: 'clean', view: { zoom: 1, theme: 'dark' }, states: STATE_OF, ...(planted ? { planted } : {}) };
  const run = linesOf('deep-canvas-render', ['render'], [line]);
  const answer = run.lines[0];
  if (answer?.ok !== true) return { caller, error: `deep-canvas-render render drew nothing: ${answer ? shown(answer) : run.why}`, marks: [], legend: [] };
  return { caller, marks: swatches(answer.marks), legend: swatches(answer.legend) };
}

const ROLES_3D: Record<string, [number, number, number]> = { lamp: [240, 220, 120], block: [32, 192, 176], crate: [64, 128, 255], floor: [172, 172, 172] };

export function lookWithThemedStatus(clean: Look): Look {
  const look = look3('dark-5294', ROLES_3D) as Look;
  look.status = statusIn(clean, 'light');
  look.themes = { light: { status: statusIn(clean, 'light') }, dark: { status: statusIn(clean, 'dark') } };
  return look;
}

export function layerInDark(clean: Look, planted?: string): Drawn {
  const caller = 'the 3D status layer';
  const out = scratch();
  const doc = writeJson(out, 'film.json', film('dark-5294', { binding: true }));
  const look = lookWithThemedStatus(clean);
  const calls = STATES.map((state) => ({ call: 'view3d', doc, look, size: [480, 360], theme: 'dark', states: { [VERDICT]: state } }));
  const run = linesOf('deep-gpu', ['run', ...(planted ? ['--planted', planted] : [])], [{ out, calls }]);
  const answer = run.lines[0];
  if (answer?.ok !== true || !Array.isArray(answer.replies)) return { caller, error: `deep-gpu run drew nothing: ${answer ? shown(answer) : run.why}`, marks: [], legend: [] };
  const drawn: Drawn = { caller, marks: [], legend: [] };
  const refused: string[] = [];
  answer.replies.forEach((reply: Answer, i: number) => {
    if (reply?.code !== undefined || typeof reply?.status !== 'object') refused.push(`view3d in ${STATES[i]} answered ${shown(reply)}`);
    else {
      drawn.marks.push(...swatches(reply.status.marks));
      drawn.legend.push(...swatches(reply.status.legend));
    }
  });
  return refused.length ? { ...drawn, error: refused.join('; ') } : drawn;
}

export function showInDark(planted?: string): Drawn {
  const caller = 'the show';
  const { layers: _layers, budget: _budget, ...envelope } = ASK_LINE;
  const items = Object.fromEntries(Object.entries(ASK_LINE.items as Record<string, Answer>).map(([id, { layer: _layer, ...item }]) => [id, item]));
  const document = { ...envelope, items, look: { theme: 'dark' } };
  const record = Object.fromEntries(Object.entries(STATE_OF).map(([source, state]) => [source, { session: null, state }]));
  const sc = scenario(scratch(), [show(document as never, true)], { record: record as never }) as Answer;
  if (planted) sc.planted = planted;
  const run = linesOf('deep-show', ['run'], [sc]);
  const reply = run.lines[0]?.replies?.[0];
  const snapshot = Array.isArray(reply?.snapshots) && reply.snapshots.length === 1 ? reply.snapshots[0] : null;
  if (reply?.outcome !== 'presented' || !snapshot) return { caller, error: `deep-show's deep_show call drew no snapshot: ${shown(run.lines[0] ?? run.why)}`, marks: [], legend: [] };
  return { caller, marks: swatches(snapshot.marks), legend: swatches(snapshot.legend) };
}

const hexOf = (color: unknown): string =>
  Array.isArray(color) && color.length === 3 && color.every((c) => Number.isInteger(c)) ? hex(color) : JSON.stringify(color);

export function darkFailures(drawn: Drawn, clean: Look): string[] {
  const named = (what: string) => `${drawn.caller}: ${what}`;
  if (drawn.error !== undefined) return [named(drawn.error)];
  const dark = statusIn(clean, 'dark');
  const light = statusIn(clean, 'light');
  const failures: string[] = [];
  for (const state of STATES) if (!drawn.marks.some((m) => m.state === state)) failures.push(named(`draws no ${state} mark`));
  for (const [kind, list] of [['mark', drawn.marks], ['legend entry', drawn.legend]] as const) {
    for (const m of list) {
      const want = `${dark[m.state] ?? ''}`.toLowerCase();
      const got = hexOf(m.color);
      if (got === want) continue;
      const lightToo = got === `${light[m.state] ?? ''}`.toLowerCase() ? `, ${m.state}'s light value, which Status::colors holds` : '';
      failures.push(named(`the ${m.state} ${kind} draws ${got}${lightToo}, not ${m.state}'s dark value ${want || '(none in the clean look)'}`));
    }
  }
  return failures;
}

export interface Placed { where: string; look: Look }

export function everyLook(): Placed[] {
  const listed = ask({ list: 'shipped' });
  if (!Array.isArray(listed.shipped)) throw Error(`deep-canvas-render look lists no shipped looks: ${shown(listed)}`);
  const out: Placed[] = (listed.shipped as string[]).map((id) => {
    const answer = ask({ look: id });
    return { where: `the shipped look ${id}`, look: (answer.ok === true ? answer.look : { refused: answer }) as Look };
  });
  const packs = join(repoRoot, 'packs');
  for (const dir of readdirSync(packs).sort()) {
    const manifest = join(packs, dir, 'pack.json');
    if (existsSync(manifest)) {
      const looks = (JSON.parse(readFileSync(manifest, 'utf8')) as Answer).looks ?? {};
      for (const [id, look] of Object.entries(looks)) out.push({ where: `packs/${dir}/pack.json looks.${id}`, look: look as Look });
    }
    const folder = join(packs, dir, 'looks');
    if (existsSync(folder)) {
      for (const file of readdirSync(folder).filter((f) => f.endsWith('.json')).sort()) {
        out.push({ where: `packs/${dir}/looks/${file}`, look: JSON.parse(readFileSync(join(folder, file), 'utf8')) as Look });
      }
    }
  }
  return out;
}

const minOf = (look: Look): number => (typeof look?.min_distance === 'number' ? look.min_distance : 0.1);

export function pairFailures({ where, look }: Placed): string[] {
  if (look?.refused) return [`${where}: the guard refuses it: ${shown(look.refused)}`];
  const min = minOf(look);
  const failures: string[] = [];
  for (const theme of THEMES) {
    const status = statusIn(look, theme);
    const colors = STATES.map((s) => [s, parseColor(status[s])] as const);
    for (const [state, c] of colors) if (!c || c.a !== 1) failures.push(`${where} (${theme}): ${state} has no opaque status color, ${JSON.stringify(status[state])}`);
    for (let i = 0; i < colors.length; i++) {
      for (let j = i + 1; j < colors.length; j++) {
        const [a, ca] = colors[i]!;
        const [b, cb] = colors[j]!;
        if (!ca || !cb) continue;
        const d = distance(ca.rgb, cb.rgb);
        if (d < min) failures.push(`${where} (${theme}): ${a} ${status[a]} and ${b} ${status[b]} are ${d.toFixed(3)} apart in OKLab, under min_distance ${min}`);
      }
    }
  }
  return failures;
}

export interface PlantedPack { dir: string; id: string; look: string; theme: Theme; pair: [string, string]; color: string; apart: number }

const AXES = [[0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]];

export function plantPackPair(pack = 'math-1.0.0', theme: Theme = 'dark'): PlantedPack | string {
  const source = join(repoRoot, 'packs', pack);
  const manifest = JSON.parse(readFileSync(join(source, 'pack.json'), 'utf8')) as Answer;
  const [lookId, shipped] = Object.entries((manifest.looks ?? {}) as Record<string, Look>)[0] ?? [];
  if (!lookId || !shipped) return `packs/${pack}/pack.json has no look`;
  const min = minOf(shipped);
  const status = statusIn(shipped, theme);
  for (const near of STATES) {
    const target = parseColor(status[near])?.rgb;
    if (!target) continue;
    for (const moved of STATES.filter((s) => s !== near)) {
      for (const axis of AXES) {
        const rgb = nearest8(oklab(target).map((v: number, i: number) => v + PLANTED_APART * axis[i]!) as [number, number, number]);
        const apart = distance(rgb, target);
        if (apart < 0.03 || apart > min - 0.03) continue;
        const clear = STATES.filter((s) => s !== near && s !== moved).every((s) => {
          const c = parseColor(status[s])?.rgb;
          return c && distance(rgb, c) >= min + 0.01;
        });
        if (!clear) continue;
        const look = structuredClone(shipped);
        look.themes ??= {};
        look.themes[theme] ??= {};
        look.themes[theme].status = { ...(look.themes[theme].status ?? {}), [moved]: hex(rgb) };
        const dir = join(scratch(), pack);
        cpSync(source, dir, { recursive: true });
        writeFileSync(join(dir, 'pack.json'), JSON.stringify({ ...manifest, looks: { ...manifest.looks, [lookId]: look } }, null, 2));
        return { dir, id: `deepbuild/${manifest.name}`, look: lookId, theme, pair: [moved, near], color: hex(rgb), apart };
      }
    }
  }
  return `no state's ${theme} value in packs/${pack}'s look could be moved to ${PLANTED_APART} from another's while keeping ${min} from the rest`;
}

export function installPack(plant: PlantedPack): Answer {
  const run = linesOf('deep-show', ['run'], [scenario(scratch(), [{ call: 'install_pack', id: plant.id, dir: plant.dir }])]);
  return run.lines[0]?.replies?.[0] ?? { unanswered: run.why };
}

export function statesNamedIn(text: unknown): string[] {
  return typeof text === 'string' ? STATES.filter((s) => new RegExp(`(^|[^a-z_])${s}([^a-z_]|$)`).test(text)) : [];
}

export function pairRefusals(reply: Answer, plant: PlantedPack): Answer[] {
  const at = `looks/${plant.look}`;
  const issues = Array.isArray(reply?.issues) ? (reply.issues as Answer[]) : [];
  const pair = [...plant.pair].sort().join(',');
  return issues.filter((i) => (i.path === at || `${i.path}`.startsWith(`${at}/`)) && statesNamedIn(i.what).sort().join(',') === pair);
}
