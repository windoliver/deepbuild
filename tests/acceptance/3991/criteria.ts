import {
  DOC, PHONE, REFERENCE, answerOf, checkFailures, journeysInput, nameOf, playsOf, putShell, runJourneys, same, screenOrder, show, startsWithCode, word,
  type Answer, type CheckResult, type Device, type Hub, type Journey, type Move, type Played, type Row,
} from './helpers.ts';
import { LABELLED, MODALS, ROW_IDS, deepShell, stackShell, trappedShell } from './shell.ts';

export const MOVES: Move[] = [
  { activate: 'play_button' }, { activate: 'bag_button' }, { activate: 'slot_37' }, { activate: 'drop_button' },
  { activate: 'drop_toggle' }, { back: true }, { back: true }, { back: true },
];
const OPEN_LAYERS = ['hud', 'inventory', 'item_inspect', 'confirm_drop'];
const OPEN_STACK = [{ screen: 'hud', control: 'bag_button' }, { screen: 'inventory', control: 'slot_37' }, { screen: 'item_inspect', control: 'drop_button' }];
export const LAYOUT_SIZES: [number, number][] = [REFERENCE, PHONE];
export const MIN_CONTRAST = 4.5;

export interface StackRun { result: CheckResult; plays: Played[]; order: string[] }

export async function playStack(hub: Hub, journey: Journey, devices: readonly Device[], sizes: [number, number][] = [REFERENCE]): Promise<StackRun> {
  const document = stackShell();
  const piece = putShell(DOC.shell, document);
  const result = await runJourneys(hub, journeysInput(piece, { journeys: [journey], ...(journey === 'moves' ? { moves: MOVES } : {}), devices, sizes }));
  return { result, plays: playsOf(hub.pool, piece, journey), order: screenOrder(document) };
}

function answerFor(run: StackRun, device: Device, size: [number, number] = REFERENCE): Answer | null {
  const play = run.plays.filter((p) => p.call['shell']?.['device'] === device && same(p.call['shell']?.['size'], size)).at(-1);
  return play ? answerOf(play.reply, run.order, `${String(play.call['shell']?.['journey'])} with ${device} at ${size.join(' × ')}`) : null;
}
const top = (r: Row | undefined): string | undefined => r?.layers.at(-1);
const closedAt = (rows: Row[], from: string, to: string): Row | undefined =>
  rows.find((r, i) => i > 0 && top(rows[i - 1]) === from && top(r) === to && r.layers.length === rows[i - 1]!.layers.length - 1);

export function openActBackFailures(run: StackRun, devices: readonly Device[]): string[] {
  const failures = checkFailures(run.result);
  if (run.result.outcome !== 'passed') failures.push(`the shell.journeys check's moves journey is ${run.result.outcome}, not passed`);
  const ends = new Map<Device, string>();
  for (const d of devices) {
    const a = answerFor(run, d);
    if (!a) { failures.push(`with ${d} the moves journey was never played in a replica`); continue; }
    if (a.refused) { failures.push(`with ${d} the shell was refused: ${a.refused.code}: ${a.refused.message}`); continue; }
    const rows = a.rows;
    if (!rows.length) { failures.push(`with ${d} the moves journey gave no rows`); continue; }
    const deepest = rows.find((r) => same(r.layers, OPEN_LAYERS));
    if (!deepest) failures.push(`with ${d} no row shows the layers ${show(OPEN_LAYERS)}`);
    else if (!same(deepest.stack, OPEN_STACK)) failures.push(`with ${d} at step ${deepest.step}, with Confirm Drop open, focus_stack is ${show(deepest.stack)}, not ${show(OPEN_STACK)}`);
    const last = rows.at(-1)!;
    if (!same(last.layers, ['hud']) || last.screen !== 'hud') failures.push(`with ${d} the journey ends on screen ${show(last.screen)} with layers ${show(last.layers)}, not the HUD alone`);
    if (last.stack.length) failures.push(`with ${d} the journey ends with focus_stack ${show(last.stack)}, not empty`);
    const hud = rows.find((r) => same(r.layers, ['hud']));
    if (hud && hud.hash === last.hash) failures.push(`with ${d} the full-state hash on the HUD before any layer opened equals the end's, ${last.hash}: the act on Confirm Drop changed nothing`);
    ends.set(d, last.hash);
  }
  if (ends.size === devices.length && new Set(ends.values()).size !== 1) failures.push(`the moves journey's runs end on different full-state hashes: ${[...ends].map(([d, h]) => `${d} ${h}`).join(', ')}`);
  return failures;
}

