import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { it } from 'vitest';
import { TIMEOUT, isObject, logicBin, onHost, prebuild, type JsonObject, type JsonValue } from '../../tests/acceptance/190/helpers.ts';
import { binOf, rng, useBuilds, useTemp } from '../../tests/acceptance/213/helpers.ts';
import { DOC, FLICKS, INSTALLED_GALLERY, appRun, corpusRun, examplesOf, present, runFor, runShow, stage } from '../../tests/acceptance/945/helpers.ts';
import { ARRIVE, SEEN_OFF, SEEN_ON, at, cooldownMisses, cooldownRuns, guardLeaves, guardMisses } from '../../tests/acceptance/1805/drives.ts';
import { behave, bakeOne, judgeRule, linkOf, moduleOf, offsets, piece, series, type Use } from '../../tests/acceptance/1805/helpers.ts';
import { AWAY, EYE_HEIGHT, LEVEL, LIFT, MAX_COST, RING, askAt, levelGraph, lifted, lookup, players, reference, ringPoint } from '../../tests/acceptance/1805/picks.ts';
import { ANSWER, FILTER, REQUEST_BYTES, STATE_AT, claimProgram, claimWrites, pickProgram, pickWrites, treeProgram, treeWrites, type ClaimAsk, type SenseFrame } from '../../tests/acceptance/1805/programs.ts';
import { boxWorld, column, runLogic, showDoc, worldHandle } from '../../tests/acceptance/1805/scenes.ts';
import { EYE, FACING, FORM, TRIPS, changes, expectedSeen, oneOnOne, pacePath, seenOf, senseRun, walkPath, wallLayouts } from '../../tests/acceptance/1805/senses.ts';
import { SIGHT, WALL, blocked, dist, shapesBytes, type V3 } from '../../tests/acceptance/1805/sight.ts';
import { COOLDOWN_NODES, FIRE_NODE, GUARD_NODES, fireTree } from '../../tests/acceptance/1805/trees.ts';
import { ITEM as REACH_ITEM, REACH_STEPS as REACH_STEPS_A, reachPiece as reachPieceA } from '../../tests/acceptance/1805-redraft-a/pieces.ts';
import { EVERY, ID as HERD, RESTORE_FROM, STEPS as HERD_STEPS, firstStepOutOfAgentOrder, firstStepThatDiffers, herdBake, herdPiece, herdRunOf, restoreMisses, stampsOf, straightBake } from '../../tests/acceptance/1805-redraft-a/runs.ts';
import { DEAD_GUARD_CHILD, DEAD_GUARD_NODE as DEAD_GUARD_NODE_A, reachTree as reachTreeA, wideTree } from '../../tests/acceptance/1805-redraft-a/shapes.ts';
import { AGENTS as HERD_AGENTS } from '../../tests/acceptance/1805-redraft-a/stamped.ts';

useBuilds(['show']);
prebuild(() => { logicBin(); });
const temp = useTemp();

const HERE = new URL('.', import.meta.url).pathname;
const SCENES = join(HERE, 'scenes.json');
const out: JsonObject = existsSync(SCENES) ? JSON.parse(readFileSync(SCENES, 'utf8')) as JsonObject : {};
const save = (key: string, value: unknown): void => { out[key] = value as JsonValue; writeFileSync(SCENES, JSON.stringify(out)); };
const only = (process.env['SCENES'] ?? '').split(',').filter(Boolean);
const part = (name: string, fn: () => void | Promise<void>) => it.skipIf(only.length > 0 && !only.includes(name))(name, fn, TIMEOUT);

