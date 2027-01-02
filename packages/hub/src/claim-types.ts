import type { Added, ClaimRequirement, RecordedRun, Silenced, StandIn, TempCheckout } from '@deepbuild/gate';
import type { Result, Waiver } from '@deepbuild/verdicts';
import type { Changes } from './claim-changes.js';
import type { Surface } from './gate-options.js';
import type { Group, Source } from './shared-runs.js';

export interface ClaimCheck {
  check: string;
  approved: string | null;
  command: string; covers: string[]; depth: 'unit' | 'integration' | 'journey' | 'live'; on_base: 'fails' | 'passes'; asserts: string[]; expected_ms?: number; deadline_ms?: number; req?: string; surface?: Surface | null;
  source?: 'spec' | 'definition' | 'own';
  references?: { path: string; sha256: string }[];
  holds?: boolean;
  prerequisite?: { outcome: 'missing' | 'failed'; cause: string };
  commit?: string;
  runs?: number; held_out?: { files: Record<string, string> }[];
  min_tests?: number;
  memory_mb?: number;
  timing?: boolean;
  seeded?: true;
  document?: string;
  review?: true;
  fresh?: true;
}
export interface StatePin { digests: string[]; files: Record<string, string>; pinned: Record<string, string> }
export type DefinitionState = 'locked' | 'waiting' | 'pending' | 'none' | { blocked: string };

export interface Standing { check: string; lane: 'fast' | 'slow'; result: Result; stale: boolean; holds: boolean; inherited: boolean; covers: string[]; why: string | null }
export const toolMissing = (c: Pick<Standing, 'result' | 'why'>): string | undefined => (c.result === 'BLOCKED' ? /missing (\S+) isn't on the run's PATH/.exec(c.why ?? '')?.[1] : undefined);

export interface Bare { run: string; mine: Added[]; dir: string; found?: { directives: Silenced[]; texts: string[]; failures: RecordedRun['failures'] } }
export interface Entry {
  check: ClaimCheck; claim: string; commit: string; lane: 'fast' | 'slow'; runs: string[]; base: string | null; standIn?: StandIn; outcome: string | null; running: boolean; stale: boolean; ends?: number; expected_ms?: number;
  group?: string; baseFrom?: Source; variants?: string[]; waiting?: boolean; newer?: string; audit?: Group & { digest: string };
  readings?: Promise<void>;
  loaded?: { run: string; idle: number; load: number; cores: number }; slept?: { run: string; ms: number };
  personOpened?: boolean; bare?: Bare; carries?: Promise<boolean>; rootInstalls?: Promise<string> | undefined;
}

export interface Claim {
  claim: string;
  session: string;
  task: string;
  cwd: string;
  base: string;
  snapshot: string;
  tree: string | undefined;
  checkout: Promise<TempCheckout> | null;
  requirements: ClaimRequirement[];
  entries: Map<string, Entry>;
  repo: Promise<string>;
  installs: Promise<string>;
  rootInstalls?: Promise<string>;
  names: Promise<string>;
  programs: Map<string, string>;
  state?: StatePin | undefined;
  changes?: Changes;
  ready?: boolean;
  host?: string;
  written?: Map<string, string>;
  known?: Waiver[];
  silencers?: { dir: string; of: Promise<(runner: string) => Added[]> };
}

export interface StopRequest {
  session: string;
  claim: string;
  task: string;
  cwd: string;
  base: string;
  changedSince?: string;
  requirements: ClaimRequirement[];
  checks: ClaimCheck[];
  stopAt: number;
  definition?: DefinitionState;
  joins?: boolean;
  state?: StatePin;
  host?: string;
  wentOn?: () => Promise<boolean>;
}
