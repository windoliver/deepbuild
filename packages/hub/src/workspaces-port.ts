// Workspace record/state capabilities consumed by tasks and control, without the concrete workspace implementation.
import type { StateSource } from '@deepbuild/conformance';
import type { Connection, EventInput, RecordStore } from '@deepbuild/record';
import type { StatePin } from './claim-types.js';
import type { IntakeDeps, IntakeService } from './intake-port.js';
import type { Plant } from './plant.js';
import type { WorkspaceService } from './workspace-service.js';

export type { SpaceTask, WorkspaceService } from './workspace-service.js';

export interface WorkspaceDeps {
  root: string;
  now(): number;
  plant?: Plant | undefined;
  record(): RecordStore;
  raw(query: string, params?: readonly (string | number | bigint | null)[]): Promise<unknown[]>;
  append(connection: Connection, input: EventInput): Promise<void>;
  connection(extra?: Partial<Connection>): Connection;
  keep(bytes: Uint8Array, source: string): Promise<string>;
  fetch(sha256: string): Promise<Uint8Array>;
  trust(folder: string): Promise<void>;
  plugin(name: string): Promise<Omit<StateSource, 'fixture'>>;
  adopted(session: string, id: string): void;
  told(session: string, cwd: string, text: string): void;
  rerun(claim: string, checks: readonly string[], state: StatePin): boolean;
  /** The forge a move to a repo files the open tasks at, its token, and the repo a remote names (#1347). */
  forge: string;
  token(): Promise<string | undefined>;
  repoOf(remote: string): string | undefined;
}
export interface WorkspacesProvider {
  create(options: WorkspaceDeps): WorkspaceService;
  renamedSince(folder: string, base: string, path: string): Promise<string | undefined>;
  /** The one input (#1342): your words to one brief's card, and its yes to a running project. */
  intake(options: IntakeDeps): IntakeService;
}
