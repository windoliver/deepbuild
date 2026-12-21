import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { pixelsOf, type Pixels } from '../214-redraft-5674/png.ts';
import { project } from '../484/helpers.ts';
import { arr, inconclusive, obj, str, type JsonObject } from '../251/helpers.ts';
import { gpu, readPng } from '../524/helpers.ts';
import { FPS, VIEWS, cameraOf, drawCall, sceneOf, stateAt, travelled, type Film, type Take, type View } from './scenes.ts';
import { Recording, seenIn, stacked, type Seen } from './pictures.ts';

const SMALLEST: Record<View, number> = { beside: 150, course: 24 };
const STANDS_OUT = 0.8;
const OFF_ITS_PLACE = 0.5;
const LINES_IN_VIEW = 0.01;
const CROSSES = 0.4;

export interface Filmed { bytes: Buffer; seen: Record<View, Seen[]> }
export interface Drawing { film: Film; world: JsonObject; track: JsonObject[] }

export function filmed(out: string, take: Take, { film, world, track }: Drawing): Filmed {
  const views: View[] = ['beside', 'course'];
  const replies = gpu(out, views.map((view) => {
    const doc = join(out, `${take.name}-${view}.json`);
    writeFileSync(doc, JSON.stringify(sceneOf(take, film, view, world)));
    return drawCall(doc, film, view, track);
  }));
  const shown = replies.map((reply, i) => {
    if (reply['code'] === 'unsupported_platform') inconclusive(`the renderer draws ${take.what} on no device here`);
    expect(reply['code'], `${take.name}, ${views[i]}: it is drawn, not refused: ${JSON.stringify(reply).slice(0, 1500)}`).toBeUndefined();
    const frames = arr(reply['frames'], `${take.name}, ${views[i]}: frames`).map((f, k) => obj(f, `${take.name}, ${views[i]}: frames[${k}]`));
    expect(frames.length, `${take.name}, ${views[i]}: every frame from the rolling start to the stop is drawn`).toBe(film.frames);
    return frames;
  });
  const recording = new Recording(FPS);
  const seen: Record<View, Seen[]> = { beside: [], course: [] };
  for (let k = 0; k < film.frames; k++) {
    const pictures = views.map((view, i): Pixels => {
      const frame = shown[i]![k]!;
      const what = `${take.name}, frame ${k} ${view === 'beside' ? 'beside the car' : 'over the course'}`;
      const [final, ids] = (['final', 'ids'] as const).map((target) => pixelsOf(readPng(out, frame[target], what))) as [Pixels, Pixels];
      const picks = Object.fromEntries(Object.entries(obj(frame['picks'], `${what}: picks`)).map(([key, id]) => [key, str(id, `${what}: picks.${key}`)]));
      const car = seenIn(final, ids, picks);
      expect(car, `${what}: the car is in the picture`).not.toBeNull();
      seen[view].push(car!);
      return final;
    }) as [Pixels, Pixels];
    recording.add(stacked(...pictures));
  }
  return { bytes: recording.bytes(), seen };
}

export function unreadable(take: Take, film: Film, seen: Record<View, Seen[]>): string[] {
  const failures: string[] = [];
  for (const view of ['beside', 'course'] as const) {
    const camera = cameraOf(film, view);
    seen[view].forEach((car, k) => {
      const frame = film.from + k;
      const fails = (why: string): number => failures.push(`${take.name}, frame ${k} ${view === 'beside' ? 'beside the car' : 'over the course'}: ${why}`);
      const { pos } = stateAt(film, frame);
      const [x, y, depth] = project(camera(frame), pos as [number, number, number]);
      const metre = VIEWS[view].size[0] / 2 / Math.tan((VIEWS[view].fov * Math.PI) / 360) / depth;
      const off = Math.hypot(car.middle[0] - x, car.middle[1] - y) / metre;
      const long = 1 + Math.max(car.box[2] - car.box[0], car.box[3] - car.box[1]);
      if (car.edges > 0) fails(`the car is cut off at the picture's edge (${car.edges} px)`);
      if (off > OFF_ITS_PLACE) fails(`the car is drawn ${off.toFixed(2)} m from where the bake has it`);
      if (long < SMALLEST[view]) fails(`the car is ${long} px long, under ${SMALLEST[view]}`);
      if (car.standsOut < STANDS_OUT) fails(`${(100 * car.standsOut).toFixed(0)}% of the car stands out from the floor behind it, under ${100 * STANDS_OUT}%`);
      if (car.lines < LINES_IN_VIEW) fails(`no floor line is in view for the car to be seen moving against (${(100 * car.lines).toFixed(2)}% of the picture)`);
    });
  }
  const [first, last] = [seen.course[0]!, seen.course.at(-1)!];
  const crossed = Math.hypot(last.middle[0] - first.middle[0], last.middle[1] - first.middle[1]) / VIEWS.course.size[0];
  if (crossed < CROSSES) failures.push(`${take.name}, frame ${film.frames - 1} over the course: the car has crossed ${(100 * crossed).toFixed(0)}% of the picture since frame 0, under ${100 * CROSSES}%, over ${travelled(stateAt(film, film.from), stateAt(film, film.from + film.frames - 1)).toFixed(1)} m`);
  return failures;
}
