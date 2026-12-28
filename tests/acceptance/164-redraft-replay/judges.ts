export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];

export const ID = { 7: '#164.5367fc5d', 8: '#164.a8ac429e' } as const;
export const PLANTED = { 7: 'replay_reads_world_at_parent_time', 8: 'replay_press_skips_world' } as const;

export const FLICKS = 705_600_000;
export const flicks = (seconds: number): number => Math.round(seconds * FLICKS);
export const STEP_RATE = 120;
export const STEP = FLICKS / STEP_RATE;
export const SPAN_SECONDS = 16;
export const STEPS = SPAN_SECONDS * STEP_RATE;
export const HUNDREDTH = FLICKS / 100;

export const SPEED = 10;
export const ANGLE = 45;
export const GRAVITY = 9.81;
export const RADIUS = 0.1;
export const LINEAR: V3 = [SPEED * Math.cos((ANGLE * Math.PI) / 180), SPEED * Math.sin((ANGLE * Math.PI) / 180), 0];
export const FLIGHT_SECONDS = (2 * LINEAR[1]) / GRAVITY;

export const PRESS = flicks(2);
export const LATER_PRESS = flicks(6);
export const FLIGHT = flicks(1.44);
export const LANDS = flicks(3.44);
export const ENDS = flicks(13.44);
export const BEFORE = flicks(2);
export const AFTER = flicks(0.5);
export const SLOWDOWN = 4;
export const RUNS_FOR = (BEFORE + AFTER) * SLOWDOWN;
export const LANDING_STEPS = [412, 413, 414] as const;

export const CLOCK_TOLERANCE = 1e-4;
export const ISSUE_CLOCK_TOLERANCE = 0.0075 + CLOCK_TOLERANCE;
export const PLACE_TOLERANCE = 1e-3;
export const FLIGHT_TOLERANCE = 0.05;
export const ISSUE_PLACE_TOLERANCE = SPEED * ISSUE_CLOCK_TOLERANCE;
export const TURN_TOLERANCE = 1e-3;

export interface Shown { t: number; clock: number; pos: V3; rot: V3 }
export interface Baked { hashes: string[]; ball: V3[]; hits: number[] }
export interface Replay { from: number; to: number }

export const inSeconds = (t: number): string => `${Number((t / FLICKS).toFixed(4))} s`;
const place = (p: V3): string => `(${p.map((x) => Number(x.toFixed(4))).join(', ')})`;
const apart = (a: V3, b: V3): number => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
const sameBits = (a: V3, b: V3): boolean => a.every((x, i) => Object.is(x, b[i]));
export const stepAtOrAfter = (t: number): number => Math.ceil(t / STEP);

export function replaysOf(hits: readonly number[], presses: readonly number[]): Replay[] {
  const out: Replay[] = [];
  let free = -Infinity;
  for (const from of [...hits].sort((a, b) => a - b)) {
    if (from < free) continue;
    const whole = from + RUNS_FOR;
    const to = presses.filter((p) => p > from && p < whole).reduce((first, p) => Math.min(first, p), whole);
    out.push({ from, to });
    free = to;
  }
  return out;
}
const runningAt = (replays: readonly Replay[], t: number): Replay | undefined => replays.find((r) => t >= r.from && t < r.to);
export function childTimeAt(replays: readonly Replay[], t: number): number {
  const running = runningAt(replays, t);
  return running ? running.from - BEFORE + Math.floor((t - running.from) / SLOWDOWN) : t;
}

