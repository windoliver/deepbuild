import { appendFileSync, cpSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { AC2, NODE, REPO, removeTemps, run, shown, tempDir } from './helpers.ts';

afterAll(removeTemps);

const GUARD = 'scripts/hub-calls-guard.mjs';
const APP = 'crates/deep-app';

interface Plant { file: string; method: string; code: string }
const PLANTS: Plant[] = [
  {
    file: `${APP}/src/answer.rs`,
    method: 'plant1846.answered',
    code: '\n#[allow(dead_code)]\npub fn plant_1846() -> Result<Value, HubError> {\n    crate::hub::call_app("plant1846.answered", json!({}))\n}\n',
  },
  {
    file: `${APP}/src/open.rs`,
    method: 'plant1846.opened',
    code: '\n#[allow(dead_code)]\nfn plant_1846() -> Result<serde_json::Value, crate::hub::HubError> {\n    let mut hub = crate::hub::HubClient::app()?;\n    hub.call("plant1846.opened", serde_json::json!({ "after": 0 }))\n}\n',
  },
];

function copyOfApp(): string {
  const root = tempDir('hc1846-');
  cpSync(join(REPO, APP), join(root, APP), { recursive: true, filter: (src) => !src.includes('/target/') });
  cpSync(join(REPO, 'packages/hub/src'), join(root, 'packages/hub/src'), { recursive: true });
  return root;
}

function guardIsThere(): void {
  expect(existsSync(join(REPO, GUARD)), `${AC2} no check at ${GUARD}: nothing reads the hub methods the app's code calls and fails one missing from NEEDS`).toBe(true);
}

const guard = (root: string) => run(NODE, [join(REPO, GUARD), '--root', root], { env: process.env, cwd: REPO, timeoutMs: 120_000 });

describe(`${AC2} the check that the app's hub calls are all in NEEDS`, () => {
  it(`${AC2} the check runs in the lint lane and passes a copy of the app's code as it is`, async () => {
    guardIsThere();
    const lanes = (await import(pathToFileURL(join(REPO, 'scripts/lanes.mjs')).href)) as { checks: { name: string; commands: string[][] }[] };
    const lint = lanes.checks.find((c) => c.name === 'lint');
    expect(lint?.commands.some((command) => command.includes(GUARD)), `${AC2} the lint lane in scripts/lanes.mjs runs ${GUARD}`).toBe(true);
    const ran = await guard(copyOfApp());
    expect(ran.code === 0 && !ran.timedOut, `${AC2} ${GUARD} --root <a copy of the app's code with no plant> exits 0: every method the app calls is in NEEDS\n${shown(ran)}`).toBe(true);
  }, 300_000);

  for (const plant of PLANTS) {
    it(`${AC2} a planted call to ${plant.method}, not in NEEDS, in ${plant.file} fails the check, naming the method and the file`, async () => {
      guardIsThere();
      const root = copyOfApp();
      const target = join(root, plant.file);
      expect(readFileSync(target, 'utf8').includes(plant.method), `the copy holds no ${plant.method} before the plant`).toBe(false);
      appendFileSync(target, plant.code);
      const ran = await guard(root);
      const output = `${ran.stdout}\n${ran.stderr}`;
      expect(ran.code !== 0 && ran.code !== null && !ran.timedOut, `${AC2} ${GUARD} must fail the planted copy, whose ${plant.file} calls ${plant.method}, a method not in NEEDS\n${shown(ran)}`).toBe(true);
      expect(output.includes(plant.method), `${AC2} the failure names the method ${plant.method}\n${shown(ran)}`).toBe(true);
      expect(output.includes(plant.file), `${AC2} the failure names the file ${plant.file}\n${shown(ran)}`).toBe(true);
    }, 300_000);
  }
});
