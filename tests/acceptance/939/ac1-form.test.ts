import { describe, expect, it } from 'vitest';
import { legalSpec, lockPlay, openHub, reachSpec, type CheckResult } from '../556/helpers.ts';
import { IFACE, LEVEL_BYTES, LEVEL_ID, LEVEL_LAYOUT, OTHER_LEVEL_ID, ROUTE, ROUTE_RATE, ROUTE_STEPS, SEED, FORM, LEVEL, levelBytes, malformedLevels, sidePlay } from './fixtures.ts';
import { AC, TIMEOUT, assetBytes, firstPartyPacks, logicBin, none, prebuild, some, within, word } from './helpers.ts';
import { DEFAULT_CLIMB, DEFAULT_FEEL, playSide } from './rules.ts';
import {
  GATE_PLANT, NAMES_FORM, REQUIREMENT, feelInput, feelSpec, keep, keepSide, namesBot, planted, played, playtestSpec, refusedBeforeAnyRun, routeInput, runCheck, shown, since,
  stage, stepped, type Obj, type Played,
} from './stage.ts';
import { sha256 } from '../190/helpers.ts';

prebuild(() => { logicBin(); });

const NAME = 'units.pos';
function gateFailures(r: Pick<CheckResult, 'outcome' | 'testsRun' | 'failures'>, plays: readonly Played[]): string[] {
  const out: string[] = [];
  if (!r.failures.some((f) => f.message.startsWith('play.missing') && word(NAME).test(f.message))) out.push(`${NAME} names a vec3 array and the check gives no play.missing failure that names ${NAME}: ${r.outcome}, ${r.failures.map((f) => f.message).join(' | ').slice(0, 600) || 'no failure'}`);
  if (r.testsRun !== 0) out.push(`${NAME} names a vec3 array and the check counted ${r.testsRun} runs`);
  if (stepped(plays).length) out.push(`${NAME} names a vec3 array and ${stepped(plays).length} replica calls played steps`);
  return out;
}
function judgesTheGate(): void {
  const failure = (message: string) => ({ test: 'play', file: '', line: 0, stack: null, assertion: false, message });
  const stopped: Played = { piece: null, call: {}, reply: { ok: false }, replica: 0, ms: 0 };
  const ran: Played = { piece: null, call: {}, reply: { ok: true, steps: ROUTE_STEPS }, replica: 0, ms: 0 };
  none(gateFailures({ outcome: 'failed', testsRun: 0, failures: [failure(`play.missing: ${NAME}: hero.pos is 1 vec3, not a vec2 a unit`)] }, [stopped]), 'the gate\'s judge takes a play.missing that names the name before any run');
  expect(some(gateFailures({ outcome: 'passed', testsRun: 2, failures: [] }, [ran, ran]), 'runs that started on a vec3 pos'), 'the judge names the name').toMatch(/units\.pos names a vec3 array and the check counted 2 runs/);
  expect(some(gateFailures({ outcome: 'failed', testsRun: 0, failures: [failure('play.missing: turn: no array')] }, []), 'a play.missing that names another name'), 'the judge names the name').toMatch(/no play\.missing failure that names units\.pos/);
}

function instantiate(bytes: Buffer): (asset: Buffer) => number {
  const instance = new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array(bytes)), {});
  const memory = instance.exports['memory'];
  const at = instance.exports['in_at'];
  const validate = instance.exports['validate'];
  expect([memory instanceof WebAssembly.Memory, at instanceof WebAssembly.Global, typeof validate], 'the validator exports memory, in_at and validate, and imports nothing').toEqual([true, true, 'function']);
  return (asset) => {
    const view = new Uint8Array((memory as WebAssembly.Memory).buffer);
    const start = Number((at as WebAssembly.Global).value);
    expect(start + asset.length, 'the level fits the validator\'s memory at in_at').toBeLessThanOrEqual(view.length);
    view.fill(0, start, Math.min(view.length, start + 4096));
    view.set(asset, start);
    return Number((validate as (len: bigint) => bigint)(BigInt(asset.length)));
  };
}

