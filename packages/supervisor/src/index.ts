// @deepbuild/supervisor: the hub's supervisor (#236), part of its trusted ring. It is the local implementation of
// host@1, starts every process in the platform sandbox with a run token, tracks what each run owns, and stops
// only what it can prove. The sandbox sits behind one seam whose backends each pass its suite: Seatbelt on
// macOS, bubblewrap with Landlock and seccomp on Linux (#70), and an AppContainer on Windows later.
export { bubblewrap } from './bubblewrap.js';
export { jobObjectWith } from './job-object.js';
export { alive, availableMemoryMb, credentialManagerDelete, credentialManagerGet, credentialManagerSet, groupCpu, groupMembers, HELPER, keepRunsAsYouOut, keychainDelete, keychainGet, keychainSet, listening, memoryPressure, mkfifo, openUnder, ownPipe, processAlive, secretServiceDelete, secretServiceGet, secretServiceSet, spentBy, table, whatWindowsNeeds, workingFolders, writeKeptFromRunsAsYou } from './procs.js';
export { seatbelt } from './seatbelt.js';
export { plantedBackends, sandboxSuite, type SuiteFixtures, type SuiteResult } from './suite.js';
export { openSupervisor } from './supervisor.js';
export { checkHost } from './check-host.js';
export { LINUX_READERS, READ_BOUND_MS, REPORT_SIGNAL } from './stacks.js';
export { after, badDeadline } from './timer.js';
export type {
  Cleanup, Exit, Grant, Host, HostFacts, Launch, Plant, ProcessReading, ResourceKind, ResourceStep, RunStatus, SandboxBackend, Started, StartSpec, Supervisor,
  SupervisorOptions, Used,
} from './types.js';
