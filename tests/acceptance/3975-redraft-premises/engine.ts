import { PAGE, type Parallel, type Program } from '../212/programs.ts';

type Exports = { memory: WebAssembly.Memory; reads_at: WebAssembly.Global; init(seed: bigint): void; step(k: bigint): void; block(k: bigint, b: number): void; join(k: bigint): void };

export interface StepPages { k: number; seeded: number[]; stepped: number[]; blocks: number[][]; merged: number[]; joined: number[]; whole: number[] }
export interface WholeSteps { readsAt: number; pages: StepPages[]; kept: Uint8Array }
export type WorkerSees = (k: number, stepped: Uint8Array, stepBeforeLeft: Uint8Array) => Uint8Array;

export const seedOf = (k: number): bigint => BigInt.asUintN(64, (0x3975n << 48n) ^ ((BigInt(k) + 1n) * 0x9E3779B97F4A7C15n));

export function pagesThatDiffer(before: Uint8Array, after: Uint8Array): number[] {
  const pages: number[] = [];
  for (let p = 0; p * PAGE < after.length; p++) {
    const [left, right] = [Buffer.from(before.buffer, before.byteOffset + p * PAGE, PAGE), Buffer.from(after.buffer, after.byteOffset + p * PAGE, PAGE)];
    if (Buffer.compare(left, right) !== 0) pages.push(p);
  }
  return pages;
}

export const everyPageOf = (step: StepPages): number[] =>
  [...new Set([...step.seeded, ...step.stepped, ...step.blocks.flat(), ...step.merged, ...step.joined])].sort((a, b) => a - b);

export function withStalePage(page: number): WorkerSees {
  return (k, stepped, stepBeforeLeft) => {
    const worker = stepped.slice();
    if (k > 0) worker.set(stepBeforeLeft.subarray(page * PAGE, (page + 1) * PAGE), page * PAGE);
    return worker;
  };
}

export function runWholeStepsInNode(program: Program, parallel: Parallel, steps: number, kept: { at: number; bytes: number }, workerSees: WorkerSees = (_k, stepped) => stepped): WholeSteps {
  const ex = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(program.bytes)), {}).exports as unknown as Exports;
  const memory = (): Uint8Array => new Uint8Array(ex.memory.buffer);
  const readsAt = ex.reads_at.value as number;
  ex.init(seedOf(0));
  const pages: StepPages[] = [];
  for (let k = 0; k < steps; k++) {
    const joinedBefore = memory().slice();
    new DataView(ex.memory.buffer).setBigUint64(readsAt, seedOf(k), true);
    const seeded = memory().slice();
    ex.step(BigInt(k));
    const stepped = memory().slice();
    const worker = workerSees(k, stepped, joinedBefore);
    const slices: [number, Uint8Array][] = [];
    const blocks: number[][] = [];
    for (let b = 0; b < parallel.blocks; b++) {
      memory().set(worker);
      for (const scratch of parallel.scratch) memory().fill(0, scratch.at, scratch.at + scratch.bytes);
      ex.block(BigInt(k), b);
      blocks.push(pagesThatDiffer(worker, memory()));
      for (const out of parallel.out) slices.push([out.at + b * out.stride, memory().slice(out.at + b * out.stride, out.at + (b + 1) * out.stride)]);
    }
    memory().set(stepped);
    for (const [at, bytes] of slices) memory().set(bytes, at);
    const merged = memory().slice();
    ex.join(BigInt(k));
    pages.push({ k, seeded: pagesThatDiffer(joinedBefore, seeded), stepped: pagesThatDiffer(seeded, stepped), blocks, merged: pagesThatDiffer(stepped, merged), joined: pagesThatDiffer(merged, memory()), whole: pagesThatDiffer(joinedBefore, memory()) });
  }
  return { readsAt, pages, kept: memory().slice(kept.at, kept.at + kept.bytes) };
}
