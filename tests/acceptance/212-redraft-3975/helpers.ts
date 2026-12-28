export {
  CRITERIA, REPO, arrayProblems, bakeCall, bakedInTheWebPlayer, bakedOf, benchmark, blocked, brief, budgetCall, budgetTaskProblems, criticalPath, everyBlockRanProblems,
  expectNoProblems, expectProblemsNaming, firstDifferingByte, hostProblems, inconclusive, int32sOf, isObject, logicDebug, logicRelease, median, oneMinuteLoad, parallelOf,
  pieceOf, prebuild, readingsOf, sameBitsProblems, showDebug, titlePrefix,
  type Baked, type BlockOrder, type Host, type JsonObject, type Load,
} from '../212/helpers.ts';
export {
  RECORD, RULE, VERDICTS, logicAnswers, otherVerdict, recordProblems, showAnswers, stepBlocksRecord, storedVerdict, syncedPagesOf,
  type Startup, type StepBlocksRecord, type Verdict,
} from '../3975/helpers.ts';
export const threadsUnder = (verdict: 'one_instance' | 'worker_buffers'): number => (verdict === 'worker_buffers' ? 4 : 1);
