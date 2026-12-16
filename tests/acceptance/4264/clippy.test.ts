import { afterAll, describe, expect, it } from 'vitest';
import { AC2, MAC_ONLY_CALLER, MINUTE, blocked, cargo, failureOf, findings, inconclusive, laidOver, linuxClippy, makeView, once, requireWindows, said, stopOwned, takeViewDown, tilde, type Ran } from './helpers.ts';

const CLIPPY = ['clippy', '-p', 'deep-show', '--all-targets', '--', '-D', 'warnings'];
const NEVER_USED = /read_by_the_mac_only[^;]*never used|never used[^;]*read_by_the_mac_only/;

const view = once(async () => makeView());
const windows = once(async () => cargo(CLIPPY, await view()));
const linux = once(linuxClippy);

afterAll(async () => {
  await stopOwned();
  takeViewDown();
}, 5 * MINUTE);

function passes(r: Ran, where: string): void {
  expect(r.code, `${AC2} cargo clippy -p deep-show --all-targets -- -D warnings passes ${where}; it exited ${r.code}: ${findings(said(r)).join('; ') || tilde(said(r)).slice(-2500)}`).toBe(0);
}

describe(`${AC2} cargo clippy -p deep-show --all-targets -- -D warnings passes on Windows and on Linux`, () => {
  it(`${AC2} on Windows, cargo clippy -p deep-show --all-targets -- -D warnings passes`, async () => {
    requireWindows();
    passes(await windows(), 'on Windows');
  }, 160 * MINUTE);

  it(`${AC2} on Linux, in the headless build's builder container, cargo clippy -p deep-show --all-targets -- -D warnings passes`, async () => {
    const { builder, right } = await linux();
    passes(right, `on Linux, in ${builder}`);
  }, 160 * MINUTE);

  it(`${AC2} (wrong program) on Windows, a deep-show with a function only macOS code calls (mac-only-caller) fails clippy, naming the function never used`, async () => {
    requireWindows();
    const right = await failureOf(async () => passes(await windows(), 'on Windows'));
    if (right) blocked(`the right program fails this criterion itself, so its wrong program proves nothing: ${right.slice(0, 400)}`);
    const at = await view();
    const wrong = await failureOf(async () => passes(await laidOver(at, [MAC_ONLY_CALLER], () => cargo(CLIPPY, at)), 'on Windows'));
    expect(wrong, `${AC2} the wrong program mac-only-caller should fail clippy on Windows, naming read_by_the_mac_only never used`).toMatch(NEVER_USED);
  }, 60 * MINUTE);

  it(`${AC2} (wrong program) on Linux, a deep-show with a function only macOS code calls (mac-only-caller) fails clippy in the builder container, naming the function never used`, async () => {
    const { builder, right, twin } = await linux();
    const passed = await failureOf(async () => passes(right, `on Linux, in ${builder}`));
    if (passed) blocked(`the right program fails this criterion itself, so its wrong program proves nothing: ${passed.slice(0, 400)}`);
    const wrong = await failureOf(async () => passes(twin ?? inconclusive(`the wrong program's clippy never ran in ${builder}`), `on Linux, in ${builder}`));
    expect(wrong, `${AC2} the wrong program mac-only-caller should fail clippy on Linux, naming read_by_the_mac_only never used`).toMatch(NEVER_USED);
  }, 30 * MINUTE);
});
