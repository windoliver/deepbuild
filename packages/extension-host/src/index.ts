// The extension host's public entry (#348, #349): the extension API schema, a package's digest, project trust, the
// host with its slots (kits at install, resolvers, adapters and delivery routes), sources and secrets (#364),
// schedules, notices and sends (#365), live readings and series (#262), and the host's kit.
export { API as EXTENSION_API, type ApiMethod } from '../runtime/deep.mjs';
export { packageDigest } from './digest.js';
export { type SetAside } from './aside.js';
export { installedIds } from './host-shared.js';
export { openExtensionHost, type ExtensionHostOptions, type ReleaseEntry } from './host.js';
export { type ActionCall, type ActionListing, type ActionResult, type Conformance, type ExtensionHost, type RuntimeEnvironment, type RunningEnvironment, type HookReply, type HookRequest, type InstallFrom, type Load, type Loaded, type PackageTests, type Refused } from './host-api.js';
export { type Delivered, type Route } from './adapter-routing.js';
export { type HostGrant, type IndexFill, type Installed, type InstalledView, type KitRun, type ProjectView, type ServiceAt } from './host-types.js';
export { type Plant } from './plants.js';
export { type ViewShown } from './source-types.js';
export { type ScheduleRow, type ScheduleRun, type Verdict } from './schedules.js';
export { type NoticeRow, type SendRow, type SendRule } from './sends.js';
export { type DeliveryRow, type WorkEvent, type WorkItem, type WorkKitFixture, type WorkPage, type WorkResult, type WorkTask } from './work.js';
export { citedEvidence, type BoundValue, type Rollup as RollupStats } from './series.js';
export { keychainStore, secretServiceStore, type HttpAnswer, type HttpClient, type HttpRequest, type KeyTest, type Reading, type RecordedCall, type Recording, type SecretStore, type SourceRead, type StreamEvent, type StreamRead } from './sources.js';
export { hostKit, runHostKit, type HostKit } from './kit.js';
export { compareTally } from './tally.js';
export { type ModelReach, type ModelService } from './models.js';
export { openTrust, type ProjectTrust } from './trust.js';
export { TERMINAL_PROTOCOL, type TerminalTab } from './terminals.js';