export function landingFailures(baked: Baked, presses: readonly number[]): string[] {
  const out: string[] = [];
  const first = presses[0];
  if (first === undefined) return ['no press was given'];
  const rest: V3 = [0, RADIUS, 0];
  for (let k = 0; k <= stepAtOrAfter(first); k++) {
    const at = baked.ball[k];
    if (!at || apart(at, rest) > PLACE_TOLERANCE) {
      out.push(`step ${k}: before the press at ${inSeconds(first)} the ball is at ${at ? place(at) : 'no place'}, not at rest at ${place(rest)}`);
      break;
    }
  }
  for (const press of presses) {
    const launch = stepAtOrAfter(press);
    const [from, later] = [baked.ball[launch], baked.ball[launch + STEP_RATE / 2]];
    const want: V3 = [LINEAR[0] / 2, LINEAR[1] / 2 - GRAVITY / 8, 0];
    if (!from || !later) out.push(`step ${launch}: the world holds no state of the ball half a second after the press at ${inSeconds(press)}`);
    else {
      const flown: V3 = [later[0] - from[0], later[1] - from[1], later[2] - from[2]];
      if (apart(flown, want) > FLIGHT_TOLERANCE) out.push(`step ${launch}: half a second after the press at ${inSeconds(press)} the ball has flown ${place(flown)} m, not the ${place(want)} m of a ${ANGLE}° launch at ${SPEED} m/s`);
    }
  }
  if (baked.hits.length !== presses.length) out.push(`the ball hits the floor ${baked.hits.length} times (at ${baked.hits.map(inSeconds).join(', ') || 'no time'}), not once for each of the ${presses.length} presses`);
  presses.forEach((press, i) => {
    const hit = baked.hits[i];
    if (hit !== undefined && Math.abs(hit - (press + FLIGHT)) > HUNDREDTH) out.push(`the launch pressed at ${inSeconds(press)} lands at ${inSeconds(hit)}, not at ${inSeconds(press + FLIGHT)} within a hundredth of a second`);
  });
  return out;
}

export function shownFailures(shown: readonly Shown[], baked: Baked, replays: readonly Replay[]): string[] {
  const out: string[] = [];
  const byTime = new Map(shown.map((s) => [s.t, s]));
  if (shown.length === 0) out.push('no frame was read');
  for (const s of shown) {
    const child = childTimeAt(replays, s.t);
    const running = runningAt(replays, s.t);
    const time = running ? `child time ${inSeconds(child)} (${inSeconds(running.from - BEFORE)} + (t − ${inSeconds(running.from)}) ÷ ${SLOWDOWN})` : `parent time ${inSeconds(child)}`;
    if (!(Math.abs(s.clock - child / FLICKS) <= CLOCK_TOLERANCE)) out.push(`${inSeconds(s.t)}: the lab shows ${Number(s.clock.toFixed(6))} s, not ${time}`);
    if (child % STEP === 0) {
      const want = baked.ball[child / STEP];
      if (!want) out.push(`${inSeconds(s.t)}: the world holds no state of the ball after step ${child / STEP}`);
      else if (!(apart(s.pos, want) <= PLACE_TOLERANCE)) out.push(`${inSeconds(s.t)}: the ball is shown at ${place(s.pos)}, and the world's ball at ${time} (after step ${child / STEP}) is at ${place(want)}`);
    }
    const direct = running ? byTime.get(child) : undefined;
    if (direct && !runningAt(replays, child) && !(sameBits(direct.pos, s.pos) && sameBits(direct.rot, s.rot))) {
      out.push(`${inSeconds(s.t)}: the ball's evaluated pose, at ${place(s.pos)} turned ${place(s.rot)}, isn't its pose at ${inSeconds(child)}, at ${place(direct.pos)} turned ${place(direct.rot)}`);
    }
  }
  return out;
}

export function issueFailures(shown: readonly Shown[]): string[] {
  const out: string[] = [];
  const byTime = new Map(shown.map((s) => [s.t, s]));
  const read = shown.filter((s) => Math.abs(s.t - LANDS) > HUNDREDTH && Math.abs(s.t - ENDS) > HUNDREDTH);
  if (!read.some((s) => s.t < LANDS) || !read.some((s) => s.t > LANDS && s.t < ENDS) || !read.some((s) => s.t > ENDS)) out.push('the frames read don\'t cover the time before 3.44 s, the replay and the time after 13.44 s');
  for (const s of read) {
    const replayed = s.t > LANDS && s.t < ENDS;
    const want = replayed ? (LANDS - BEFORE) / FLICKS + (s.t - LANDS) / FLICKS / SLOWDOWN : s.t / FLICKS;
    const tolerance = replayed ? ISSUE_CLOCK_TOLERANCE : CLOCK_TOLERANCE;
    if (!(Math.abs(s.clock - want) <= tolerance)) {
      out.push(`${inSeconds(s.t)}: the lab shows ${Number(s.clock.toFixed(6))} s, not ${replayed ? `child time 1.44 s + (t − 3.44 s) ÷ 4 = ${Number(want.toFixed(4))} s` : `parent time ${Number(want.toFixed(4))} s`} within ${tolerance} s`);
    }
  }
  const [replayed, flying] = [byTime.get(flicks(7.44)), byTime.get(flicks(2.44))];
  if (!replayed || !flying) out.push('7.44 s: the frames at 7.44 s and at 2.44 s were not both read');
  else {
    const aloft = (flicks(2.44) - PRESS) / FLICKS;
    const want: V3 = [LINEAR[0] * aloft, RADIUS + LINEAR[1] * aloft - (GRAVITY * aloft * aloft) / 2, 0];
    if (!(apart(flying.pos, want) <= FLIGHT_TOLERANCE)) out.push(`2.44 s: the ball is shown at ${place(flying.pos)}, not ${Number(aloft.toFixed(2))} s into its flight at ${place(want)}`);
    if (!(apart(replayed.pos, flying.pos) <= ISSUE_PLACE_TOLERANCE && apart(replayed.rot, flying.rot) <= TURN_TOLERANCE)) {
      out.push(`7.44 s: the ball's evaluated pose, at ${place(replayed.pos)} turned ${place(replayed.rot)}, isn't its pose at 2.44 s, at ${place(flying.pos)} turned ${place(flying.rot)}`);
    }
  }
  return out;
}

