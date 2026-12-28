import { describe, expect, it } from 'vitest';
import {
  AC, FULL, Pool, RUNS, RUN_SEEDS, TIMEOUT, asJson, driveBin, exportMaze, keepDocument, logicBotRun, macOnly, none, openHub, pageOpenedWithWebGpuOff,
  playtestOf, shared, useBrowsers, useFileTemp, useShow, type Subject,
} from './helpers.ts';
import { notLiveGaps, notPlayedFromSubject, passGaps, runsHanded, shownResult } from './judges.ts';
import { mazeDocument, routeBotOfMaze } from './maze.ts';

const shows = useShow([FULL]);
const folders = useFileTemp();
const browsers = useBrowsers();

const maze = shared(async () => {
  const evidence = folders();
  const document = mazeDocument(evidence);
  const bot = routeBotOfMaze();
  const pool = await Pool.open([{ bin: driveBin('debug') }, { bin: driveBin('debug') }]);
  return { evidence, document, bot, pool, piece: keepDocument(document) };
});

const playtestHub = shared(async () => openHub((await maze()).pool));

const exports = shared(async () => {
  const { evidence, document, bot, pool } = await maze();
  const track = await logicBotRun(pool, document, bot);
  return exportMaze(shows(FULL), evidence, document, track, folders());
});

const pageWithWebGpuOff = shared(async () => pageOpenedWithWebGpuOff(await exports(), browsers));

describe(`${AC} a tour-only fallback, a video or a still as the subject fails with playtest.not_live before any run, and the maze's document and its web player bundle pass`, () => {
  it(`${AC} the maze's web export opened with WebGPU off, whose receipt reads tour_only, fails with playtest.not_live before any run, naming tour_only`, async () => {
    macOnly();
    const { piece, bot } = await maze();
    const { web } = await exports();
    expect(web['fallback'], "the receipt of the maze's web export reads tour_only").toBe('tour_only');
    const subject: Subject = { export: web, page: await pageWithWebGpuOff() };
    const ran = await playtestOf(await playtestHub(), piece, bot, subject);
    none(notLiveGaps(ran.result, 'tour_only', ran.handed), `the playtest of the page the maze's web export opened with WebGPU off fails with playtest.not_live before any run, naming tour_only; it answered ${shownResult(ran.result)}`);
  }, TIMEOUT);

  it(`${AC} an MP4 of a logic-bot run fails with playtest.not_live before any run, naming the video`, async () => {
    macOnly();
    const { piece, bot } = await maze();
    const { video } = await exports();
    const ran = await playtestOf(await playtestHub(), piece, bot, { export: video });
    none(notLiveGaps(ran.result, 'video', ran.handed), `the playtest of the MP4 of a logic-bot run fails with playtest.not_live before any run, naming the video; it answered ${shownResult(ran.result)}`);
  }, TIMEOUT);

  it(`${AC} a still of the logic-bot run's last frame fails with playtest.not_live before any run, naming the still`, async () => {
    macOnly();
    const { piece, bot } = await maze();
    const { still } = await exports();
    const ran = await playtestOf(await playtestHub(), piece, bot, { export: still });
    none(notLiveGaps(ran.result, 'still', ran.handed), `the playtest of the still of the run's last frame fails with playtest.not_live before any run, naming the still; it answered ${shownResult(ran.result)}`);
  }, TIMEOUT);

  it(`${AC} the maze's document passes, and its web player bundle passes with each run played from the document the bundle holds`, async () => {
    macOnly();
    const { piece, bot } = await maze();
    const { web } = await exports();
    const hub = await playtestHub();
    const whole = await playtestOf(hub, piece, bot);
    none(passGaps(whole.result, RUNS), `the playtest of the maze's document passes; it answered ${shownResult(whole.result)}`);
    const subject: Subject = { export: web };
    const bundled = await playtestOf(hub, piece, bot, subject);
    none(
      [...passGaps(bundled.result, RUNS), ...notPlayedFromSubject(runsHanded(bundled.handed, RUN_SEEDS), asJson(subject))],
      `the playtest of the maze's web player bundle passes, each run and its replay played from the bundle; it answered ${shownResult(bundled.result)}`,
    );
  }, TIMEOUT);
});
