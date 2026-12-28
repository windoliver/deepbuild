import { describe, expect, it } from 'vitest';
import {
  ARM, ARM_CAM, ARM_FRAMES, CALLOUT, DRAW_LIMIT, LEADER_END_PX, LEADER_REFUSALS, LEADER_STILL, MASK_EDGE_PX, STAGE, armDoc, at, blank, calloutParams, cropped,
  elbowFailures, fmt, frameAt, framesOf, insideFrame, labelArea, marksIn, none, paintLine, picture, rectFailures, refusedNaming, requireGpu, roleRgb, rowOf, runGpu,
  stageDoc, stageFrom, stageRect, startOf, straightFailures, strokePixels, takenFailures, textOverlay, useBins, useDir, view3d, viewOverlay, writeJson,
  type ArmFrame, type JsonObject, type Pixels, type V2,
} from './helpers.ts';

const bin = useBins();
const dir = useDir();
const LINE = roleRgb(ARM.line);

describe('Scope: what the design states of a leader\'s path, a corner anchor and hide', () => {
  it('Scope: Overlay `leader {to, line, width, dash, end, elbow, gap}`', () => {
    const wall = blank(120, 90, [124, 124, 124]);
    const [start, knee, end]: [V2, V2, V2] = [[20.5, 20.5], [40.5, 20.5], [90.5, 70.5]];
    const [bent, straight] = [blank(120, 90, [124, 124, 124]), blank(120, 90, [124, 124, 124])];
    paintLine(bent, start, knee, LINE); paintLine(bent, knee, end, LINE); paintLine(straight, start, end, LINE);
    expect(elbowFailures(strokePixels(straight, wall, LINE), end, 'a straight leader').length, 'the judge of a level start and one turn fails a straight sloping leader').toBeGreaterThan(0);
    expect(straightFailures(strokePixels(bent, wall, LINE), end, 'a leader with an elbow').length, 'the judge of a straight leader fails one with an elbow').toBeGreaterThan(0);
    expect([elbowFailures(strokePixels(bent, wall, LINE), end, 'a leader with an elbow'), straightFailures(strokePixels(straight, wall, LINE), end, 'a straight leader')], 'each judge passes its own shape').toEqual([[], []]);

    requireGpu();
    const out = dir();
    const shot = ARM_FRAMES[LEADER_STILL]!;
    expect(shot.kind, 'the fixture: the still shows the callout').toBe('shown');
    const still = (name: string, doc: JsonObject): JsonObject => view3d({ doc: writeJson(out, name, doc), size: ARM_CAM.size, fps: ARM.fps, from: LEADER_STILL, frames: 1, capture: [LEADER_STILL] });
    const withLeader = (name: string, leader: JsonObject): JsonObject => still(name, armDoc({ [CALLOUT]: textOverlay(calloutParams(leader)) }));
    const drawn = [withLeader('as-designed', {}), withLeader('gap-12', { gap: 12 }), withLeader('elbow-none', { elbow: 'none' }), still('bare', armDoc())];
    const taken = [withLeader('every-field', { width: 1.5, dash: false, end: 'dot', elbow: 'horizontal', gap: 4 }), withLeader('dashed-arrow', { dash: true, end: 'arrow' }), withLeader('no-end', { end: 'none' })];
    const refused = LEADER_REFUSALS.map((c) => withLeader(`leader-${c.field}`, { [c.field]: c.value }));
    const replies = runGpu(bin('deep-gpu'), out, [...drawn, ...taken, ...refused]);
    const failures: string[] = [];
    const names = ['the leader as the design defaults it', 'the leader with gap 12', 'the leader with elbow none', 'the arm without the callout'];
    const pictures: (Pixels | null)[] = drawn.map((_, k) => {
      const problems = takenFailures(replies[k]!, names[k]!);
      failures.push(...problems);
      return problems.length ? null : picture(out, frameAt(framesOf(replies[k]!, names[k]!), LEADER_STILL, names[k]!), names[k]!);
    });
    const [asDesigned, wider, unbent, bare] = pictures;
    if (asDesigned && wider && unbent && bare) {
      const [a, b, c] = [strokePixels(asDesigned, bare, LINE), strokePixels(wider, bare, LINE), strokePixels(unbent, bare, LINE)];
      failures.push(...elbowFailures(a, shot.tip, 'elbow horizontal, the default'), ...straightFailures(c, shot.tip, 'elbow none'));
      const [from4, from12] = [startOf(a, shot.tip), startOf(b, shot.tip)];
      if (from4 && from12) {
        const toward = Math.sign(shot.tip[0] - from4.x);
        const moved: V2 = [(from12.x - from4.x) * toward, from12.y - from4.y];
        if (Math.abs(moved[0] - 8) > 1 || Math.abs(moved[1]) > 1) failures.push(`gap: with the default gap of 4 px the leader starts at ${at([from4.x, from4.y])} and with gap 12 at ${at([from12.x, from12.y])}: ${fmt(moved[0])} px nearer its target and ${fmt(moved[1])} px down, where 8 px nearer on the level is asked`);
      } else failures.push('gap: no leader draws with the default gap or with gap 12');
    }
    const forms = ['width 1.5, dash false, end dot, elbow horizontal, gap 4', 'dash true and end arrow', 'end none'];
    taken.forEach((_, k) => failures.push(...takenFailures(replies[drawn.length + k]!, `a callout whose leader gives ${forms[k]!}`)));
    LEADER_REFUSALS.forEach((c, k) => failures.push(...refusedNaming(replies[drawn.length + taken.length + k]!, `items/${CALLOUT}/params/leader/${c.field}`, `a callout whose leader gives ${c.field} ${JSON.stringify(c.value)}`)));
    none(failures, `a leader leaves its label level and turns once with elbow horizontal, runs straight with elbow none, starts gap px off its label's edge, within ${MASK_EDGE_PX} px, and takes each field in the design's form`);
  }, DRAW_LIMIT);

  it('Scope: Overlay anchors at a corner or an edge (so two view overlays make a split screen)', () => {
    requireGpu();
    const out = dir();
    const [corner, bottomRight] = [stageRect(STAGE.small, 'nw'), stageRect(STAGE.small, 'se')];
    expect([corner[0], corner[1]], 'the fixture: a view anchored nw sits the safe inset in from the top and the left').toEqual([STAGE.safe, STAGE.safe]);
    const n = STAGE.sampled[0]!;
    const sampled = { fps: STAGE.fps, frames: n + 1, capture: [n] };
    const [withView, alone, plain] = runGpu(bin('deep-gpu'), out, [
      view3d({ doc: writeJson(out, 'corner', stageDoc({ pip: viewOverlay('left-cam', { anchor: 'nw' }) })), size: STAGE.size, ...sampled }),
      view3d({ doc: writeJson(out, 'from-left-cam', stageFrom('left-cam')), size: [corner[2], corner[3]], ...sampled }),
      view3d({ doc: writeJson(out, 'plain', stageDoc()), size: STAGE.size, ...sampled }),
    ]);
    const frame = picture(out, frameAt(framesOf(withView!, 'the stage with a view anchored nw'), n, 'the stage'), 'the stage with a view anchored nw');
    const render = picture(out, frameAt(framesOf(alone!, 'the stage from left-cam'), n, 'from left-cam'), 'the stage from left-cam');
    const main = picture(out, frameAt(framesOf(plain!, 'the stage with no overlay'), n, 'the stage'), 'the stage with no overlay');
    expect(rectFailures(main, render, corner, 'the main view').failures.length, 'the fixture: the main view differs from left-cam\'s render in the corner\'s rect').toBeGreaterThan(0);
    none([
      ...rectFailures(frame, render, corner, 'the view anchored nw at the design\'s default size, in the top left corner of the safe frame').failures,
      ...rectFailures(frame, cropped(main, bottomRight), bottomRight, 'the bottom right corner, where a view with no anchor sits, showing the main view').failures,
    ], 'a view overlay anchored to a corner draws there and nowhere else');
  }, DRAW_LIMIT);

  it('Scope: Overlay `hide: off_frame | never`, the default hiding an anchored overlay whose point leaves the safe frame', () => {
    requireGpu();
    const out = dir();
    const TAGS = { fades: { offset: [...ARM.offset] as V2, hide: undefined }, stays: { offset: [-60, -60] as V2, hide: 'never' } } as const;
    const tag = (id: keyof typeof TAGS): JsonObject => textOverlay({ template: 'Arm', role: 'caption', anchor: { item: 'arm', point: [...ARM.point] }, offset: [...TAGS[id].offset], ...(TAGS[id].hide ? { hide: TAGS[id].hide } : {}) });
    const placeOf = (id: keyof typeof TAGS, a: ArmFrame): V2 => [a.point[0] + TAGS[id].offset[0], a.point[1] + TAGS[id].offset[1]];
    const inside = ARM_FRAMES.filter((a) => a.pointInside >= 1);
    const outside = ARM_FRAMES.filter((a) => a.pointInside <= -1);
    const band = outside.filter((a) => insideFrame(a.point[0], a.point[1]) >= 1);
    expect([inside.length >= 20, outside.length >= 20, band.length >= 5], 'the fixture: times with the arm\'s point inside the safe frame, outside it, and outside it yet inside the frame').toEqual([true, true, true]);
    const seen = [inside[0]!, band[0]!];
    const film = { size: ARM_CAM.size, fps: ARM.fps, frames: ARM.frames, capture: seen.map((a) => a.frame) };
    const [tagged, plain] = runGpu(bin('deep-gpu'), out, [
      view3d({ doc: writeJson(out, 'tags', armDoc({ fades: tag('fades'), stays: tag('stays') })), ...film, overlays: true }),
      view3d({ doc: writeJson(out, 'bare', armDoc()), ...film }),
    ]);
    const frames = framesOf(tagged!, 'the arm under two tags');
    const bare = framesOf(plain!, 'the arm without them');
    expect(frames.length, 'one frame per frame of the film').toBe(ARM.frames);
    const failures: string[] = [];
    const placed = (id: keyof typeof TAGS, a: ArmFrame, where: string): void => {
      const row = rowOf(frames[a.frame]!, id, `frame ${a.frame}`);
      const want = placeOf(id, a);
      if (row.problem) { failures.push(row.problem); return; }
      if (row.at === null) { failures.push(`frame ${a.frame}: the arm's point projects ${where} at ${at(a.point)}, but ${id} is hidden`); return; }
      const off = Math.hypot(row.at[0] - want[0], row.at[1] - want[1]);
      if (off > LEADER_END_PX) failures.push(`frame ${a.frame}: ${id} draws at ${at(row.at, 3)}, ${fmt(off, 3)} px from its point's projection plus its offset ${at(want, 3)}`);
    };
    for (const a of inside) { placed('fades', a, 'inside the safe frame'); placed('stays', a, 'inside the safe frame'); }
    for (const a of outside) {
      const row = rowOf(frames[a.frame]!, 'fades', `frame ${a.frame}`);
      if (row.problem) failures.push(row.problem);
      else if (row.at !== null) failures.push(`frame ${a.frame}: the arm's point projects outside the safe frame at ${at(a.point)}, but fades, with the default hide, shows at ${at(row.at)}`);
    }
    for (const a of band) placed('stays', a, 'outside the safe frame, with hide never,');
    for (const [a, shows] of [[seen[0]!, { fades: true, stays: true }], [seen[1]!, { fades: false, stays: true }]] as const) {
      const [withTags, without] = [picture(out, frameAt(frames, a.frame, 'the arm under two tags'), `frame ${a.frame} with the tags`), picture(out, frameAt(bare, a.frame, 'the arm without them'), `frame ${a.frame} without them`)];
      for (const id of ['fades', 'stays'] as const) {
        const marks = marksIn(withTags, without, labelArea(placeOf(id, a)), LINE);
        if (shows[id] && marks < 6) failures.push(`frame ${a.frame}: ${id} draws ${marks} pixels by its place ${at(placeOf(id, a))}, where its text is asked`);
        if (!shows[id] && marks > 0) failures.push(`frame ${a.frame}: ${id}, hidden, still draws ${marks} pixels by its place ${at(placeOf(id, a))}`);
      }
    }
    none(failures, 'the default hides an overlay anchored to a point while the point is outside the safe frame, and never keeps it');
  }, DRAW_LIMIT);
});