part('app', () => {
  const examples = examplesOf(INSTALLED_GALLERY, {}, 'the installed gallery');
  const ex = examples.find((e) => e.name === 'logic_20_guard');
  if (!ex) throw Error(`no logic_20_guard among ${examples.map((e) => e.name).join(', ')}`);
  const index = JSON.parse(readFileSync(join(INSTALLED_GALLERY, 'gallery.json'), 'utf8')) as { examples: JsonObject[] };
  const entry = index.examples.find((e) => e['name'] === 'logic_20_guard')!;
  const solo = mkdtempSync(join(tmpdir(), 'deep-1805-gallery-'));
  for (const f of readdirSync(INSTALLED_GALLERY).filter((f) => f.startsWith('logic_20_guard.'))) copyFileSync(join(INSTALLED_GALLERY, f), join(solo, f));
  writeFileSync(join(solo, 'gallery.json'), JSON.stringify({ ...index, examples: [entry] }));
  const run = runFor(corpusRun({ gallery: solo }, {}, 'the guard alone'), ex, 'the guard alone');
  rmSync(solo, { recursive: true, force: true });
  const track = run.bot.track as JsonObject[];
  const steps = 330;
  const rows = appRun(ex, track, { steps }, 'the guard').arrays;
  const one = (r: Record<string, JsonValue>, n: string): number => Number((r[`game.${n}`] as JsonValue[] | number).toString().split(',')[0]);
  const arrays = rows.map((r, k) => ({ k, gx: one(r, 'gx'), gz: one(r, 'gz'), ix: one(r, 'ix'), seen: one(r, 'seen'), age: one(r, 'age'), heard: one(r, 'heard'), leaf: one(r, 'leaf'), won: one(r, 'won') }));
  const dir = join(HERE, 'app');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const size = ex.document['size'] as [number, number];
  const big: [number, number] = [size[0] * 4, size[1] * 4];
  const firstOf = (p: (a: typeof arrays[number]) => boolean): number => arrays.findIndex(p);
  const stillSteps = [30, firstOf((a) => a.ix < 8.5), firstOf((a) => a.heard >= 0) + 10, firstOf((a) => a.seen === 1) + 12, firstOf((a) => a.won === 1)];
  stage(ex);
  const stills = stillSteps.map((k) => ({ call: 'export', doc: DOC, out: join(dir, `still-${k}`), video: { codec: 'png_seq' }, size: big, range: { still: { t: (k * FLICKS) / 60 } }, track }));
  const film = { call: 'export', doc: DOC, out: join(dir, 'film'), video: { codec: 'png_seq' }, size: big, frame_rate: [60, 1], range: [0, (steps * FLICKS) / 60], track };
  const native = { call: 'export', doc: DOC, out: join(HERE, 'native'), video: { codec: 'png_seq' }, size, frame_rate: [60, 1], range: [(267 * FLICKS) / 60, (268 * FLICKS) / 60], track };
  rmSync(join(HERE, 'native'), { recursive: true, force: true });
  const replies = runShow([present(ex.document), ...stills, film, native], {}, 'the guard\'s stills and film');
  save('app', {
    name: ex.name, title: ex.document['title'], size, big, policy: entry['bot'], goal: entry['goal'],
    bot: { verdict: run.bot.verdict, goal: run.bot.goal, step: run.bot.step, played: run.played, track },
    stills: stillSteps, arrays, outcomes: replies.map((r) => ({ outcome: r['outcome'], code: r['code'] ?? null, frames: isObject(r['receipt']) ? r['receipt']['frame_hashes'] ?? null : null })),
  });
});

part('ac1', () => {
  const leaves = (rate: number, use: Use) => guardLeaves(rate, use);
  const runs = { tree60: leaves(60, 'tree'), tree120: leaves(120, 'tree'), plant60: leaves(60, 'guard'), plant120: leaves(120, 'guard') };
  save('ac1', {
    ...runs, chase: GUARD_NODES.chase, patrol: GUARD_NODES.patrol, seenOn: SEEN_ON, seenOff: SEEN_OFF, arrive: ARRIVE,
    misses: { tree60: guardMisses(runs.tree60, 60), tree120: guardMisses(runs.tree120, 120), plant60: guardMisses(runs.plant60, 60), plant120: guardMisses(runs.plant120, 120) },
  });
});

part('ac2', () => {
  const want = { 60: [0, at(2, 60), at(4, 60)], 120: [0, at(2, 120), at(4, 120)] };
  const r = { tree60: cooldownRuns(60, 'tree'), tree120: cooldownRuns(120, 'tree'), plant60: cooldownRuns(60, 'frames'), plant120: cooldownRuns(120, 'frames') };
  save('ac2', {
    ...r, want, node: COOLDOWN_NODES,
    misses: { tree60: cooldownMisses(r.tree60, want[60]), tree120: cooldownMisses(r.tree120, want[120]), plant60: cooldownMisses(r.plant60, want[60]), plant120: cooldownMisses(r.plant120, want[120]) },
  });
});

