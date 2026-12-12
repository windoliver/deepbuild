import type { ReplayPlan } from '@deepbuild/record';
import type { Grant, Launch } from '@deepbuild/supervisor';

export interface RecordedCall {
  tool: string;
  input: unknown;
  result: string;
  error?: boolean;
}
export interface ReplayTask { id: string; at: number; repo: string; commit: string; prompt: string; recording?: RecordedCall[]; work?: boolean }
export interface AgentRun { model: string; prompt: string; cwd: string; env: Record<string, string>; recording?: RecordedCall[] }
export interface Made { tool: string; input: unknown; answered: boolean }
export interface AgentResult { ok: boolean; result?: string; usage?: { input: number; output: number }; calls?: Made[] }
export interface JudgeRequest { model: string; prompt: string; outputs: { label: string; text: string }[] }
export interface Grade { label: string; score: number }
export interface Launcher {
  work(run: AgentRun): Promise<AgentResult>;
  judge(request: JudgeRequest): Promise<Grade[]>;
  planUsed?(): Promise<number | null>;
}
export interface EvalOptions {
  plan: ReplayPlan;
  tasks: ReplayTask[];
  root: string;
  env: Record<string, string | undefined>;
  launcher?: Launcher;
  checkpoint?: (agent: 'claude-code' | 'codex') => Promise<void>;
  signal?: AbortSignal;
  execute?: (launch: Launch, grant: Grant, prompt: string, deadline: number) => Promise<unknown[]>;
  read?: (agent: 'claude-code' | 'codex', model: string, prompt: string, deadline: number) => Promise<unknown[]>;
}
