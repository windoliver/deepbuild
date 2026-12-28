import type { JsonValue } from '@deepbuild/contracts';
import type { StatePin } from './claim-types.js';

type Obj = Record<string, unknown>;
export interface SpaceTask { workspace: string; task: number; step: 'entered' | 'finished' | 'filed'; source_id: string; link: string; title: string; body: string; criteria: string[]; authors: { handle: string; role: string }[]; updated: string; blocked_by: number[]; issue: number | null; commit: string | null; kept: string | null }
interface Space { id: string; folder: string; name: string }
export interface WorkspaceService {
  open(): Promise<void>;
  make(topic: string, pick?: string, task_ref?: string | null, at?: string): Promise<Space>;
  move(id: string, to: string): Promise<Space | (Space & { repo: string; filed: { task: number; issue: number }[] })>;
  revert(id: string, commit: string): Promise<{ commit: string }>;
  back(id: string): Promise<{ commit: string; task: number; undo: string[] }>;
  task(id: string, params: Obj): Promise<{ task: number; source_id: string }>;
  tasksOf(id: string): Promise<SpaceTask[]>;
  finished(id: string, n: number, commit: string, kept: string): Promise<void>;
  idAt(folder: string): string | undefined;
  land(task: { session: string; cwd: string; task_ref: string; text: string; item?: { title?: string } }): Promise<string | undefined>;
  folderOf(task_ref: string): string | undefined;
  fill(folder: string, handed: Obj): Promise<void>;
  keep(folder: string, task_ref: string): Promise<boolean>;
  pin(task_ref: string, folder: string, requirements: readonly Obj[]): Promise<void>;
  claimState(task_ref: string, folder: string, claim: string): Promise<StatePin | undefined>;
  diff(id: string): Promise<{ diffs: { touch: string; item: string; was: JsonValue; now: JsonValue }[] }>;
  drift(id: string): Promise<{ drifted: string[]; stale: string[]; reran: string[] }>;
  pinned(among: readonly string[]): Promise<string[]>;
  driftAll(): Promise<void>;
}