part('ac3', () => {
  const SMALL = [`${HERD}.ticked`, `${HERD}.ret`];
  const [reply] = onHost([herdBake(herdPiece('tree'), SMALL)]);
  const run = herdRunOf(reply, 'the herd', false);
  const [right, planted] = onHost([straightBake(herdPiece('tree')), straightBake(herdPiece('order'))]);
  const reference = herdRunOf(right, 'the herd, straight', false);
  const twin = herdRunOf(planted, 'the herd on bt_hash_order', false);
  const k = firstStepThatDiffers(reference.straight.steps, twin.straight.steps);
  const about = onHost([{ call: 'about' }])[0]!;
  const restores = RESTORE_FROM.map((from) => {
    const r = run.restored[from];
    const wantSteps = run.straight.steps.filter((l) => Number(l.split(' ')[0]) >= from);
    const wantCps = run.straight.checkpoints.filter((l) => Number(l.split(' ')[0]) >= from);
    return { from, steps: r?.steps.length ?? 0, stepsEqual: !!r && firstStepThatDiffers(wantSteps, r.steps) === null, checkpointsEqual: !!r && firstStepThatDiffers(wantCps, r.checkpoints) === null, lastCheckpoint: r?.checkpoints.at(-1) };
  });
  save('ac3', {
    host: { os: about['os'], arch: about['arch'] }, agents: HERD_AGENTS, nodes: wideTree().nodes.length, steps: HERD_STEPS, every: EVERY,
    checkpoints: run.straight.checkpoints, sample: [0, 1, 299, 300, 1800, 3599].map((s) => run.straight.steps[s]), restores, misses: restoreMisses(run),
    orderStamps: firstStepOutOfAgentOrder(stampsOf(reference.bake)), plantOrderStamps: firstStepOutOfAgentOrder(stampsOf(twin.bake)),
    planted: { first: k, theirs: twin.straight.steps.find((l) => Number(l.split(' ')[0]) === k), ours: reference.straight.steps.find((l) => Number(l.split(' ')[0]) === k), checkpointsDiffer: twin.straight.checkpoints.filter((c, i) => c !== reference.straight.checkpoints[i]).length },
  });
});

part('ac4', () => {
  const walk = walkPath(), pace = pacePath();
  const r = senseRun(binOf('show'), temp(), [], { walk: { frames: oneOnOne(walk.map((t) => [t])), cap: 4 }, pace: { frames: oneOnOne(pace.map((t) => [t])), cap: 4 } }, pace.length + 5, 'sight in the open');
  const plant = senseRun(binOf('show'), temp(), [], { pace: { frames: oneOnOne(pace.map((t) => [t])), cap: 4, plant: 'lose' } }, pace.length + 5, 'sight, planted');
  const layouts = wallLayouts(20);
  const items = Object.fromEntries(layouts.map((l, i) => [`wall_${i}`, { frames: oneOnOne(l.walk.map((t) => [t, l.still])), cap: 4 }]));
  const w = senseRun(binOf('show'), temp(), [WALL], items, Math.max(...layouts.map((l) => l.walk.length)), 'sight past a wall');
  const near = walk.findIndex((t) => dist(EYE, t) <= SIGHT.radius);
  const far = walk.findIndex((t, k) => k > near && dist(EYE, t) > SIGHT.lose);
  save('ac4', {
    sight: SIGHT, eye: EYE, trips: TRIPS, near, far,
    walk: { d: walk.map((t) => dist(EYE, t)), seen: seenOf(r, 'walk').slice(0, walk.length) },
    pace: { d: pace.map((t) => dist(EYE, t)), seen: seenOf(r, 'pace').slice(0, pace.length), changes: changes(seenOf(r, 'pace')) },
    plant: { seen: seenOf(plant, 'pace').slice(0, pace.length), changes: changes(seenOf(plant, 'pace')) },
    wall: WALL,
    layouts: layouts.map((l, i) => {
      const got = seenOf(w, `wall_${i}`, 0).slice(0, l.walk.length);
      const want = expectedSeen(l.walk, [WALL]);
      return { x: l.x, z: l.z, still: l.still, walk: l.walk.filter((_, k) => k % 6 === 0).map((p) => [p[0], p[2]]), seen: got.filter((_, k) => k % 6 === 0), stillSeen: seenOf(w, `wall_${i}`, 1).slice(0, l.walk.length).filter(Boolean).length, agree: got.every((s, k) => s === want[k]), n: l.walk.length };
    }),
  });
});