export function stepFailures(replayed: Baked, plain: Baked): string[] {
  const [a, b] = [replayed.hashes, plain.hashes];
  if (a.length < 2 || b.length < 2) return [`step count: the play with replays holds ${a.length} step hashes and the play without them ${b.length}; a world that steps holds two or more`];
  if (a.length !== b.length) return [`step count: the world takes ${a.length - 1} steps in the play with replays and ${b.length - 1} in the same play without them`];
  const k = a.findIndex((h, i) => h !== b[i]);
  return k < 0 ? [] : [`step ${k}: step_hashes[${k}], the state after ${k} steps, is ${a[k]} in the play with replays and ${b[k]} in the same play without them`];
}

export function sameFramesFailures(replayed: readonly Shown[], plain: readonly Shown[], replays: readonly Replay[]): string[] {
  const out: string[] = [];
  const other = new Map(plain.map((s) => [s.t, s]));
  const live = replayed.filter((s) => !runningAt(replays, s.t));
  if (live.length === 0) out.push('no frame outside a replay was read in the play with replays');
  for (const s of live) {
    const o = other.get(s.t);
    if (!o) out.push(`${inSeconds(s.t)}: the play without replays read no frame there`);
    else if (!(sameBits(s.pos, o.pos) && sameBits(s.rot, o.rot))) out.push(`${inSeconds(s.t)}: outside a replay the ball is shown at ${place(s.pos)} turned ${place(s.rot)} in the play with replays and at ${place(o.pos)} turned ${place(o.rot)} in the same play without them`);
  }
  return out;
}

const sorted = (times: readonly number[]): number[] => [...new Set(times)].sort((a, b) => a - b);
export function anchoredTimes(landingStep: number): number[] {
  const landing = landingStep * STEP;
  return [landing - flicks(1), landing - STEP, landing, landing + flicks(4), landing + RUNS_FOR - 4 * STEP, landing + RUNS_FOR];
}
export const ISSUE_TIMES = [1, 2.44, 3.42, 3.46, 4.44, 7.44, 11.44, 13.42, 13.46, 15].map(flicks);
export const ONE_PRESS_TIMES = sorted([...ISSUE_TIMES, ...LANDING_STEPS.flatMap(anchoredTimes)]);
export const SOUGHT_TIMES = [7.44, 2.44].map(flicks);
export const TWO_PRESS_TIMES = sorted([
  ...[1, 2.5, 3.4, 4.5, 5.5, 6.5, 7.25].map(flicks), ...LANDING_STEPS.map((k) => k * STEP + flicks(2.4)), LATER_PRESS - STEP, LATER_PRESS,
]);

export type Fault = 'none' | 'world_at_parent_time' | 'full_speed' | 'no_replay' | 'one_second_before';
export interface Model { baked: Baked; turned: V3[] }

