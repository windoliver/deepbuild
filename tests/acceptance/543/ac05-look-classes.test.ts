import { describe, it } from 'vitest';
import {
  DOC, LOCK_SURFACE, Script, TIMEOUT, appendedOf, atStep, criterion, errorsOf, heldText, isObject, lockOf, lookFailures, looksOn, named, none, prebuild, presented, runShow,
  scenario, show, trackOf, transcriptText, useTemp, word, type JsonObject, type JsonValue, type Rect, type Shown,
} from './helpers.ts';
import { AIM_AT, EYE, lookDoc, type BudgetClass } from './fixtures.ts';

const CRITERION = "A document of class figure whose actions control has look is refused at check, naming the control; a piece with look shown inside another document, as on a return card, never locks on a press and writes no look entry, while the same piece opened on its own locks; and a point control's press while locked writes a ray along the camera's axis within 1e-9; and a planted check that allows look in every class passes the figure and fails, naming the control";
const AC = criterion(5, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const D = DOC(1);
const CENTRE: [number, number] = [240, 120];
const CORNER: [number, number] = [20, 20];
const REFUSED: BudgetClass[] = ['figure', 'data_view', 'core_view'];
const TOLERANCE = 1e-9;

function pressAndMove(evidence: string, shown: Shown): { held: string; transcript: string; locked: boolean; looks: ReturnType<typeof looksOn>; wrote: string[] } {
  const s = new Script();
  const at = s.present(D, lookDoc(evidence));
  const press = s.click(CENTRE, atStep(200));
  const after = s.lock();
  s.motion([0, 0], atStep(205));
  s.motion([1, 0], atStep(210.5));
  const track = s.track(D, atStep(220));
  const r = runShow(scenario(evidence, [shown], s.calls), `the look piece ${shown.inside ? 'shown inside another document, as on a return card' : 'opened on its own'}`, `${LOCK_SURFACE}${shown.inside ? ' and the scenario\'s docs.<doc>.inside' : ''}`);
  presented(r[at]!, 'the look piece');
  const state = lockOf(r[after]!, 'after the press');
  return {
    held: heldText(state), transcript: transcriptText(state), locked: state.held !== null || state.transcript.length > 0,
    looks: looksOn(trackOf(r[track]!, 'the track').entries, 'moves'), wrote: appendedOf(r[press]!, 'the press').map(named),
  };
}
const vec = (v: JsonValue | undefined): number[] | null => (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number') ? (v as number[]) : null);

describe(`${AC} where a look may lock`, () => {
  it(`${AC} a document of class figure whose actions control has look is refused at check, naming the control, and so is a data view and a core view, while the same document of class work_product is presented`, () => {
    const evidence = temp();
    const classes: BudgetClass[] = [...REFUSED, 'work_product'];
    const rects: Rect[] = [[0, 0, 480, 240], [480, 0, 480, 240], [0, 240, 480, 240], [480, 240, 480, 240]];
    const s = new Script();
    const shown = classes.map((c, i) => s.present(DOC(i + 1), lookDoc(evidence, { budgetClass: c })));
    const r = runShow(scenario(evidence, classes.map((_, i) => ({ doc: DOC(i + 1), panel: `p${i + 1}` })), s.calls, { panels: Object.fromEntries(rects.map((rect, i) => [`p${i + 1}`, rect])) }), 'the look piece in four budget classes');
    const failures: string[] = [];
    REFUSED.forEach((c, i) => {
      const reply = r[shown[i]!]!;
      const naming = errorsOf(reply).filter((x) => word('moves').test(JSON.stringify(x)) && word('look').test(JSON.stringify(x)));
      if (reply['outcome'] !== 'refused') failures.push(`the document of class ${c} whose actions control moves has look is ${String(reply['outcome'])}, want refused at check, naming the control moves`);
      else if (naming.length === 0) failures.push(`the document of class ${c} is refused, but no error names the control moves and its look: ${show(errorsOf(reply), 1200)}`);
    });
    const own = r[shown[3]!]!;
    if (own['outcome'] !== 'presented' || errorsOf(own).length) failures.push(`the same document of class work_product is ${String(own['outcome'])}, want presented with no error: ${show(errorsOf(own), 1200)}`);
    none(failures, 'a look by the document\'s class');
    const own_ = pressAndMove(temp(), { doc: D });
    none(/^locked to moves/.test(own_.held) ? [] : [`the document of class work_product, pressed in its view, leaves the pointer ${own_.held}, want locked to moves`], 'the look the check lets through');
  }, TIMEOUT);

  it(`${AC} a piece with look shown inside another document, as on a return card, never locks on a press and writes no look entry, while the same piece opened on its own locks`, () => {
    const inside = pressAndMove(temp(), { doc: D, inside: 'return_card' });
    const own = pressAndMove(temp(), { doc: D });
    const failures: string[] = [];
    if (inside.locked) failures.push(`shown inside another document, the piece's press leaves the pointer ${inside.held} (transcript: ${inside.transcript}); it never locks there`);
    for (const e of inside.looks) failures.push(`shown inside another document, the piece writes ${named(e)}; it writes no look entry there`);
    if (!/^locked to moves/.test(own.held)) failures.push(`opened on its own, the piece's press leaves the pointer ${own.held}, want locked to moves`);
    failures.push(...lookFailures(own.looks, [{ dx: 16, dy: 0, step: 210 }], 'opened on its own, the motion (1, 0) px on step 210'));
    none(failures, 'the piece shown inside another document and on its own');
  }, TIMEOUT);

  it(`${AC} a point control's press while locked writes a ray along the camera's axis within 1e-9`, () => {
    const length = Math.hypot(AIM_AT[0] - EYE[0], AIM_AT[1] - EYE[1], AIM_AT[2] - EYE[2]);
    const axis = [0, 1, 2].map((k) => (AIM_AT[k]! - EYE[k]!) / length);
    const evidence = temp();
    const s = new Script();
    const shown = s.present(D, lookDoc(evidence, { aim: true }));
    const lock = s.click(CENTRE, atStep(200));
    const locked = s.lock();
    const press = s.click(CORNER, atStep(220));
    const r = runShow(scenario(evidence, [{ doc: D }], s.calls), 'the look piece with a point control, pressed while locked', LOCK_SURFACE);
    presented(r[shown]!, 'the look piece with the point control aim');
    const failures: string[] = [];
    for (const e of appendedOf(r[lock]!, 'the press that locks')) failures.push(`the press that locks the pointer writes ${named(e)}; it reaches no other control`);
    const state = lockOf(r[locked]!, 'after the first press');
    if (state.held?.control !== 'moves') failures.push(`after the first press the pointer is ${heldText(state)}, want locked to moves`);
    const entries = appendedOf(r[press]!, 'the press while locked').filter((e) => e.control === 'aim');
    const value = entries[0]?.value;
    const ray = isObject(value) && isObject(value['ray']) ? (value['ray'] as JsonObject) : null;
    const [origin, dir] = [vec(ray?.['origin']), vec(ray?.['dir'])];
    if (entries.length !== 1 || !origin || !dir) failures.push(`the press while locked, sent at panel px (${CORNER.join(', ')}), writes ${entries.map(named).join('; ') || 'no entry of aim'}, want one press entry of aim with its ray`);
    else {
      const off = Math.max(...dir.map((x, k) => Math.abs(x - axis[k]!)));
      if (off > TOLERANCE) failures.push(`${named(entries[0]!)}: its ray's direction (${dir.join(', ')}) is ${off.toExponential(2)} off the camera's axis (${axis.join(', ')}), want within ${TOLERANCE}: while locked the pointer is at the view's centre, wherever the press says`);
      const along = [0, 1, 2].reduce((a, k) => a + (origin[k]! - EYE[k]!) * axis[k]!, 0);
      const away = Math.hypot(...[0, 1, 2].map((k) => origin[k]! - EYE[k]! - along * axis[k]!));
      if (away > TOLERANCE) failures.push(`${named(entries[0]!)}: its ray's origin (${origin.join(', ')}) is ${away.toExponential(2)} m off the camera's axis through the eye (${EYE.join(', ')})`);
    }
    none(failures, 'a point control\'s press while the pointer is locked');
  }, TIMEOUT);
});
