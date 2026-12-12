import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { assemble, type Program } from '../213/helpers.ts';
import {
  REPO, SIZE, answerTo, imageModel, install, message, modelPackage, openFixture, openWorld, pictureFor, promptOf, sha256, show,
  type Fixture, type Json, type World,
} from '../1446/jobs/helpers.ts';
import { control } from '../325/helpers.ts';

export { REPO, message, show, type Json };

export const AC1 = 'AC1 #1447.7ab57628';
export const TIMEOUT = 3_600_000;
export const STEP_RATE = 60;
export const STEP_NS = 1e9 / STEP_RATE;
export const ANSWER_MS = 2000;
export const ASK_EVERY = 10;
export const MODEL = 'lantern-painter';
export const PLANT = 'live-ask-waits';

const TEMPLATE = 'lantern';
const ITEM = 'lanterns';
const PROMPT = 'a paper lantern numbered {n} drifting over a night canal';
const SERVICES_AT = 65_536;
const WRITES_AT = 4096;
const REQUEST_BYTES = 72;
const RESULT_AT = SERVICES_AT + 8 + REQUEST_BYTES + 8;
const FALLBACK = pictureFor('the lantern fallback', 0, SIZE, SIZE);
const FALLBACK_SHA = sha256(FALLBACK);

export const after = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

function lanternProgram(run: number, asking: boolean): Program {
  return assemble(`lanterns_${run}_${asking ? 'asking' : 'quiet'}`, `
(module
  (memory (export "memory") 2 2)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "services_at") i32 (i32.const ${SERVICES_AT}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (i32.store (i32.const ${WRITES_AT}) (i32.load (i32.const ${RESULT_AT})))
    (if (i32.and (i32.const ${asking ? 1 : 0}) (i64.eqz (i64.rem_u (local.get $k) (i64.const ${ASK_EVERY}))))
      (then
        (i32.store (i32.const ${SERVICES_AT}) (i32.const 1))
        (i32.store (i32.const ${SERVICES_AT + 8}) (i32.const 0))
        (i32.store (i32.const ${SERVICES_AT + 12}) (i32.const 0))
        (f64.store (i32.const ${SERVICES_AT + 16}) (f64.convert_i64_u (i64.add (i64.const ${run * 1000}) (local.get $k)))))
      (else (i32.store (i32.const ${SERVICES_AT}) (i32.const 0))))))`);
}

export function lanternPiece(run: number, asking: boolean): Json {
  const program = lanternProgram(run, asking);
  return {
    seed: 1447,
    sources: { [TEMPLATE]: { shape: 'asset' } },
    items: {
      [ITEM]: {
        kind: 'logic@1',
        params: {
          program: program.sha, step_rate: STEP_RATE, reads: [`reading:${TEMPLATE}`], writes: { asked: { type: 'i32' } },
          services: { 'gen.ask@1': { max_per_step: 1 } },
          live: { [TEMPLATE]: { template: PROMPT, slots: { n: { min: 0, max: 1_000_000 } }, size: [SIZE, SIZE], per_minute: 1000, fallback: FALLBACK_SHA } },
        },
      },
    },
    assets: { [program.sha]: program.b64, [FALLBACK_SHA]: FALLBACK.toString('base64') },
  };
}

export const askedPrompts = (run: number, steps: number): string[] =>
  Array.from({ length: steps }, (_, k) => k).filter((k) => k % ASK_EVERY === 0).map((k) => PROMPT.replace('{n}', String(run * 1000 + k)));

export function buildLogicWhereTheHubLooks(): string {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('GIT_')) env[key] = value;
  const args = ['build', '--locked', '--release', '--bin', 'deep-logic'];
  const r = spawnSync('cargo', args, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    env: { ...env, CARGO_TARGET_DIR: join(REPO, 'target'), CARGO_INCREMENTAL: '0', PATH: `/opt/homebrew/opt/rustup/bin:${env.PATH ?? ''}` },
  });
  if (r.error) return `cargo ${args.join(' ')} could not run: ${r.error.message}`;
  return r.status === 0 ? '' : `cargo ${args.join(' ')} failed: ${(r.stderr ?? '').split('\n').filter((l) => !/Compiling|Finished|Blocking/.test(l)).join('\n').slice(-3000)}`;
}

export interface Live { w: World; fixture: Fixture }
export async function openLive(plant?: string): Promise<Live> {
  const w = await openWorld(plant ? { plant } : {});
  const fixture = await openFixture();
  fixture.respond = (body) => ({ ...answerTo(body), wait: after(ANSWER_MS) });
  const installed = await install(w, modelPackage(w, 'test/images-live', [imageModel(MODEL, fixture.endpoint, { concurrent: 16 })]));
  if (!installed.open) throw Error(`BLOCKED: test/images-live, registering ${MODEL} at ${fixture.endpoint}, isn't installed and loaded: ${installed.reason}`);
  return { w, fixture };
}

export interface Played { reply: Json; steps: { step: number; ns: number }[]; asks: Json[]; ended: number }
export async function play(live: Live, piece: Json, steps: number): Promise<Played> {
  const reply = await control(live.w.hub, 'live.play', { piece, model: MODEL, steps }, 900_000) as Json;
  const ended = Date.now();
  const listed = Array.isArray(reply.steps) ? reply.steps as Json[] : [];
  return {
    reply,
    steps: listed.map((s) => ({ step: Number(s.step), ns: Number(s.ns) })),
    asks: Array.isArray(reply.asks) ? reply.asks as Json[] : [],
    ended,
  };
}

export const callsFor = (f: Fixture, prompts: readonly string[], by: number): number =>
  f.calls.filter((c) => prompts.includes(promptOf(c)) && c.start <= by).length;

export async function untilNoCallOpen(f: Fixture): Promise<void> {
  const until = Date.now() + 30_000;
  while (f.calls.some((c) => c.end === 0) && Date.now() < until) await after(50);
}

export function p99(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(0.99 * sorted.length) - 1] ?? Number.NaN;
}
