import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OPUS, STEM, asSound, makeOpus, makeStems, opusPiece, stemsPiece, type Fixture } from './fixtures.ts';
import {
  AC, EXPORT_MS, PLANTED, REPO, blocked, carried, decodeAll, exportPiece, keep, needlesOf, none, pcmInBundleFailures, plantedFails, receiptOf, shared,
  useFileTemp, useShow, useTemp, type Exported, type JsonObject,
} from './helpers.ts';
import { isMap, pcm16Bytes, ratioFailures, receiptAudioFailures, whole } from './judges.ts';
import { budgetsShownAt, budgetsText } from '../../../scripts/budget-tasks.mjs';

const show = useShow();
const folder = useFileTemp();
const temp = useTemp();
const CRITERION = '#294.c08e4074';
const PIECE = 'the Opus fixture';

const app = shared(() => {
  const evidence = folder();
  const opus = makeOpus(evidence, folder());
  const [decoded] = decodeAll(show(), evidence, [opus], [folder()], `${PIECE} in the decode worker`);
  expect(decoded!.frames, `the decode worker decodes ${PIECE} to its ${OPUS.frames} frames`).toBe(OPUS.frames);
  return { evidence, opus, decoded: decoded!, document: opusPiece(opus) };
});

function shippedFailures(exported: Exported, receipt: JsonObject, opus: Fixture, pcm: Buffer, what: string): string[] {
  const held = carried(exported.out, receipt, opus, what);
  return [
    ...held.failures,
    ...pcmInBundleFailures(exported.out, needlesOf(opus, pcm, opus.channels), what),
    ...(held.path === null ? [] : ratioFailures(held.bytes, pcm16Bytes(opus.frames, opus.channels), opus, what)),
  ];
}

describe(`${AC[7]} the bundle's sound stays compressed`, () => {
  it(`${AC[7]} a task of benchmarks/budgets.json names ${CRITERION}, and the budgets are valid against the merge base's`, async () => {
    const { validateBudgets } = await import(join(REPO, 'scripts', 'benchmark.mjs')) as { validateBudgets(current: unknown, base: unknown): void };
    const current = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks: { id: string; criteria?: string[] }[] };
    expect(current.tasks.filter((task) => (task.criteria ?? []).includes(CRITERION)).map((task) => task.id), `benchmarks/budgets.json has a task whose criteria name ${CRITERION}`).not.toEqual([]);
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
    const git = (args: string[]): string | null => {
      try {
        return execFileSync('git', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
      } catch {
        return null;
      }
    };
    const base = (git(['merge-base', 'HEAD', 'origin/main']) ?? git(['merge-base', 'HEAD', 'main']))?.trim();
    if (!base) blocked('this checkout has no merge base with origin/main or main to hold the budgets to. Unblock: fetch origin/main into it');
    const established = budgetsShownAt(REPO, base).stdout || null;
    expect(established, `the merge base ${base} holds benchmarks/budgets.json`).not.toBeNull();
    let refusal = '';
    try {
      validateBudgets(current, JSON.parse(established!));
    } catch (error) {
      refusal = (error as Error).message;
    }
    expect(refusal, 'the budgets are valid against the merge base\'s').toBe('');
  }, EXPORT_MS);

  it(`${AC[7]} the Opus fixture's bytes in the bundle are under 10% of its decoded bytes`, async () => {
    const { evidence, opus, decoded, document } = await app();
    const exported = exportPiece(show(), evidence, document, join(temp(), 'bundle'), PIECE);
    const receipt = receiptOf(exported, PIECE);
    none(receiptAudioFailures(receipt.raw, [asSound(opus, [2, 4])], PIECE), 'the receipt lists the file with its bytes and decoded bytes');
    none(shippedFailures(exported, receipt.raw, opus, decoded.pcm, PIECE), 'the bundle carries the Opus file by hash, never decoded, in under 10% of its decoded bytes');
    const audio = receipt.raw['audio'];
    const [bytes, decodedBytes] = isMap(audio) ? [audio['bytes'], audio['decoded_bytes']] : [null, null];
    expect(whole(bytes) && whole(decodedBytes) && bytes * 10 < decodedBytes, `${PIECE}: the receipt's audio.bytes are under 10% of its audio.decoded_bytes: ${String(bytes)} of ${String(decodedBytes)}`).toBe(true);
    const reading = `${PIECE}: ${String(bytes)} bytes in the bundle, ${((100 * (bytes as number)) / pcm16Bytes(opus.frames, opus.channels)).toFixed(2)}% of its ${pcm16Bytes(opus.frames, opus.channels)} decoded bytes at 16 bits`;
    keep('readings', 'opus-ratio', { reading });
    console.log(`${AC[7]} ${reading}`);
  }, EXPORT_MS);

  it(`${AC[7]} a planted export that ships the Opus fixture decoded fails, naming the file`, async () => {
    const { evidence, opus, decoded, document } = await app();
    const exported = exportPiece(show(), evidence, document, join(temp(), 'bundle'), PIECE, { planted: PLANTED.shipsOpusDecoded });
    const receipt = receiptOf(exported, `${PIECE}, as the planted export ships it`);
    plantedFails(PLANTED.shipsOpusDecoded, shippedFailures(exported, receipt.raw, opus, decoded.pcm, PIECE), opus.file, 'the Opus file in the bundle by hash, in under 10% of its decoded bytes');
  }, EXPORT_MS);

  it(`${AC[7]} the FLAC fixture's ratio of bundle bytes to decoded bytes is read and recorded`, async () => {
    const evidence = folder();
    const stems = await makeStems(evidence);
    const what = 'the ten-stem piece';
    const exported = exportPiece(show(), evidence, stemsPiece(stems), join(temp(), 'bundle'), what);
    const receipt = receiptOf(exported, what);
    none(receiptAudioFailures(receipt.raw, stems.map((stem) => asSound(stem)), what), 'the receipt lists each file with its bytes and decoded bytes, and their sums');
    const audio = receipt.raw['audio'] as JsonObject;
    const ratio = (audio['bytes'] as number) / (audio['decoded_bytes'] as number);
    const reading = `the FLAC fixture: ${String(audio['bytes'])} bytes in the bundle for ${String(audio['decoded_bytes'])} decoded bytes (${STEM.count} stems of ${STEM.seconds} s), a ratio of ${(100 * ratio).toFixed(1)}% (estimate: under 70%)`;
    keep('readings', 'flac-ratio', { reading, ratio });
    console.log(`${AC[7]} ${reading}`);
    expect(ratio > 0 && ratio < 1, reading).toBe(true);
  }, EXPORT_MS);
});
