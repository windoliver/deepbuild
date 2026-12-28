import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it } from 'vitest';
import {
  C9, ClaudeSession, asksNaming, cleanup, leasedWorld, loadNow, loaded, must, oneAskOnBreaker, settle, shown, unanswered, type Called, type Ran,
} from './helpers.ts';

afterEach(cleanup, 120_000);

const GLOB = 'src/api/**';
const FILES = 20_000;
const OTHERS = 3;
const LIMIT_MS = 10;
const ROUNDS = 12;
const CALLS_BESIDE = 2;
const HELD_RATIO = 0.5;
const ENOUGH = 30;
const leasedFile = (i: number): string => `src/api/gen/f${String(i).padStart(5, '0')}.ts`;
const REWRITTEN = [leasedFile(0), leasedFile(FILES / 2), leasedFile(FILES - 1)];
const CHECK = 'scripts/check.sh';
const REGENERATE = 'scripts/regenerate.sh';

const sorted = (values: readonly number[]): number[] => [...values].sort((x, y) => x - y);
const median = (values: readonly number[]): number => (values.length ? sorted(values)[Math.floor((values.length - 1) / 2)]! : NaN);
const p95 = (values: readonly number[]): number => (values.length ? sorted(values)[Math.ceil(0.95 * values.length) - 1]! : NaN);
const ms = (n: number): string => `${n.toFixed(1)} ms`;

interface Hook { sent: number; back: number; ms: number }
interface Read { sent: number; back: number; call: Called }

class Stream {
  readonly hooks: Hook[] = [];
  calls = 0;
  private going = true;
  private readonly waiting: (() => void)[] = [];
  private readonly ended: Promise<void>;
  constructor(private readonly session: ClaudeSession) {
    this.ended = this.run();
  }
  private timed(sent: number, ran: Ran): void {
    if (ran.code !== null) this.hooks.push({ sent, back: ran.ended, ms: ran.ms });
  }
  private async run(): Promise<void> {
    const path = join(this.session.cwd, 'package.json');
    const content = readFileSync(path, 'utf8');
    while (this.going) {
      const sent = Date.now();
      const c = await this.session.begin('Read', { file_path: path });
      this.timed(sent, c.before);
      const next = Date.now();
      this.timed(next, await this.session.finish(c, { type: 'text', file: { filePath: path, content, numLines: 1, startLine: 1, totalLines: 1 } }));
      this.calls += 1;
      for (const wake of this.waiting.splice(0)) wake();
    }
  }
  async callsMore(n: number): Promise<void> {
    const target = this.calls + n;
    while (this.calls < target) await new Promise<void>((wake) => this.waiting.push(wake));
  }
  stop(): Promise<void> {
    this.going = false;
    return this.ended;
  }
}