export function modelOf(presses: readonly number[], skipped: readonly number[] = []): Model {
  const launches = new Set(presses.filter((p) => !skipped.includes(p)).map(stepAtOrAfter));
  const ball: V3[] = [];
  const turned: V3[] = [];
  const hits: number[] = [];
  const hashes: string[] = [];
  let x = 0;
  let y = RADIUS;
  let roll = 0;
  let angle = 0;
  let launched = 0;
  let flight: { from: number; x: number } | null = null;
  for (let k = 0; k <= STEPS; k++) {
    if (k > 0 && flight) {
      const aloft = (k - flight.from) / STEP_RATE;
      const height = LINEAR[1] * aloft - (GRAVITY * aloft * aloft) / 2;
      x = flight.x + LINEAR[0] * aloft;
      y = RADIUS + Math.max(0, height);
      if (height <= 0) {
        hits.push(k * STEP);
        roll = LINEAR[0] * 0.7;
        flight = null;
      }
    } else if (k > 0) {
      x += roll / STEP_RATE;
      angle -= ((roll / STEP_RATE / RADIUS) * 180) / Math.PI;
    }
    ball.push([x, y, 0]);
    turned.push([0, 0, angle]);
    hashes.push((k * 1_000_003 + launched * 7_919).toString(16).padStart(16, '0'));
    if (launches.has(k)) {
      flight = { from: k, x };
      launched += 1;
    }
  }
  return { baked: { hashes, ball, hits }, turned };
}

function modelPose(m: Model, t: number): { pos: V3; rot: V3 } {
  const k = Math.min(Math.floor(t / STEP), STEPS);
  const part = Math.min(t / STEP - k, 1);
  const mix = (list: readonly V3[]): V3 => {
    const [a, b] = [list[k]!, list[Math.min(k + 1, STEPS)]!];
    return [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part, a[2] + (b[2] - a[2]) * part];
  };
  return { pos: mix(m.baked.ball), rot: mix(m.turned) };
}

export function modelShown(m: Model, replays: readonly Replay[], times: readonly number[], fault: Fault): Shown[] {
  return times.map((t) => {
    const running = runningAt(replays, t);
    let child = childTimeAt(replays, t);
    if (fault === 'no_replay') child = t;
    if (fault === 'full_speed' && running) child = t < running.from + BEFORE + AFTER ? running.from - BEFORE + (t - running.from) : t;
    if (fault === 'one_second_before' && running) child += flicks(1);
    return { t, clock: child / FLICKS, ...modelPose(m, fault === 'world_at_parent_time' ? t : child) };
  });
}

function must(holds: boolean, what: string): void {
  if (!holds) throw Error(`a judge is wrong about a set planted for it: ${what}`);
}

