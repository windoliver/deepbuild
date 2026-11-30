import assert from 'node:assert/strict';
import { readdirSync, statSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { BINARY, scene as builtScene } from '../3588-redraft-3549/helpers.mjs';

export { BINARY, BOUND_MIN, dump, EXIT_MS, LET_GO_MS, letGo, passedCount, pause, PLANTED, PRINTS, record, runScene, sandbox, SCENE, stateLines, summary, throttleLog, throttleTable, TIMED, UNTIMED, until, waiting } from '../3588-redraft-3549/helpers.mjs';

const SOURCE = join('crates', BINARY, 'src', 'main.rs');

function newestBuiltMs(cwd) {
  const target = join(cwd, 'target');
  return Math.max(...readdirSync(target, { recursive: true }).map((path) => statSync(join(target, path)).mtimeMs));
}

function touchSourceAfterItsBuild(cwd) {
  const built = newestBuiltMs(cwd);
  const after = new Date(Math.floor(built) + 2);
  utimesSync(join(cwd, SOURCE), after, after);
  assert.ok(statSync(join(cwd, SOURCE)).mtimeMs > built, `${SOURCE} couldn't be made newer than the fixture's build of ${BINARY}, so the run would find it built and take no build grant of its own`);
}

export function scene(box, options) {
  const fx = builtScene(box, options);
  touchSourceAfterItsBuild(fx.cwd);
  return fx;
}