part('ac5', () => {
  const LOST = 600, MAX_AGE = FORM.maxAge, SEEN_AT: V3 = [5, 1, 0], GONE: V3 = [20, 1, 0];
  const AGENTS = 64, TARGETS = 4, CAP = 32, WINDOW = 8, CAP_STEPS = 48;
  const path: V3[] = Array.from({ length: LOST }, (_, k) => (k < LOST - 1 ? SEEN_AT : GONE));
  const r = senseRun(binOf('show'), temp(), [], { mem: { frames: oneOnOne(path.map((t) => [t])), cap: 4 } }, LOST + MAX_AGE + 5, 'memory');
  const seen = seenOf(r, 'mem');
  const age = r.item('mem', 'age').map((v) => v[0]!);
  const mem = r.item('mem', 'mem');
  const f: SenseFrame = {
    agents: Array.from({ length: AGENTS }, (_, a) => ({ pos: [0, 1, -2 + (4 * a) / (AGENTS - 1)] as V3, facing: FACING })),
    targets: Array.from({ length: TARGETS }, (_, t) => [6, 1, -1.5 + t] as V3),
  };
  const c = senseRun(binOf('show'), temp(), [], { crowd: { frames: [f], cap: CAP, requests: true } }, CAP_STEPS, 'the cast cap');
  const counts = c.item('crowd', 'count').map((v) => v[0]!);
  const pairOf = (req: number[], i: number): number => {
    const o = (REQUEST_BYTES / 8) * i;
    const max = req[o + 2]!, from = req.slice(o + 3, o + 6), dir = req.slice(o + 6, o + 9);
    const a = f.agents.findIndex((x) => x.pos.every((v, k) => Math.abs(v - from[k]!) < 1e-9));
    const end = from.map((v, k) => v + dir[k]! * max);
    const t = f.targets.findIndex((p) => p.every((v, k) => Math.abs(v - end[k]!) < 1e-6));
    return a >= 0 && t >= 0 ? a * TARGETS + t : -1;
  };
  const asked = c.item('crowd', 'req').map((req, k) => Array.from({ length: counts[k]! }, (_, i) => pairOf(req, i)));
  const windows = Array.from({ length: CAP_STEPS - WINDOW + 1 }, (_, k) => new Set(asked.slice(k, k + WINDOW).flat().filter((p) => p >= 0)).size);
  save('ac5', {
    lost: LOST, maxAge: MAX_AGE, seenAt: SEEN_AT, from: 560, seen: seen.slice(560, 800), age: age.slice(560, 800), mem: mem.slice(560, 800),
    cap: CAP, agents: AGENTS, targets: TARGETS, window: WINDOW, counts, asked, windows,
  });
});

