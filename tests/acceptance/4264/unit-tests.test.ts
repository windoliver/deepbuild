import { afterAll, describe, expect, it } from 'vitest';
import { AC1, MINUTE, blocked, cargo, edited, failureOf, findings, laidOver, makeView, once, requireWindows, said, stopOwned, takeViewDown, tilde, type Ran, type Twin } from './helpers.ts';

const GOLDEN_STORE = 'a_golden_store_that_cant_be_read_or_written';
const COMPILE = ['test', '-p', 'deep-show', '--no-run'];
const GOLDEN_STORE_RUN = ['test', '-p', 'deep-show', '--bin', 'deep-show', '--', GOLDEN_STORE];

const UNIX_STORE: Twin = {
  path: 'crates/deep-show/tests/twin_4264_unix_store.rs',
  text: [
    '#[test]',
    'fn a_store_made_read_only_by_its_unix_mode() {',
    '    use std::os::unix::fs::PermissionsExt;',
    '    let read_only = std::fs::Permissions::from_mode(0o555);',
    '    assert!(read_only.readonly());',
    '}',
    '',
  ].join('\n'),
};
const SAVE = 'fn save(path: &Path, store: &Value) -> std::io::Result<()> {';
const savedAnyway = (): Twin => edited('crates/deep-show/src/kit/goldens.rs', SAVE, [
  SAVE,
  '    let _ = save_as_asked(path, store);',
  '    Ok(())',
  '}',
  '',
  'fn save_as_asked(path: &Path, store: &Value) -> std::io::Result<()> {',
].join('\n'));

const view = once(async () => makeView());
const compiled = once(async () => cargo(COMPILE, await view()));
const goldenStoreRan = once(async () => cargo(GOLDEN_STORE_RUN, await view()));

afterAll(async () => {
  await stopOwned();
  takeViewDown();
}, 5 * MINUTE);

function compiles(r: Ran): void {
  expect(r.code, `${AC1} cargo ${COMPILE.join(' ')} compiles deep-show's tests on Windows; it exited ${r.code}: ${findings(said(r)).join('; ') || tilde(said(r)).slice(-2500)}`).toBe(0);
}

function refusesAsOnUnix(r: Ran): void {
  const text = said(r);
  const runs = [...text.matchAll(new RegExp(`^test (\\S*${GOLDEN_STORE}\\S*) \\.\\.\\. (\\w+)`, 'gm'))].map(([, name, state]) => ({ name: name!, state: state! }));
  expect(runs.length, `${AC1} the golden store test (${GOLDEN_STORE}…) runs on Windows; a test compiled out, ignored or filtered away proves nothing. cargo ${GOLDEN_STORE_RUN.join(' ')} exited ${r.code}: ${findings(text).join('; ') || tilde(text).slice(-2500)}`).toBeGreaterThan(0);
  const failed = runs.filter(({ state }) => state !== 'ok');
  const told = failed.map(({ name, state }) => `${name} ${state}: ${tilde(text.split(`---- ${name} stdout ----`)[1]?.split(/\nfailures:|\n---- /)[0] ?? '').trim().slice(0, 1500)}`);
  expect(told, `${AC1} the golden store test refuses a record and a decision on Windows with a store Windows won't let it read or write: store_unreadable, then store_unwritable`).toEqual([]);
}

describe(`${AC1} On Windows, cargo test -p deep-show compiles, and the golden store test proves the same refusal there`, () => {
  it(`${AC1} on Windows, cargo test -p deep-show --no-run compiles every test target of deep-show`, async () => {
    requireWindows();
    compiles(await compiled());
  }, 160 * MINUTE);

  it(`${AC1} on Windows, the golden store test runs and passes: a store Windows won't let it read, then one it won't let it write, each refuses a record and a decision`, async () => {
    requireWindows();
    refusesAsOnUnix(await goldenStoreRan());
  }, 160 * MINUTE);

  it(`${AC1} (wrong program) a deep-show whose tests make a store read-only by its Unix mode (unix-store) doesn't compile on Windows, and the check fails naming E0433 in that test`, async () => {
    requireWindows();
    const right = await failureOf(async () => compiles(await compiled()));
    if (right) blocked(`the right program fails this criterion itself, so its wrong program proves nothing: ${right.slice(0, 400)}`);
    const at = await view();
    const wrong = await failureOf(async () => compiles(await laidOver(at, [UNIX_STORE], () => cargo(COMPILE, at))));
    expect(wrong, `${AC1} the wrong program unix-store should fail to compile on Windows, naming E0433 in twin_4264_unix_store.rs`).toMatch(/error\[E043[23]\][^;]*twin_4264_unix_store\.rs/);
  }, 60 * MINUTE);

  it(`${AC1} (wrong program) a deep-show whose golden store saves on as if written when Windows won't let it write (saved-anyway) fails the golden store test on Windows`, async () => {
    requireWindows();
    const right = await failureOf(async () => refusesAsOnUnix(await goldenStoreRan()));
    if (right) blocked(`the right program fails this criterion itself, so its wrong program proves nothing: ${right.slice(0, 400)}`);
    const at = await view();
    const wrong = await failureOf(async () => refusesAsOnUnix(await laidOver(at, [savedAnyway()], () => cargo(GOLDEN_STORE_RUN, at))));
    expect(wrong, `${AC1} the wrong program saved-anyway should fail the golden store test on Windows at its assertion on store_unwritable`).toMatch(/FAILED: [\s\S]*panicked[\s\S]*store_unwritable/);
  }, 60 * MINUTE);
});
