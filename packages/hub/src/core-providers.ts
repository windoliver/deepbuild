import type { ChecksProvider } from './checks-port.js';
import type { DecisionsProvider } from './decisions-port.js';
import type { Item } from './doctor.js';
import type { NumbersOptions, NumbersReads } from './numbers-port.js';
import type { EnvironmentProvider } from './environment-port.js';
import type { ForgeProvider } from './forge-port.js';
import type { KnowledgeProvider } from './knowledge-port.js';
import type { WorkspacesProvider } from './workspaces-port.js';
import type { Connection, RecordStore } from '@deepbuild/record';

/** Internal DI contract: required domain capabilities supplied by the outer runtime, never selected by Core. */
export interface CoreProviders {
  checks: ChecksProvider;
  environment: EnvironmentProvider;
  decisions: DecisionsProvider;
  knowledge: KnowledgeProvider;
  forge: ForgeProvider;
  workspaces: WorkspacesProvider;
  telemetry: (o: { record: RecordStore; connection: Connection }, asked: boolean) => Promise<{ close(): Promise<void> } | undefined>;
  telemetryDoctor: (env: NodeJS.ProcessEnv) => Promise<Item[]>;
  numbers: (o: NumbersOptions) => NumbersReads;
}

type Opened = { close(): Promise<void> } | void;

export interface ReceiverState { receiver: 'running' | 'off'; why?: string }

export class Receiver {
  private opened?: Promise<Opened>;

  constructor(private readonly open: (asked: boolean) => Promise<Opened>, private readonly refused: () => string | undefined) {}

  atStart(): void {
    if (this.refused() === undefined) this.opened = this.open(false);
  }

  async asked(): Promise<ReceiverState> {
    const why = this.refused();
    if (why !== undefined) return { receiver: 'off', why };
    this.opened = (this.opened ?? Promise.resolve()).then((running) => running ?? this.open(true));
    return (await this.opened) ? { receiver: 'running' } : { receiver: 'off', why: "the receiver didn't start; the hub's log says why" };
  }

  async close(): Promise<void> {
    await (await this.opened)?.close();
  }
}
