import { describe, expect, it } from 'vitest';
import { Script, TIMEOUT, VIEW, arr, at, atSeconds, cameraOf, criterion, none, presented, project, runShow, scenario, show, stateOf, str, useShow, useTemp, type V2 } from './helpers.ts';
import { CUBES, FOV, centreOf, cubes, type Cube } from './fixtures.ts';

const CRITERION = "A marquee over a fixture of 200 cubes selects exactly the cubes whose evaluated bounds' centres project inside it and that draw, matching the analytic list; hidden or zero-opacity cubes are never selected; a point and ask then sends one handle per selected cube with precision `id`";
const AC = criterion(8, CRITERION);

const bin = useShow();
const temp = useTemp();
const FROM: V2 = [64, 20];
const TO: V2 = [306, 150];
const EDGE = 1.5;

const inside = (p: V2 | null): boolean => p !== null && p[0] > FROM[0] && p[0] < TO[0] && p[1] > FROM[1] && p[1] < TO[1];
const edgeOf = (p: V2): number => Math.min(Math.abs(p[0] - FROM[0]), Math.abs(p[0] - TO[0]), Math.abs(p[1] - FROM[1]), Math.abs(p[1] - TO[1]));
const why = (c: Cube | undefined): string => (!c ? 'not a cube' : c.hidden ? 'hidden' : c.clear ? 'zero opacity' : 'its evaluated centre projects outside the marquee');

describe(`${AC} a marquee over 200 cubes`, () => {
  it(`${AC} a shift-drag marquee selects exactly the drawn cubes whose evaluated centres project inside it, never a hidden or zero-opacity one, and a point and ask sends one handle per selected cube with precision id`, () => {
    const f = cubes(1);
    const s = new Script();
    const shown = s.present(f.id, f.document);
    const before = s.scope(atSeconds(0.5));
    s.drag(FROM, [TO[0] - FROM[0], TO[1] - FROM[1]], atSeconds(1), { mods: ['shift'] });
    const after = s.scope(atSeconds(1.5));
    const asked = s.ask(atSeconds(2));
    const r = runShow(bin(), scenario(temp(), f.id, s.calls), 'AC8 the marquee');
    presented(r[shown], 'the 200 cubes, some driven, hidden or clear');
    const pose = cameraOf(r[before], 'AC8 the camera before the marquee');
    const projected = CUBES.map((c) => ({ c, at: project(pose, FOV, VIEW, centreOf(c.evaluated)), authored: project(pose, FOV, VIEW, centreOf(c.authored)) }));
    expect(Math.min(...projected.flatMap((p) => [p.at, p.authored].filter((q): q is V2 => q !== null).map(edgeOf))), `AC8 the fixture keeps every centre at least ${EDGE} px from the marquee's edges`).toBeGreaterThan(EDGE);
    expect(projected.filter((p) => inside(p.at) !== inside(p.authored)).length, 'AC8 the fixture drives a cube across the marquee edge, so authored and evaluated centres give different lists').toBeGreaterThan(0);
    const want = projected.filter((p) => inside(p.at) && !p.c.hidden && !p.c.clear).map((p) => p.c.id).sort();
    const got = arr(stateOf(r[after], 'AC8 after the marquee')['selection'], 'AC8 state.selection').map(String).sort();
    const byId = new Map(CUBES.map((c) => [c.id, c]));
    const failures: string[] = [];
    for (const id of got) if (!want.includes(id)) failures.push(`${id} is selected, but it is ${why(byId.get(id))}`);
    for (const id of want) if (!got.includes(id)) failures.push(`${id} is not selected, though it draws and its evaluated centre projects inside the marquee`);
    none(failures, `AC8 the selection against the analytic list of ${want.length} cubes`);
    const message = at(r[asked], 'message', 'attachment');
    const handles = arr(at(message, 'handles'), `AC8 the ask's attachment handles (${show(r[asked], 600)})`).map(String).sort();
    expect(handles, 'AC8 the ask sends one handle per selected cube').toEqual(want.map((id) => `doc:${f.id}#${id}`).sort());
    expect(str(at(message, 'precision'), 'AC8 the attachment precision'), 'AC8 the attachment is precise to the id').toBe('id');
  }, TIMEOUT);
});
