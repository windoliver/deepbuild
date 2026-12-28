import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { inspect, startHub as startInspected, type Home, type Hub, type Inspector } from '../2652/helpers.ts';
import { REPO, allEvents, answer, control, makeWorld, replyText, settle, shown, startHub, trustRepo, type Line } from '../322/helpers.ts';
import { AUTH, DONE, R1, R1_CHECK, R1_TEST_NAME, UNDONE, begin, draftOf, lockOf, openedTask, stopNow, unsettled, type Shop } from '../322-redraft-a/world.ts';

export const TEST_MS = 600_000;
const WAIT_MS = 120_000;

function built(): void {
  const missing = ['packages/cli/dist/main.js', ...['deep-hook', 'deep-show', 'deep-evidence', 'deep-js-list'].map((name) => `target/debug/${name}`)].filter((path) => !existsSync(join(REPO, path)));
  if (missing.length) throw Error(`BLOCKED: the hub's world needs ${missing.join(', ')}, not built in this checkout`);
}

export async function openInspected(home: Home): Promise<{ hub: Hub; inspector: Inspector }> {
  built();
  const hub = await startInspected(home, { inspect: true });
  return { hub, inspector: await inspect(hub.stderr().match(/ws:\/\/\S+/g)!.at(-1)!) };
}

const HELD = '(() => { const { heapUsed, external } = process.memoryUsage(); return heapUsed + external; })()';
export async function retainedHeap(inspector: Inspector): Promise<number> {
  const readings: number[] = [];
  while (readings.length < 3) {
    let bytes = 0;
    for (const thread of inspector.threads().keys()) {
      await inspector.collect(thread);
      bytes += (await inspector.evaluate(HELD, thread)) as number;
    }
    readings.push(bytes);
  }
  return Math.min(...readings);
}

const SPEC_FILE = '.deepbuild/done.yaml';
const UNAPPROVED = 'lint';
const R1_TEST = '.deepbuild/checks/says-rejects.test.js';
const PRINT = 'tests/print.js';

export interface Printed { stderr: string; stdout: string }
const LINE = 32;
const lines = (check: string, stream: string, characters: number): string =>
  Array.from({ length: Math.ceil(characters / LINE) }, (_, n) => `${`${check} ${stream} ${n}`.padEnd(LINE - 1, '.')}\n`).join('').slice(0, characters);
const printing = (check: string, stderr: number, stdout: number): [string, Printed] => [check, { stderr: lines(check, 'stderr', stderr), stdout: lines(check, 'stdout', stdout) }];
export const PRINTED = new Map([printing('prints-100', 40, 60), printing('prints-2000', 0, 2_000), printing('prints-2001', 0, 2_001), printing('prints-8mb', 2_010, 7_997_990)]);

const checks = [...PRINTED.keys()];
const SPEC = ['claims:', '  done:', `    checks: [${[UNAPPROVED, ...checks].join(', ')}]`, 'checks:', `  ${UNAPPROVED}: { type: command, run: "node -e 0" }`, ...checks.map((check) => `  ${check}: { type: command, run: "node ${PRINT} ${check}" }`), ''].join('\n');
const FILES: Record<string, string> = {
  [PRINT]: `const { readFileSync } = require('node:fs');\nif (require('../${AUTH}').rejectsExpired) {\n  process.exitCode = 1;\n  for (const stream of ['stderr', 'stdout']) process[stream].write(readFileSync(\`tests/printed/\${process.argv[2]}.\${stream}\`));\n}\n`,
  [R1_CHECK]: `#!/bin/sh\nnode --test ${R1_TEST}\n`,
  [R1_TEST]: `const test = require('node:test');\nconst assert = require('node:assert');\nconst auth = require('../../${AUTH}');\ntest('${R1_TEST_NAME}', () => {\n  assert.strictEqual(auth.rejectsExpired, true);\n});\n`,
  ...Object.fromEntries([...PRINTED].flatMap(([check, { stderr, stdout }]) => [[`tests/printed/${check}.stderr`, stderr], [`tests/printed/${check}.stdout`, stdout]])),
};

async function approveSpec({ w, hub }: Shop): Promise<void> {
  const words = `stop checking ${UNAPPROVED} in ${basename(w.repo)}`;
  const said = await control(hub, 'box.say', { words, repo: w.repo }, WAIT_MS).catch((error: unknown): Line => { throw unsettled(`the box must take "${words}": ${String(error)}`); });
  const card = (await allEvents(hub)).find((e) => e.kind === 'ask.created' && `ask:${e.id}` === said.ask);
  if (!card) throw Error(`BLOCKED: the box must answer "${words}" with a proposed change's ask: ${JSON.stringify(said)}`);
  const answered = await answer(w, card, 'apply');
  if (answered.code !== 0) throw Error(`BLOCKED: the approval of "${words}" must be taken: ${shown(answered)}`);
  const listed = (): string => /checks: \[([^\]]*)\]/.exec(readFileSync(join(w.repo, SPEC_FILE), 'utf8'))?.[1]?.replaceAll(' ', '') ?? '';
  await settle(hub, () => listed() === checks.join(), WAIT_MS);
  if (listed() !== checks.join()) throw unsettled(`the approved spec must list ${checks.join()}: it lists ${listed()}; hub ${hub.stderr().slice(-600)}`);
}

export async function sendBackOnFailedPrints(plant?: string): Promise<string> {
  built();
  const w = makeWorld({ drafts: [draftOf([R1()])], spec: SPEC, files: FILES });
  await trustRepo(w);
  const shop = { w, hub: await startHub(w, { plant }) };
  await approveSpec(shop);
  const s = await begin(shop);
  const task = await openedTask(shop, s);
  await lockOf(shop, task);
  await s.edit(AUTH, UNDONE, DONE);
  await settle(shop.hub, (events) => events.some((e) => e.kind === 'tool.after' && e.session === s.id && e.data.kind === 'edit'), WAIT_MS);
  const { reply } = await stopNow(shop, s, task);
  const text = replyText(reply);
  const unnamed = checks.filter((check) => !text.includes(check));
  if (unnamed.length) throw unsettled(`the stop's reply must send the claim back on every check that failed, and leaves out ${unnamed.join(', ')}: ${shown(reply)}`);
  return text;
}
