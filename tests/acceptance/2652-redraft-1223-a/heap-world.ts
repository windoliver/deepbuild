import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLI, REPO, commandCheck, coreThread, inspect, keepRuns, makeHome, retainedIn, snapshot, startHub, type Home, type Hub, type Inspector, type Retained } from '../2652/helpers.ts';

export const TEST_MS = 600_000;

export function built(): void {
  const missing = [CLI, ...['deep-hook', 'deep-show', 'deep-evidence', 'deep-js-list'].map((name) => join(REPO, 'target/debug', name))].filter((path) => !existsSync(path));
  if (missing.length) throw Error(`BLOCKED: the hub's world needs ${missing.map((path) => path.slice(REPO.length)).join(', ')}, not built in this checkout`);
}

export interface Inspected { hub: Hub; inspector: Inspector }
export async function startInspected(home: Home): Promise<Inspected> {
  const hub = await startHub(home, { inspect: true });
  const running = hub.stderr().match(/ws:\/\/\S+/g)!.at(-1)!;
  return { hub, inspector: await inspect(running) };
}

const LINE = 40;
const PRINT = `const [, , characters, exit] = process.argv;
const line = (n) => \`\${String(n).padStart(8, '0')} this check prints this line\`.padEnd(${LINE - 1}, '.') + '\\n';
process.stdout.write(Array.from({ length: Number(characters) / ${LINE} }, (_, n) => line(n)).join(''));
process.exitCode = Number(exit);
`;

export interface Printer extends Inspected { print(characters: number, exit: number): Promise<void> }
export async function openPrinter(): Promise<Printer> {
  built();
  const home = makeHome();
  const checkout = join(home.tmp, 'checkout');
  mkdirSync(checkout);
  writeFileSync(join(checkout, 'print.mjs'), PRINT);
  const inspected = await startInspected(home);
  const print = async (characters: number, exit: number): Promise<void> => {
    const { finished } = await commandCheck(inspected.hub, checkout, `node print.mjs ${characters} ${exit}`);
    const outcome = exit === 0 ? 'passed' : 'failed';
    if (finished.data.outcome !== outcome) throw Error(`BLOCKED: the check that prints ${characters} characters must end ${outcome}: ${JSON.stringify(finished.data)}`);
  };
  return { ...inspected, print };
}

const KEPT_CHECK = 'unit';
export async function recordsMapOnStart(runs: number, paths: readonly string[]): Promise<Retained> {
  built();
  const home = makeHome();
  const kept = await keepRuns(home.root, KEPT_CHECK, runs, paths);
  const { inspector } = await startInspected(home);
  const file = join(home.tmp, 'core.heapsnapshot');
  await snapshot(inspector, await coreThread(inspector), file);
  inspector.close();
  const map = retainedIn(file, 'GateRunner', 'records');
  const held = kept.filter((run) => map.strings.has(run)).length;
  if (map.constructorCount !== 1 || held !== runs) throw Error(`BLOCKED: the gate runner's map of runs must hold the ${runs} kept runs to be read: ${map.constructorCount} gate runners, ${map.target}, ${held} of them held`);
  return map;
}