describe(`${C9} the before state is read off the hub's event loop`, () => {
  it(`${C9} while B's before state over 20,000 leased files is read, hook overhead for three other sessions stays under 10 ms at p95`, async () => {
    const s = await leasedWorld(GLOB, {
      prepare: (wa) => {
        mkdirSync(join(wa, 'src/api/gen'), { recursive: true });
        for (let i = 0; i < FILES; i++) writeFileSync(join(wa, leasedFile(i)), 'x');
      },
    });
    const b = ClaudeSession.open(s.w, s.wa);
    await b.start('Regenerate the API clients.');
    await b.write(CHECK, '#!/bin/sh\ntrue\n');
    await b.write(REGENERATE, `#!/bin/sh\nfor f in ${REWRITTEN.join(' ')}; do printf y > "$f"; done\n`);
    const others: ClaudeSession[] = [];
    for (let i = 0; i < OTHERS; i++) {
      const other = ClaudeSession.open(s.w, s.wb);
      await other.start('Read the package manifest.');
      others.push(other);
    }

    const starts: number[] = [];
    const processStarts = async (): Promise<void> => {
      for (let i = 0; i < 4; i++) starts.push(...(await Promise.all(others.map((o) => o.processStart()))).map((r) => r.ms));
    };
    await processStarts();
    const streamed = Date.now();
    const streams = others.map((o) => new Stream(o));
    const reads: Read[] = [];
    try {
      for (let round = 0; round < ROUNDS; round++) {
        await Promise.all(streams.map((stream) => stream.callsMore(CALLS_BESIDE)));
        const sent = Date.now();
        const call = await b.scriptBegins(`sh ${CHECK}`);
        reads.push({ sent, back: call.before.ended, call });
        const run = await b.scriptEnds(`sh ${CHECK}`, call);
        must(run.allowed && run.ran?.code === 0, `${C9} session ${b.id}'s \`sh ${CHECK}\` is an agent-written script whose reach can't be worked out, so it must run: its PreToolUse came back ${shown(call.before)}`);
      }
    } finally {
      await Promise.all(streams.map((stream) => stream.stop()));
    }
    await processStarts();

    const proof = await b.script(`sh ${REGENERATE}`);
    must(proof.allowed && proof.ran?.code === 0, `${C9} session ${b.id}'s \`sh ${REGENERATE}\` must run: its PreToolUse came back ${shown(proof.before)}`);
    const events = await settle(s.hub, (all) => asksNaming(all, REWRITTEN[2]!).length > 0, 60_000);
    const ask = await oneAskOnBreaker(C9, s.hub, events, {
      file: REWRITTEN[2]!, breaker: b, holder: s.a, run: proof,
      when: `after \`sh ${REGENERATE}\` rewrote ${REWRITTEN.join(', ')}, three of the ${FILES} files under session A's lease ${GLOB}, which only a before state read over all of them can show`,
    });
    for (const file of REWRITTEN) must(JSON.stringify(ask.data).includes(file), `${C9} the ask must name each file that changed, ${file} among them, so the before state held it: ${JSON.stringify(ask.data).slice(0, 800)}`);

    const answered: Read[] = [];
    for (const read of reads) if (!(await unanswered(s.hub, read.call))) answered.push(read);
    if (answered.length < ROUNDS / 2) throw Error(`INCONCLUSIVE: ${C9} in ${ROUNDS - answered.length} of ${ROUNDS} rounds session B's PreToolUse came back without the hub's answer, past deep-hook's deadline, so no before state was being read while the others' hooks were timed, at ${loadNow()}`);
    const during: number[] = [];
    let seen = 0;
    let expected = 0;
    for (const read of answered) {
      const before = reads[reads.indexOf(read) - 1]?.back ?? streamed;
      for (const stream of streams) {
        const beside = stream.hooks.filter((h) => h.back > before && h.back <= read.sent).length;
        expected += beside * (read.back - read.sent) / (read.sent - before);
        seen += stream.hooks.filter((h) => h.back > read.sent && h.back <= read.back).length;
        during.push(...stream.hooks.filter((h) => h.sent < read.back && h.back > read.sent).map((h) => h.ms));
      }
    }
    must(during.length > 0, `BLOCKED: ${C9} no hook of the three other sessions was in flight during a read`);
    const start = median(starts);
    const overhead = p95(during) - start;
    const reading = `hook overhead for ${OTHERS} other sessions while session B's before state over ${FILES} leased files was read: p95 ${ms(overhead)} on top of a process start of ${ms(start)} (median ${ms(median(during) - start)}, ${during.length} hooks in flight during ${answered.length} reads of ${ms(median(answered.map((r) => r.back - r.sent)))} at the median); ${seen} of their hooks came back during the reads, where the rate they came back at just before each read gives ${expected.toFixed(1)}; at ${loadNow()}`;
    console.log(`${C9} reading: ${reading}`);
    must(expected < ENOUGH || seen >= HELD_RATIO * expected, `${C9} the hub held the other sessions' replies while it read the before state: ${reading}. The machine's load slows the hooks just before a read as much as those during it, so it can't explain fewer than half as many replies`);
    if (loaded()) throw Error(`INCONCLUSIVE: ${C9} a reading, never a pass or a fail, on a machine loaded past its cores: ${reading}`);
    must(overhead < LIMIT_MS, `${C9} ${reading}: the p95 must stay under ${LIMIT_MS} ms`);
  }, 900_000);
});
