import type { Asks } from '@deepbuild/asks';
import type { ApiEntry } from '@deepbuild/contracts';
import type { EvidenceStore } from '@deepbuild/evidence';
import type { LeaseTable } from '@deepbuild/leases';
import type { RecordStore } from '@deepbuild/record';
import type { Runner } from '@deepbuild/runner';
import type { Supervisor } from '@deepbuild/supervisor';
import type { ModelReach } from './models.js';
import type { Plant } from './plants.js';
import type { HttpClient, Recording, SecretStore } from './sources.js';
import type { ProjectTrust } from './trust.js';

export interface ReleaseEntry { id: string; version: string; digest: string }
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
  triple?: string;
  terminalProtocol?: number;
  secrets?: SecretStore;
  browse?: (url: string) => Promise<void>;
  http?: HttpClient;
  loopback?: boolean;
  replay?: Recording;
  recording?: boolean;
  evidence?: EvidenceStore;
  runner?: Runner;
  canvas?: (call: Record<string, unknown>) => Promise<Record<string, unknown>>;
  replica?: (call: Record<string, unknown>) => Promise<Record<string, unknown>>;
  firstParty?: { id: string; version: string; provides: string[] }[];
  models?: ModelReach;
  point?: () => void;
}