part('ac6', async () => {
  const CAP = 32, STEPS_A_PICK = 30;
  const w = boxWorld(LEVEL);
  const g = await levelGraph(w);
  const lk = lookup(g);
  const ps = players(g, lk);
  const picks = (use: Use, what: string) => {
    const evidence = temp();
    const bin = binOf('show');
    const world = worldHandle(bin, evidence, w);
    const asks = ps.map((p) => askAt(p, world, MAX_COST));
    const writes = pickWrites(asks.length);
    const program = pickProgram(asks, g.bytes.length, moduleOf(use), offsets(writes));
    const steps = STEPS_A_PICK * asks.length;
    const r = runLogic(bin, evidence, showDoc(evidence, what, w, { spawner: { program, writes, links: [linkOf(use)], cap: CAP, assets: [g.bytes] } }), steps, what);
    const last = (n: string): number[] => column(r, `spawner.${n}`)[steps - 1]!;
    const index = last('index'), reason = last('reason'), point = last('point');
    return asks.map((_, i) => ({ index: index[i]!, reason: reason[i]!, point: point.slice(3 * i, 3 * i + 3) as V3 }));
  };
  const got = picks('pick', 'spawn picks');
  const plant = picks('unseen', 'spawn picks, planted');
  const want = ps.map((p) => reference(lk, p, MAX_COST));
  const visible = (i: number, pt: V3) => !blocked(LEVEL, lifted(ps[i]!, EYE_HEIGHT), lifted(pt, LIFT));
  const candidates = (i: number) => {
    const p = ps[i]!;
    const d = lk.costs(lk.nodeAt(p));
    return Array.from({ length: RING.count }, (_, c) => {
      const q = ringPoint(p, c);
      const n = lk.nodeAt(q);
      const why = n < 0 ? 'off' : d[n]! > MAX_COST ? 'far' : !blocked(LEVEL, lifted(p, EYE_HEIGHT), lifted(q, LIFT)) ? 'seen' : 'ok';
      return { c, point: q, why, cost: n < 0 ? null : d[n]! };
    });
  };
  const plantedAt = plant.findIndex((x, i) => x.index !== want[i]!.index && x.index >= 0 && visible(i, x.point));
  const chosen = got.findIndex((x, i) => x.index >= 0 && plant[i]!.index === x.index);
  const noneAt = got.findIndex((x) => x.index < 0);
  const shown = [noneAt, chosen, plantedAt].filter((i, k, a) => i >= 0 && a.indexOf(i) === k);
  save('ac6', {
    solids: LEVEL, cell: lk.cell, nodes: g.nodes.map((n) => (n.cell ? [n.cell[0], n.cell[1], n.floor] : null)).filter(Boolean),
    ring: RING, maxCost: MAX_COST, away: AWAY, eyeHeight: EYE_HEIGHT, lift: LIFT,
    players: ps, got, plant, want: want.map((x) => ({ index: x.index, reason: x.reason, point: x.point })),
    equal: got.filter((x, i) => x.index === want[i]!.index && x.reason === want[i]!.reason).length,
    plantDiffer: plant.map((x, i) => (x.index !== want[i]!.index ? i : -1)).filter((i) => i >= 0),
    plantVisible: plant.map((x, i) => (x.index >= 0 && x.index !== want[i]!.index && visible(i, x.point) ? i : -1)).filter((i) => i >= 0),
    shown: shown.map((i) => ({ seed: i, candidates: candidates(i) })), reasons: FILTER,
  });
});

part('ac7', () => {
  const AGENTS = 8, SLOTS = 3, STEPS = 3600, ANY = -1, RELEASE = -2;
  const shuffled = <T,>(xs: T[], seed: number): T[] => {
    const next = rng(seed);
    const o = [...xs];
    for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [o[i], o[j]] = [o[j]!, o[i]!]; }
    return o;
  };
  const seededAsks = (): ClaimAsk[][] => {
    const next = rng(1805);
    return Array.from({ length: STEPS }, () => {
      const asks: ClaimAsk[] = [];
      for (let a = 0; a < AGENTS; a++) {
        const r = next();
        if (r < 0.08) asks.push({ agent: a, slot: Math.floor(next() * (SLOTS + 1)) - 1 });
        else if (r < 0.12) asks.push({ agent: a, slot: RELEASE });
      }
      return asks;
    });
  };
  const held = (use: Use, steps: ClaimAsk[][], alive: { step: number; agent: number; value: number }[], what: string): number[][] => {
    const writes = claimWrites(AGENTS);
    const program = claimProgram({ agents: AGENTS, slots: SLOTS, steps, alive }, moduleOf(use), offsets(writes));
    return series(bakeOne(piece({ claims: { program, writes, links: [linkOf(use)] } }, behave().assets), steps.length, what), 'claims.held');
  };
  const asks = Array.from({ length: AGENTS }, (_, agent) => ({ agent, slot: ANY }));
  const orders = [asks, shuffled(asks, 7), shuffled(asks, 11)];
  const once = orders.map((o, i) => ({ order: o.map((a) => a.agent), held: held('claim', [o], [], `order ${i}`)[0]!, plant: held('read', [o], [], `planted order ${i}`)[0]! }));
  const fall: ClaimAsk[][] = Array.from({ length: 510 }, (_, k) => (k === 10 ? [{ agent: 5, slot: 2 }] : []));
  const after = held('claim', fall, [{ step: 500, agent: 5, value: 0 }], 'a holder that falls');
  const s = seededAsks();
  const a = held('claim', s.map((x, k) => shuffled(x, 100 + k)), [], 'seeded, order a');
  const b = held('claim', s.map((x, k) => shuffled(x, 9000 + k)), [], 'seeded, order b');
  const pa = held('read', s.map((x, k) => shuffled(x, 100 + k)), [], 'planted, order a');
  const pb = held('read', s.map((x, k) => shuffled(x, 9000 + k)), [], 'planted, order b');
  const differ = (x: number[][], y: number[][]) => x.flatMap((row, k) => (JSON.stringify(row) !== JSON.stringify(y[k]) ? [k] : []));
  const doubled = (rows: number[][]) => rows.filter((row) => [0, 1, 2].some((sl) => row.filter((v) => v === sl).length > 1)).length;
  const first = differ(pa, pb)[0] ?? -1;
  const from = Math.max(0, first - 20);
  save('ac7', {
    agents: AGENTS, slots: SLOTS, steps: STEPS, once, fall: after.slice(490, 510), fallFrom: 490,
    order: { differ: differ(a, b).length, doubled: doubled(a) + doubled(b) },
    plant: { differ: differ(pa, pb).length, first, from, a: pa.slice(from, from + 60), b: pb.slice(from, from + 60), ra: a.slice(from, from + 60), asks: s.slice(from, from + 60), doubled: doubled(pa) + doubled(pb) },
  });
});