describe(`${AC[1]} the side form is taken only with a vec2 position and the level its logic item names, and other forms' checks and bots refuse it`, () => {
  it(`${AC[1]} a side interface locks with its fields, and a brief that names no feel or climb takes the defaults: coyote 0.12 s, buffer 0.10 s, to_run 0.15 s, to_stop 0.10 s, turn 2, air 0.5 and climb 2 m/s`, async () => {
    expect([DEFAULT_FEEL, DEFAULT_CLIMB], 'the issue\'s defaults').toEqual([{ coyote: 0.12, buffer: 0.1, to_run: 0.15, to_stop: 0.1, turn: 2, air: 0.5 }, 2]);
    const full = sidePlay({ feel: { coyote: 0.2, buffer: 0.05, to_run: 0.3, to_stop: 0.2, turn: 3, air: 0.25 }, climb: 3 });
    expect(await lockPlay(full), 'a side interface that names every field locks as it is').toEqual(full);
    const bare = await lockPlay(sidePlay({ feel: null, climb: null }));
    expect([bare['side']?.['feel'], bare['side']?.['climb']], 'a brief that names no feel and no climb takes the defaults').toEqual([DEFAULT_FEEL, DEFAULT_CLIMB]);
    const part = await lockPlay(sidePlay({ feel: { coyote: 0.2, air: 1 } }));
    expect(part['side']?.['feel'], 'a brief that names two feel fields keeps them and takes the other four').toEqual({ ...DEFAULT_FEEL, coyote: 0.2, air: 1 });
  }, TIMEOUT);

  it(`${AC[1]} ${LEVEL_LAYOUT} is declared, with its validator and a malformed twin, by the first-party pack that declares ${IFACE}: the validator takes a level's rows and names the first bad byte of a malformed one`, () => {
    const { packs, assets } = firstPartyPacks();
    const home = packs.find((p) => p.interfaces[IFACE] !== undefined);
    expect(home, `a first-party pack declares ${IFACE}: ${packs.map((p) => `${p.name}@${p.version}`).join(', ')}`).toBeDefined();
    const layout = home!.layouts?.[LEVEL_LAYOUT] as Obj | undefined;
    expect(layout, `${home!.name}@${home!.version} declares the layout ${LEVEL_LAYOUT}: ${JSON.stringify(Object.keys(home!.layouts ?? {}))}`).toBeDefined();
    expect([typeof layout!['doc'] === 'string' && layout!['doc'].length > 0 && layout!['doc'].length <= 2000, Number.isInteger(layout!['max_bytes']) && layout!['max_bytes'] > 0 && layout!['max_bytes'] <= 64 * 1024 * 1024], 'it carries a doc of at most 2,000 characters and a cap of at most 64 MiB').toEqual([true, true]);
    const twins = layout!['twins'] as string[];
    expect(Array.isArray(twins) && twins.length > 0, 'it names at least one malformed twin').toBe(true);
    const validate = instantiate(assetBytes(assets, String(layout!['validator']), `${LEVEL_LAYOUT}'s validator`));
    expect([validate(LEVEL_BYTES), validate(levelBytes([])), validate(levelBytes(LEVEL.rows.slice(0, 1)))], 'the validator takes this suite\'s level, a level of no rows and a level of one row').toEqual([-1, -1, -1]);
    for (const m of malformedLevels()) expect(validate(m.bytes), `a level with ${m.name} is refused at byte ${m.offset}`).toBe(m.offset);
    for (const id of twins) expect(validate(assetBytes(assets, id, `a twin of ${LEVEL_LAYOUT}`)), `the validator refuses its twin ${id}`).toBeGreaterThanOrEqual(0);
  }, TIMEOUT);

  it(`${AC[1]} a side interface whose pos is a vec2 array is taken, and a policy bot plays its level to the exit through the move, climb and jump actions`, async () => {
    const { pool, hub, play } = await stage();
    const rule = playSide(LEVEL, FORM, ROUTE_RATE, ROUTE_STEPS, ROUTE);
    const won = rule.won.indexOf(1);
    expect([won, Math.max(...rule.y) > 4.25, rule.alive.every((a) => a === 1)], 'by the rule the route drops off the start ledge, climbs the ladder, jumps up through the top ledge and is in the exit at step 261').toEqual([261, true, true]);
    const at = keepSide(ROUTE_RATE);
    const own = await played(pool, at, ROUTE_RATE, ROUTE_STEPS, ROUTE);
    none(own.x.flatMap((x, k) => (within(x, rule.x[k]!, 1e-9) && within(own.y[k]!, rule.y[k]!, 1e-9) ? [] : [`step ${k}: (${x}, ${own.y[k]}), where the rule gives (${rule.x[k]}, ${rule.y[k]})`])), 'in this suite\'s own play of the route\'s entries the unit is where the rule puts it at every step');
    const from = pool.log.length;
    const r = await runCheck(hub, playtestSpec(routeInput(at, play)));
    expect([r.outcome, r.testsRun, r.failures.map((f) => f.message)], `the playtest of the side level passes its 2 runs: ${shown(r)}`).toEqual(['passed', 2, []]);
    const runs = since(pool, from).filter((p) => p.call['bot'] !== undefined && p.reply['ok'] === true && Number(p.reply['steps']) === ROUTE_STEPS);
    expect(runs.length, 'the policy bot\'s 2 runs played 360 steps each in a replica').toBe(2);
    for (const p of runs) {
      const reached = ((p.reply['values'] as Obj)['hero.won'] as unknown[]).findIndex((v) => Number(Array.isArray(v) ? v[0] : v) === 1);
      expect(reached, 'the policy bot\'s unit is in the exit at step 261, as the rule gives').toBe(won);
    }
  }, TIMEOUT);

  it(`${AC[1]} a side interface whose pos names a vec3 array fails the playtest and side.feel with play.missing before any run, naming the name, and a planted gate that reads the first 2 components of a vec3 lets the runs start and fails, naming the name`, async () => {
    judgesTheGate();
    const { pool, hub, play } = await stage();
    const vec3 = keep({ rate: ROUTE_RATE, pos: 'vec3' });
    const rule = playSide(LEVEL, FORM, ROUTE_RATE, ROUTE_STEPS, ROUTE);
    const own = await played(pool, vec3, ROUTE_RATE, ROUTE_STEPS, ROUTE);
    expect([own.won.indexOf(1), within(own.x[100]!, rule.x[100]!, 1e-9)], 'the piece that publishes pos as a vec3 plays the route as the vec2 one does, its first 2 components the position').toEqual([rule.won.indexOf(1), true]);
    for (const [kind, spec] of [['the playtest', playtestSpec(routeInput(vec3, play))], ['side.feel', feelSpec(feelInput(vec3, play))]] as const) {
      const from = pool.log.length;
      const r = await runCheck(hub, spec);
      none(gateFailures(r, since(pool, from)), `${kind} fails play.missing before any run, naming ${NAME}: ${shown(r)}`);
    }
    const loose = await planted(GATE_PLANT);
    const r = await runCheck(await openHub(loose), playtestSpec(routeInput(vec3, play)));
    expect(stepped(loose.log).length, `the planted gate lets the runs start: ${shown(r)}`).toBeGreaterThan(0);
    expect(some(gateFailures(r, loose.log), 'the planted gate'), 'the judge fails it, naming the name').toMatch(/units\.pos names a vec3 array/);
  }, TIMEOUT);

  it(`${AC[1]} a side interface on a game project, the walker on a side interface, and the checks and bots of other forms named on one are each refused at check, naming the form or the bot`, async () => {
    const { pool, hub, play } = await stage();
    const at = keepSide(ROUTE_RATE);
    const bot = (b: Obj): Obj => playtestSpec(routeInput(at, play, { bots: [b] }));
    const project = { ...routeInput(at, play), build: sha256('a game project\'s build') } as Obj;
    delete project['piece'];
    const cases: [string, Obj, string | null][] = [
      ['a side interface on a game project\'s build', playtestSpec(project), null],
      ['the walker on a side interface', bot({ walker: { to: ['exit'] } }), 'walker'],
      ['the kiter on a side interface', bot({ kiter: { to: ['exit'] } }), 'kiter'],
      ['the legal bot on a side interface', bot({ legal: { pick: 'seeded' } }), 'legal'],
      ['the explorer on a side interface', bot({ explorer: {} }), 'explorer'],
      ['the descender on a side interface', bot({ descender: { action: 'jump' } }), 'descender'],
      ['rules.legal on a side interface', legalSpec({ playtest: REQUIREMENT, samples: 5, unlisted: 2, seed: SEED }, routeInput(at, play)), null],
      ['grid.reach on a side interface', reachSpec({ playtest: REQUIREMENT, goals: ['exit'] }, routeInput(at, play)), null],
    ];
    const unnamed: string[] = [];
    for (const [what, spec, named] of cases) {
      const from = pool.log.length;
      const message = refusedBeforeAnyRun(await runCheck(hub, spec), since(pool, from), what);
      if (!(NAMES_FORM.test(message) || (named !== null && namesBot(message, named)))) unnamed.push(`${what}: ${message.slice(0, 300)}`);
    }
    none(unnamed, 'each refusal names the side form, or the bot');
  }, TIMEOUT);

  it(`${AC[1]} a side interface whose level's hash differs from the asset the logic item names is refused at check, naming both hashes`, async () => {
    const { pool, hub } = await stage();
    expect([LEVEL_ID === OTHER_LEVEL_ID, sha256(LEVEL_BYTES)], 'the two levels differ, and the piece\'s logic item names the first').toEqual([false, LEVEL_ID]);
    const at = keepSide(ROUTE_RATE);
    const other = await lockPlay(sidePlay({ level: OTHER_LEVEL_ID }));
    for (const [kind, spec] of [['the playtest', playtestSpec(routeInput(at, other))], ['side.feel', feelSpec(feelInput(at, other))]] as const) {
      const from = pool.log.length;
      const message = refusedBeforeAnyRun(await runCheck(hub, spec), since(pool, from), `${kind} of a side interface whose level is another asset`);
      expect([message.includes(OTHER_LEVEL_ID), message.includes(LEVEL_ID)], `${kind}'s refusal names the interface's level and the logic item's: ${message.slice(0, 400)}`).toEqual([true, true]);
    }
  }, TIMEOUT);
});
