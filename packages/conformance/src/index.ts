// The conformance package's public entry (#313, #314): kits and their reference fill, a shipped adapter's fill and
// its planted twins (#18), the slot kits and their reference fills, the one runner in both forms, the fake proofs,
// the code families and their judgement, the codes pages, the closure rules, the schema generator, the seeded cases
// and the stale rule.
export * from './types.js';
export type {
  CheckContext, CheckResult, CheckRunnerFill, CheckSpec, Failure, Fixture, Judge, KindBudget, PlantedFill, RunOutcome, SeededCase, SlotCase, SlotCaseResult, SlotFill, SlotKit,
  SlotKitImpl, SlotReport, SlotRule, SlotRunOptions,
} from './slot-types.js';
// A check kind's own kit (#685's proof kind) is judged by the same runner, so its judge ends a case with the same finding.
export { fail, Finding } from './slot-types.js';
export { isCheckResult } from './result.js';
export { runProbe } from './probe.js';
export type { Random } from './generator.js';
export { cleanFill, kits } from './kit.js';
export { shippedFill } from './shipped.js';
export { cleanFills, slotKits } from './slots/kits.js';
export { slotProblems, type SlotProblem } from './slot-check.js';
export { CHECK_RUNTIME } from './slots/check-kind.js';
export type { StateChange, StateDiff, StateItem, StatePlan, StateSource, StateSourceFill, StateUndo } from './slots/state-source.js';
export type { ChannelCtx, ChannelFill, ChannelItem, Delivered as ChannelDelivered, Received as ChannelReceived } from './slots/channel.js';
export type { EnvironmentFill, EnvSpec as EnvironmentSpec, Handle as EnvironmentHandle, Lease as EnvironmentLease } from './slots/environment.js';
export { MODEL_FAILURES, type ModelAnswer, type ModelAnswered, type ModelFailure, type ModelFill, type ModelJob } from './slots/model.js';
export { kitProblems, runKit } from './dispatch.js';
export { proveFake, replay, worst } from './runner.js';
export { seededCases, stalePaths } from './slot-runner.js';
export { codeFamilies, exitCode, judge, unmappedCodes } from './families.js';
export { codesPage } from './pages.js';
export { contractStep, serveAt } from './closures.js';
export { draw, RECORDED_SEED } from './generator.js';
