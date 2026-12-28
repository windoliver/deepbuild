// A parser worker: parses each line the event loop hands it and maps a hook request to its events, so a large
// line never holds up the acknowledgements of other sessions. It also reads the rules a call's paths meet (#344).
import './test-adapters.js';
import { parentPort, workerData } from 'node:worker_threads';
import { helperBuilt, scrubText, startScrubber } from '@deepbuild/evidence';
import { parseLine, warm } from './hookmap.js';
import { scopedAt } from './rules.js';
import { shedStartup } from './settle.js';
import type { Plant } from './wire.js';

const { held, plant, dir, eager } = workerData as { held: string[]; plant?: Plant; dir: string; eager: boolean };
// A parser that fails on a line holding a text (#2043): it throws where nothing catches it, or ends. Only tests set these.
const { DEEP_HUB_TEST_PARSER_THROW: throwOn, DEEP_HUB_TEST_PARSER_EXIT: exitOn } = process.env;
const scrubberAnswered = () => { try { if (helperBuilt()) scrubText(' ', { held }); } catch { return; } };
warm();
if (eager) scrubberAnswered();
shedStartup();
parentPort!.on('message', ({ n, chunks, first, scrub, warm: warming }: { n: number; chunks: Uint8Array[]; first: boolean; scrub?: string[]; warm?: true }) => {
  // Values the core loaded into a stack since the hub started (#332), scrubbed from every line after.
  if (scrub) return void held.push(...scrub);
  if (warming) {
    scrubberAnswered();
    return void parentPort!.postMessage({ warm: true });
  }
  const bytes = chunks.length === 1 ? chunks[0]! : Buffer.concat(chunks);
  if (throwOn || exitOn) {
    const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('utf8');
    if (exitOn && text.includes(exitOn)) process.exit(1);
    if (throwOn && text.includes(throwOn)) return void setImmediate(() => { throw Error(`planted: the parser throws on a line holding ${throwOn}`); });
  }
  const parsed = parseLine(bytes, first, held, plant);
  // Your rules at a call's paths (#344) are read here: the event loop walks no folder for them.
  const scoped = parsed.kind === 'hook' ? scopedAt(parsed.meta, dir, parsed.drafts) : undefined;
  parentPort!.postMessage({ n, parsed: scoped ? { ...parsed, scoped } : parsed });
  if (parsed.kind === 'hook' && helperBuilt()) startScrubber();
});
