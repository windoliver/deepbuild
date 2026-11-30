import type { ApiEntry } from '@deepbuild/contracts';
import type { Asks } from '@deepbuild/asks';
import type { EvidenceStore } from '@deepbuild/evidence';
import type { LeaseTable } from '@deepbuild/leases';
import type { RecordStore } from '@deepbuild/record';
import type { Runner } from '@deepbuild/runner';
import type { Supervisor } from '@deepbuild/supervisor';
import type { BuildPlant } from './job-kinds.js';
import type { JoinPlant } from './replies.js';
import type { HttpClient, Recording, SecretStore } from './sources.js';
import type { TerminalPlant } from './terminals.js';
import type { ProjectTrust } from './trust.js';

export interface ReleaseEntry { id: string; version: string; digest: string }
export type Plant = 'hub-unless-agent-built' | 'grants-only-in-record-query' | 'first-party-appends-every-kind'
  | 'context-as-text' | 'writer-from-arguments' | JoinPlant | 'stop-provider-first'
  | 'both-adapters-deliver' | 'first-to-bind-owns' | 'refuses-only-the-ring' | 'trusts-envelope-digest'
  | 'skips-kind-declare' | 'drops-mode' | 'holder-from-arguments' | 'declares-kind-on-first-lease'
  | 'close-stops-every-host' | 'narrower-grant-implies-run-as-you' | 'revoke-keeps-running' | 'revoke-stops-programs-only'
  | 'input-from-any-writer' | 'piece-writes-input' | 'unwired-method' | BuildPlant
  | 'stable-may-call-preview' | 'rewires-to-newest'
  | 'record-by-grant-words' | 'copies-report-changed' | 'keeps-malformed-verified'
  | 'compares-names-alone' | 'serves-newest-minor' | 'wires-by-name' | 'detaches-silently' | 'optional-reads-empty' | 'call-under-provider-grant'
  | TerminalPlant
  | 'plays-any-seed'
  | 'churn-keeps-every-answer' | 'churn-keeps-every-result' | 'churn-keeps-every-name-set' | 'forgets-request-runs-again'
  | 'failures-never-cleared'
  | 'hands-one-writable-event'
  | 'reads-files-at-start-only';

export interface ExtensionHostOptions {
  record: RecordStore;
  supervisor: Supervisor;
  trust: ProjectTrust;
  home: string;
  release: ReleaseEntry[];
  now: () => number;
  safe?: boolean;
  asks?: Asks;
  leases?: LeaseTable;
  api?: readonly ApiEntry[];
  unsupported?: readonly string[];
  plant?: Plant;
  terminalProtocol?: number;
  secrets?: SecretStore;
  browse?: (url: string) => Promise<void>;
  http?: HttpClient;
  replay?: Recording;
  recording?: boolean;
  evidence?: EvidenceStore;
  runner?: Runner;
  canvas?: (call: Record<string, unknown>) => Promise<Record<string, unknown>>;
  replica?: (call: Record<string, unknown>) => Promise<Record<string, unknown>>;
  firstParty?: { id: string; version: string; provides: string[] }[];
  point?: () => void;
}