part('ac8', () => {
  const RUNS = 20, SEED = 1805, FIRE_AT = 10, AGREE_STEPS = 60;
  const firePiece = (walled: boolean): JsonObject => {
    const t = fireTree();
    const writes = treeWrites(1, { pos: { type: 'vec3' }, facing: { type: 'vec3' }, targets: { type: 'vec3' }, target: { type: 'i32' } });
    const f64s = (xs: number[]): Buffer => { const b = Buffer.alloc(8 * xs.length); xs.forEach((x, i) => b.writeDoubleLE(x, 8 * i)); return b; };
    const program = treeProgram({
      agents: 1, rate: 60, treeLength: t.bytes.length, events: [{ step: FIRE_AT, flag: 0, value: 1 }], hashedFlags: 0, answers: Array<number>(32).fill(ANSWER.running),
      constants: { pos: f64s([0, 1, 0]), facing: f64s([1, 0, 0]), targets: f64s([8, 1, 0]), target: Buffer.alloc(4) },
    }, moduleOf('tree'), offsets(writes));
    const decl = { trees: [{ asset: 0, state: STATE_AT }], sense: { shapes: 1, agents: 'pos', facing: 'facing', targets: 'targets', sight: { radius: 10, lose_radius: 12, half_angle: 45 }, max_age: 180 }, chosen: { leaf: 'leaf', target: 'target' } };
    return piece({ gunner: { program, writes, links: [behave().links.tree], assets: [t.bytes, shapesBytes(walled ? [WALL] : [])], extra: { behave: decl } } }, behave().assets);
  };
  const rule = (p: JsonObject, steps: number, name: string, params: JsonObject, item: string) => { const r = judgeRule(p, steps, name, params, item); return { verdict: r.verdict, fails: r.fails, runs: r.raw['runs'] ?? null }; };
  save('ac8', {
    dead: { nodes: reachTreeA(true).nodes, rule: rule(reachPieceA(true), REACH_STEPS_A, 'behave.reach', { runs: RUNS, seed: SEED }, REACH_ITEM) },
    live: { nodes: reachTreeA(false).nodes, rule: rule(reachPieceA(false), REACH_STEPS_A, 'behave.reach', { runs: RUNS, seed: SEED }, REACH_ITEM) },
    deadNode: DEAD_GUARD_NODE_A, deadChild: DEAD_GUARD_CHILD, fireNode: FIRE_NODE, fireAt: FIRE_AT, wall: WALL, agent: [0, 1, 0], target: [8, 1, 0], fireTree: fireTree().nodes,
    walled: rule(firePiece(true), AGREE_STEPS, 'sense.agree', {}, 'gunner'),
    open: rule(firePiece(false), AGREE_STEPS, 'sense.agree', {}, 'gunner'),
  });
});
