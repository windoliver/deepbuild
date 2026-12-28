import { describe, expect, it } from 'vitest';
import { ABOUT, TIMEOUT, WEB_RUNNER, blocked, inChrome, logicBin, obj, onHost, onLinux, prebuild, show, str, type Bake } from '../190/helpers.ts';
import { bakeLife, bakeScene, baked, column, firstStepThatDiffers, lifePiece, stepLines, type Scene, type Use } from './helpers.ts';
import { WEIGHTS, gameHourStep, weightsLevel } from './levels.ts';

prebuild(() => { logicBin(); });

const RATE = 60;
const TWO_DAYS = gameHourStep(48, RATE);
const scene = (use: Use): Scene => ({ level: weightsLevel(), rate: RATE, use });

function choiceVerdict(choices: number[]): string {
  const [a, b] = choices;
  if (a === b) return `FAIL: units 0 and 1 both choose offer ${a}, though unit 0 weights rest 2 and play 1 and unit 1 the reverse`;
  if (a !== WEIGHTS.bed || b !== WEIGHTS.toy) return `FAIL: unit 0 chooses offer ${a} and unit 1 offer ${b}, not the bed (${WEIGHTS.bed}) and the toy (${WEIGHTS.toy})`;
  return 'PASS';
}
function moodMisses(b: Bake): string[] {
  const out: string[] = [];
  column(b, 'mood').forEach((row, k) => row.forEach((m, u) => {
    if (!Number.isFinite(m) || Math.abs(m) > WEIGHTS.amplitude) out.push(`unit ${u} step ${k}: mood ${m} outside ±${WEIGHTS.amplitude}`);
  }));
  return out;
}
const moodLines = (b: Bake): string[] => column(b, 'mood').map((row, k) => `${k} ${row.map((m) => Buffer.from(new Float64Array([m]).buffer).toString('hex')).join(' ')}`);

describe('#6005.be638266 a temperament\'s weights decide the choice, a library that drops them fails, and mood stays within its amplitude with the same bits on every host', () => {
  it('#6005.be638266 two units at rest 50 and play 50, one weighting rest 2 and play 1 and the other the reverse, choose the bed and the toy', () => {
    const b = bakeScene(scene('ref'), 1, ['choice'], 'two temperaments on life.ref');
    expect(choiceVerdict(column(b, 'choice')[0]!), 'unit 0 chooses the bed and unit 1 the toy').toBe('PASS');
  }, TIMEOUT);

  it('#6005.be638266 a planted library that drops the weights sends both to the lower offer and fails, naming both units', () => {
    const b = bakeScene(scene('weights'), 1, ['choice'], 'two temperaments on the planted library');
    const choices = column(b, 'choice')[0]!;
    expect(choices, 'both go to the lower offer, the bed').toEqual([WEIGHTS.bed, WEIGHTS.bed]);
    expect(choiceVerdict(choices), 'the comparison that passes life.ref fails it, naming both units').toBe(`FAIL: units 0 and 1 both choose offer ${WEIGHTS.bed}, though unit 0 weights rest 2 and play 1 and unit 1 the reverse`);
  }, TIMEOUT);

  it('#6005.be638266 with amplitude 0.2 every unit\'s mood over 2 game days stays within ±0.2 and is the same bits on macOS arm64, Linux x86_64 and headless Chrome', async () => {
    const p = lifePiece(scene('ref'));
    const call = bakeLife(p, TWO_DAYS, ['ret', 'mood']);
    const here = onHost([ABOUT, call, WEB_RUNNER, { call: 'web_plan', piece: p, track: [], steps: TWO_DAYS }]);
    const mine = baked(here[1], TWO_DAYS, 'moods on this machine');
    expect(moodMisses(mine), 'every mood at every step lies within ±0.2').toEqual([]);
    expect(column(mine, 'mood').some((row) => row.some((m) => m !== 0)), 'the mood moves: it is not 0 at every step').toBe(true);

    expect(here[3]!['ok'], `web_plan gives the piece's request: ${show(here[3])}`).toBe(true);
    const chrome = await inChrome(str(here[2]!['source'], 'web_runner.source'), [here[3]!['request']!]);
    expect(chrome.userAgent, 'the page ran in headless Chrome').toMatch(/HeadlessChrome|Chrome/);
    const web = baked(obj(chrome.replies[0], 'moods in Chrome'), TWO_DAYS, 'moods in headless Chrome', true);
    expect(firstStepThatDiffers(moodLines(mine), moodLines(web)), 'headless Chrome\'s moods are this machine\'s bits at every step').toBeNull();
    expect(firstStepThatDiffers(stepLines(mine), stepLines(web)), 'and its step hashes are this machine\'s').toBeNull();

    const there = onLinux([ABOUT, call]);
    expect([there[0]!['os'], there[0]!['arch']], 'the container\'s deep-logic runs on Linux x86_64').toEqual(['linux', 'x86_64']);
    const linux = baked(there[1], TWO_DAYS, 'moods on Linux x86_64');
    expect(firstStepThatDiffers(moodLines(mine), moodLines(linux)), 'Linux x86_64\'s moods are this machine\'s bits at every step').toBeNull();
    expect(firstStepThatDiffers(stepLines(mine), stepLines(linux)), 'and its step hashes are this machine\'s').toBeNull();

    if (here[0]!['os'] !== 'macos' || here[0]!['arch'] !== 'aarch64') blocked(`the criterion's macOS arm64 host hasn't run: this machine is ${String(here[0]!['os'])}/${String(here[0]!['arch'])}`);
  }, TIMEOUT);
});