export function restoreFailures(run: StackRun, devices: readonly Device[]): string[] {
  const failures = checkFailures(run.result).filter((m) => startsWithCode(m, 'shell.focus'));
  for (const d of devices) {
    const a = answerFor(run, d);
    if (!a || a.refused || !a.rows.length) { failures.push(`with ${d} the moves journey gave no rows to judge: ${show(a?.refused ?? null)}`); continue; }
    for (const [layer, under, opener] of [['confirm_drop', 'item_inspect', 'drop_button'], ['item_inspect', 'inventory', 'slot_37']] as const) {
      const r = closedAt(a.rows, layer, under);
      if (!r) failures.push(`with ${d} no row closes ${layer} back to ${under}`);
      else if (r.focus !== opener || r.focusScreen !== under) failures.push(`with ${d} at step ${r.step}, where ${layer} closed, focus is on ${show(r.focus)} of ${show(r.focusScreen)}, not ${opener} of ${under}, the control that opened it`);
    }
  }
  return failures;
}

export async function layoutFailuresOf(hub: Hub, sizes: [number, number][]): Promise<string[]> {
  return modalLayoutFailures(await playStack(hub, 'layout', ['keys'], sizes), 'keys', sizes);
}

type Shown = { modal?: unknown; controls?: Record<string, { box?: unknown; contrast?: unknown }> };
function modalLayoutFailures(run: StackRun, device: Device, sizes: [number, number][]): string[] {
  const failures = checkFailures(run.result);
  if (run.result.outcome !== 'passed') failures.push(`the shell.journeys check's layout journey is ${run.result.outcome}, not passed`);
  for (const size of sizes) {
    const at = `at ${size.join(' × ')}`;
    const a = answerFor(run, device, size);
    if (!a) { failures.push(`${at} the layout journey was never played with ${device}`); continue; }
    if (a.refused) { failures.push(`${at} the shell was refused: ${a.refused.code}: ${a.refused.message}`); continue; }
    for (const modal of MODALS) {
      const s = a.screens[modal] as Shown | undefined;
      if (!s) { failures.push(`${at} the answer holds no ${modal} screen`); continue; }
      if (s.modal !== true) failures.push(`${at} the ${modal} screen isn't marked modal: true, but ${show(s.modal)}`);
      const controls = s.controls ?? {};
      if (modal === 'inventory') {
        const listed = ROW_IDS.filter((id) => id in controls).length;
        if (listed !== ROW_IDS.length) failures.push(`${at} the inventory lists ${listed} of its ${ROW_IDS.length} row controls`);
      }
      for (const id of LABELLED[modal]) {
        const c = controls[id];
        if (!c) { failures.push(`${at} the ${modal} screen lists no control ${id}`); continue; }
        if (typeof c.contrast !== 'number' || c.contrast < MIN_CONTRAST) failures.push(`${at} on the ${modal} screen ${id}'s contrast is ${show(c.contrast)}, not at least ${MIN_CONTRAST}:1`);
        if (!Array.isArray(c.box)) failures.push(`${at} on the ${modal} screen ${id} has no box`);
      }
      const boxed = Object.entries(controls).flatMap(([id, c]) => (Array.isArray(c.box) ? [[id, c.box.map(Number)] as const] : []));
      for (const [i, [id, [x, y, w, h]]] of boxed.entries()) {
        if (w! < 24 || h! < 24) failures.push(`${at} on the ${modal} screen ${id} is ${w} × ${h} px, under 24 × 24`);
        if (x! < -0.5 || y! < -0.5 || x! + w! > size[0] + 0.5 || y! + h! > size[1] + 0.5) failures.push(`${at} on the ${modal} screen ${id} at ${show([x, y, w, h])} lies outside the frame`);
        for (const [jd, [ex, ey, ew, eh]] of boxed.slice(i + 1)) {
          const ow = Math.min(x! + w!, ex! + ew!) - Math.max(x!, ex!);
          const oh = Math.min(y! + h!, ey! + eh!) - Math.max(y!, ey!);
          if (ow > 1 && oh > 1) failures.push(`${at} on the ${modal} screen ${id} and ${jd} overlap by ${ow.toFixed(1)} × ${oh.toFixed(1)} px`);
        }
      }
    }
  }
  return failures;
}

