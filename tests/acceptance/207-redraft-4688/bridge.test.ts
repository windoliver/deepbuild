import { describe, expect, it } from 'vitest';
import {
  BRIDGE_P99_NS, DOC, FLICKS, ID, MANIFEST, PLUGIN, RUNS, STEP, Script, bench, binsOf, gearPiece, isObject, judge, midiHex, none, note, p99, prebuild,
  presented, runShow, scenario, show, timedRun, unfit, useTemp, type JsonObject, type Timed,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const ENTRIES = 300;
const FIRST = 61;
const D = DOC(2);
const arrival = (k: number): number => Math.round((FIRST + k) * STEP + STEP / 2);
const stamped = (k: number): number => Math.round((FIRST + k + 1) * STEP);

function bridged(bin: string, check: boolean): number[] {
  const s = new Script();
  const shown = s.present(D, gearPiece());
  const installed = s.add({ call: 'install', plugin: PLUGIN, manifest: MANIFEST }, 2);
  const press = s.add({ call: 'input', panel: 'p1', event: { type: 'down', pos: [440, 20], button: 'primary' } }, FLICKS / 2);
  s.add({ call: 'input', panel: 'p1', event: { type: 'up', pos: [440, 20], button: 'primary' } }, FLICKS / 2 + 1);
  const sent = Array.from({ length: ENTRIES }, (_, k) => s.add({ call: 'bridge', plugin: PLUGIN, payload: { class: 'midi@1', bytes: midiHex(note(k)) }, timings: true }, arrival(k)));
  const replies = runShow(bin, scenario(temp(), D, s.calls), `${ENTRIES} midi@1 entries from the plug-in ${PLUGIN}'s bridge into the focused piece`);
  if (check) {
    presented(replies[shown]!, 'the piece whose device control reads midi@1 from the plug-in');
    expect(replies[installed]!['installed'], `the plug-in ${PLUGIN} installs with the access word device:midi@1: ${show(replies[installed])}`).toBe(true);
    expect(typeof replies[press]!['serial'], `your press in the piece gives it focus: ${show(replies[press])}`).toBe('number');
  }
  const failures: string[] = [];
  const took = sent.map((i, k) => {
    const reply = replies[i]!;
    const timings: JsonObject = isObject(reply['timings']) ? reply['timings'] : {};
    const ns = timings['bridge_ns'];
    if (typeof ns !== 'number' || !(ns > 0)) failures.push(`entry ${k}: the reply carries no timings.bridge_ns, the time from its arrival to its delivery (${show(reply, 400)})`);
    if (check) {
      const e = reply['entry'];
      if (!isObject(e)) failures.push(`entry ${k} at ${s.atOf(i)}: not delivered: ${show(reply, 400)}`);
      else {
        if (e['control'] !== 'bridged') failures.push(`entry ${k}: delivered to ${show(e['control'])}, not bridged`);
        if (e['t'] !== stamped(k)) failures.push(`entry ${k} arrived at ${s.atOf(i)} and is stamped ${show(e['t'])}, want ${stamped(k)}, the next step`);
        if (e['writer'] !== 'plugin' || e['plugin'] !== PLUGIN || 'serial' in e) failures.push(`entry ${k}: writer ${show(e['writer'])}, plugin ${show(e['plugin'])}, serial ${show(e['serial'])}: a bridge's entry is stamped plugin, with its plug-in and no serial`);
        if (e['bytes'] !== midiHex(note(k))) failures.push(`entry ${k}: bytes ${show(e['bytes'])}, want ${midiHex(note(k))}`);
      }
      if (reply['dropped'] !== undefined) failures.push(`entry ${k}: dropped ${show(reply, 300)}`);
    }
    return typeof ns === 'number' ? ns : NaN;
  });
  none(failures, 'each bridge entry is delivered to the focused piece');
  return took;
}

describe(`#207.8482c39f a bridge's entry within 2 ms of arrival`, () => {
  it(`#207.8482c39f a bridge's entry reaches the piece within 2 ms of arrival (p99), judged on the reference Mac`, async (ctx) => {
    const bins = binsOf();
    bridged(bins.show, true);
    const b = await bench();
    const fp = b.fingerprint();
    const problem = unfit(b, fp);
    if (problem) ctx.skip(`INCONCLUSIVE: the timing is judged only on a fit reference Mac: ${problem}`);
    timedRun(b, () => bridged(bins.show, false), p99);
    const runs: Timed[] = [];
    for (let k = 0; k < RUNS; k++) runs.push(timedRun(b, () => bridged(bins.show, false), p99));
    const v = judge(b, fp, 'the p99 of the bridge entries\' time from arrival to delivery, over each run', BRIDGE_P99_NS, runs);
    expect(v.status, `${ID} ${v.shown}`).not.toBe('FAIL');
    if (v.mustPass) expect(v.status, `${ID} on a fit reference Mac with every run leaving a core or more idle, the judge reads the idle cores, not the planted load: ${v.shown}`).toBe('PASS');
    if (v.status !== 'PASS') ctx.skip(`INCONCLUSIVE ${v.shown}`);
    // deadline: one deep-show scenario checked, then a warm-up and five runs of at least half a second
  }, 600_000);
});
