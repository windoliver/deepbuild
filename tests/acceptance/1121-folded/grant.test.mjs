import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPackage, HOURS, PLATFORM, probe, sandbox, unrun } from './helpers.mjs';

const holds = (paths, folder) => paths.some((path) => path === folder || path.startsWith(`${folder}/`));

test('#1121.571f23e3 an interpreter whose install is the home folder, or holds the package, gets no install grant, while one of its own does', HOURS, async (t) => {
  if (process.platform === 'win32') return t.skip(unrun('Linux or macOS, whose sandboxes take read grants'));
  const box = sandbox(t);
  await buildPackage(box, '@deepbuild/extension-host');
  const { grants, home, hostHome } = await probe(box, 'grants');
  for (const [name, one] of Object.entries(grants)) assert.ok(one.runs > 0, `the ${name} package's conformance check started a run through the supervisor on ${PLATFORM}: ${JSON.stringify(one)}`);
  assert.ok(holds(grants.own.read, grants.own.install), `an interpreter installed at ${grants.own.install}, apart from the home folder and the package, is granted its install: the run may read ${JSON.stringify(grants.own.read)}`);
  assert.ok(!holds(grants.home.read, home), `an interpreter at ${grants.home.install}/bin/node, under the user's home folder ${home}, gets no grant of the home folder or anything in it, but the run may read ${JSON.stringify(grants.home.read)}`);
  assert.ok(!holds(grants.package.read, hostHome), `an interpreter at ${grants.package.install}/bin/node, whose install holds the installed package, gets no grant of it, but the run may read ${JSON.stringify(grants.package.read)}`);
});