export const DEEP_MOVES: Move[] = [{ activate: 'deep_button' }, ...Array.from({ length: 8 }, (): Move => ({ activate: 'deeper' }))];

export async function ninthLayerFailures(hub: Hub): Promise<string[]> {
  const document = deepShell();
  const piece = putShell(DOC.deep, document);
  const result = await runJourneys(hub, journeysInput(piece, { journeys: ['moves'], moves: DEEP_MOVES, devices: ['keys'] }));
  const failures: string[] = [];
  const refused = checkFailures(result).filter((m) => startsWithCode(m, 'ui.modal_depth'));
  if (!refused.some((m) => word('deep').test(m) && word('deeper').test(m))) failures.push(`no ui.modal_depth failure of the check names the deep screen and its deeper control: ${show(checkFailures(result))}`);
  const play = playsOf(hub.pool, piece, 'moves', 'keys').at(-1);
  if (!play) return [...failures, 'the moves journey was never played in a replica'];
  const a = answerOf(play.reply, screenOrder(document), 'nine deep with keys');
  if (a.refused) return [...failures, `the shell was refused at check: ${a.refused.code}: ${a.refused.message}`];
  const depth = a.refusals.filter((r) => r['code'] === 'ui.modal_depth');
  if (depth.length !== 1 || nameOf(screenOrder(document), depth[0]!['screen']) !== 'deep' || depth[0]!['control'] !== 'deeper') failures.push(`the run's refusals are ${show(a.refusals)}, not one ui.modal_depth naming the deep screen and deeper`);
  const last = a.rows.at(-1);
  const eight = ['title', ...Array.from({ length: 8 }, () => 'deep')];
  if (!last || !same(last.layers, eight)) failures.push(`the run ends with layers ${show(last?.layers ?? null)}, not the title under 8 deep layers`);
  if (!last || last.stack.length !== 8) failures.push(`the run ends with focus_stack ${show(last?.stack ?? null)}, not 8 entries`);
  return failures;
}

export async function focusTrapFailures(hub: Hub): Promise<string[]> {
  const document = trappedShell();
  const piece = putShell(DOC.trapped, document);
  const result = await runJourneys(hub, journeysInput(piece, { journeys: ['moves'], moves: [{ activate: 'play_button' }], devices: ['keys'] }));
  const failures: string[] = [];
  if (!checkFailures(result).some((m) => startsWithCode(m, 'ui.focus_trap') && word('stuck').test(m))) failures.push(`no ui.focus_trap failure of the check names the stuck screen: ${show(checkFailures(result))}`);
  const play = playsOf(hub.pool, piece, 'moves', 'keys').at(-1);
  if (!play) return [...failures, 'the moves journey was never played in a replica'];
  const a = answerOf(play.reply, screenOrder(document), 'trapped with keys');
  if (a.refused?.code !== 'ui.focus_trap' || !word('stuck').test(a.refused.message)) failures.push(`the replica's refusal is ${show(a.refused)}, not ui.focus_trap naming the stuck screen`);
  if (a.rows.length) failures.push(`the refused shell played ${a.rows.length} steps, not none`);
  return failures;
}
