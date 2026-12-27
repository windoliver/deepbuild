import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, none, useFileTemp, useShow } from '../172/helpers.ts';
import base from './base-hashes.json' with { type: 'json' };
import { hashFailures, heldAt } from './judge.ts';
import { AC, STEPS, exportPage, inChrome, seekOnFreshPage } from './pages.ts';
import { PAGES, gears } from './program.ts';

const THERE_BACK_AND_ON = [900, 130, 131, 520];
const EVERY_STEP = Array.from({ length: STEPS }, (_, k) => k + 1);

const show = useShow([FULL]);
const temp = useFileTemp();

describe(`${AC[2]} every step hash stays as the commit before the fix gives it`, () => {
  it.each([['640 KiB', PAGES.small], ['16 MiB', PAGES.large]] as const)(`${AC[2]} the page whose program declares %s holds the base's hash and state at every step, and at steps sought back and on again`, async (size, declared) => {
    const what = `the page with ${size}`;
    const page = exportPage(show(FULL), gears(declared), temp(), what);
    const { shown } = await inChrome((chrome) => seekOnFreshPage(chrome, page.out, [...THERE_BACK_AND_ON, ...EVERY_STEP], what));
    const sought = shown.slice(0, THERE_BACK_AND_ON.length), walk = shown.slice(THERE_BACK_AND_ON.length);
    none(hashFailures(what, walk, base), 'against the base');
    none(sought.flatMap((s) => (heldAt(s) === heldAt(walk[s.step - 1]!) ? [] : [`sought at step ${s.step}, ${what} holds ${heldAt(s)}, and ${heldAt(walk[s.step - 1]!)} on the walk`])), 'a seek back and on again');
    none(walk.flatMap((s, k) => (s.hash === page.app[k] ? [] : [`step ${s.step}: ${what} hashes to ${s.hash}, the app to ${page.app[k]}`])), 'against the app');
  }, TIMEOUT);

  it(`${AC[2]} a page whose program differs in one byte of its state is caught`, async () => {
    const page = exportPage(show(FULL), gears(PAGES.small, 2), temp(), 'the page with a changed byte');
    const { shown } = await inChrome((chrome) => seekOnFreshPage(chrome, page.out, EVERY_STEP, 'the page with a changed byte'));
    expect(hashFailures('the page with a changed byte', shown, base).length, 'every named step and the digest fail').toBe(Object.keys(base.at).length + 1);
  }, TIMEOUT);
});