export function replayJudgesFailTheirPlants(): void {
  must(Math.abs(PRESS / FLICKS + FLIGHT_SECONDS - 3.44) < 0.005 && LANDS === PRESS + FLIGHT && ENDS === LANDS + RUNS_FOR, 'the issue\'s 3.44 s is 2 s + 2 × 10 sin 45° ÷ 9.81 to a hundredth, and its 13.44 s is 10 s later');
  must(LANDING_STEPS.every((k) => Math.abs(k * STEP - LANDS) <= HUNDREDTH) && Math.abs(411 * STEP - LANDS) > HUNDREDTH && Math.abs(415 * STEP - LANDS) > HUNDREDTH, 'steps 412, 413 and 414 of a 120 Hz world are the ones within a hundredth of 3.44 s');
  const once = modelOf([PRESS]);
  const replays = replaysOf(once.baked.hits, [PRESS]);
  const right = modelShown(once, replays, ONE_PRESS_TIMES, 'none');
  must(landingFailures(once.baked, [PRESS]).length === 0, `the landing judge passes a launch at 2 s that lands at ${inSeconds(once.baked.hits[0] ?? 0)}: ${landingFailures(once.baked, [PRESS]).join(' | ')}`);
  must(replays.length === 1 && shownFailures(right, once.baked, replays).length === 0, `the frame judge passes frames at child time: ${shownFailures(right, once.baked, replays).join(' | ')}`);
  must(issueFailures(right).length === 0, `the issue's numbers hold on frames at child time: ${issueFailures(right).join(' | ')}`);
  const unlaunched = modelOf([PRESS], [PRESS]);
  must(landingFailures(unlaunched.baked, [PRESS]).length > 0, 'the landing judge fails a world that never launches');
  must(issueFailures(modelShown(unlaunched, [], ONE_PRESS_TIMES, 'none')).some((f) => f.startsWith('2.44 s:')), 'the issue\'s numbers fail a ball that never flies');
  must(landingFailures({ ...once.baked, hits: [flicks(3.6)] }, [PRESS]).length > 0 && landingFailures({ ...once.baked, hits: [once.baked.hits[0]!, flicks(9)] }, [PRESS]).length > 0, 'the landing judge fails a landing at 3.6 s, and a second hit');
  must(shownFailures([], once.baked, replays).length > 0 && issueFailures([]).length > 0, 'both frame judges fail no frames at all');
  for (const fault of ['world_at_parent_time', 'full_speed', 'no_replay', 'one_second_before'] as const) {
    const wrong = modelShown(once, replays, ONE_PRESS_TIMES, fault);
    must(shownFailures(wrong, once.baked, replays).length > 0, `the frame judge fails the fault ${fault}`);
    must(issueFailures(wrong).length > 0, `the issue's numbers fail the fault ${fault}`);
  }
  const live = issueFailures(modelShown(once, replays, ONE_PRESS_TIMES, 'world_at_parent_time'));
  must(live.some((f) => f.startsWith('7.44 s:')) && !live.some((f) => f.includes('the lab shows')), `a world read at parent time fails the issue's numbers at 7.44 s alone, its clock right: ${live.join(' | ')}`);
  const presses = [PRESS, LATER_PRESS];
  const twice = modelOf(presses);
  const cut = replaysOf(twice.baked.hits, presses);
  const ended = [...landingFailures(twice.baked, presses), ...shownFailures(modelShown(twice, cut, TWO_PRESS_TIMES, 'none'), twice.baked, cut)];
  must(cut[0]?.to === LATER_PRESS && ended.length === 0, `both judges pass a replay the press at 6 s ends: ${ended.join(' | ')}`);
  const through = shownFailures(modelShown(twice, replaysOf(twice.baked.hits, []), TWO_PRESS_TIMES, 'none'), twice.baked, cut);
  must(through.length > 0 && through[0]!.startsWith('6 s:'), `the frame judge fails a replay that runs through the press at 6 s, naming that flick first: ${through.join(' | ')}`);
}

export function stepJudgesFailTheirPlants(): void {
  const presses = [PRESS, LATER_PRESS];
  const plain = modelOf(presses);
  const replays = replaysOf(plain.baked.hits, presses);
  must(plain.baked.hashes.length === STEPS + 1 && stepFailures(plain.baked, modelOf(presses).baked).length === 0, 'the step judge passes equal step hashes');
  const skipped = stepFailures(modelOf(presses, [LATER_PRESS]).baked, plain.baked);
  must(skipped.length === 1 && skipped[0]!.startsWith(`step ${stepAtOrAfter(LATER_PRESS) + 1}:`), `the step judge fails a world the press at 6 s never reaches, naming step 721: ${skipped.join(' | ')}`);
  const short = stepFailures({ ...plain.baked, hashes: plain.baked.hashes.slice(0, 721) }, plain.baked);
  must(short.length === 1 && short[0]!.startsWith('step count:') && short[0]!.includes(' 720 ') && short[0]!.includes(' 1920 '), `the step judge fails a world that stops stepping, naming both counts: ${short.join(' | ')}`);
  must(stepFailures({ ...plain.baked, hashes: [] }, { ...plain.baked, hashes: [] }).length === 1, 'the step judge fails no steps at all');
  const replayed = modelShown(plain, replays, TWO_PRESS_TIMES, 'none');
  const unreplayed = modelShown(plain, [], TWO_PRESS_TIMES, 'none');
  must(sameFramesFailures(replayed, unreplayed, replays).length === 0, `the frame judge passes the same world shown outside a replay: ${sameFramesFailures(replayed, unreplayed, replays).join(' | ')}`);
  const unmoved = modelShown(modelOf(presses, [LATER_PRESS]), [], TWO_PRESS_TIMES, 'none');
  must(sameFramesFailures(unmoved, unreplayed, replays).some((f) => f.startsWith('6.5 s:')), 'the frame judge fails a ball the second launch never moved, naming 6.5 s');
  must(sameFramesFailures([], unreplayed, replays).length > 0, 'the frame judge fails no frames at all');
}
