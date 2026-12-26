// Forge observation and credentials. Gate and session identities remain separate capabilities.
import type { Fetch, Graphql } from './issue-source.js';
import type { Pr } from './pr-links.js';
import type { Raw } from './ready.js';

export const authEnv = (token: string | undefined): NodeJS.ProcessEnv => ({
  GIT_TERMINAL_PROMPT: '0', ...(token ? { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.extraHeader', GIT_CONFIG_VALUE_0: `Authorization: Basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}` } : {}),
});
export interface AppKey { app_id: number; key(): Promise<string | undefined> }
interface ForgeSession { id: string; agent: string; cwd: string }
export interface ForgeObserver { verdicts(): void; pass(): Promise<boolean>; trusted(repo: string, cwd: string, sha: string, landing?: { main: string; from?: { repo: string; branch: string } | undefined }): Promise<boolean> }
interface ForgeOptions {
  api: string;
  reads(): Promise<string | undefined>;
  posts(repo: string): Promise<string | undefined>;
  comments?(repo: string): Promise<string | undefined>;
  evidence?: { store: { get(sha: string): Promise<{ sealed?: true; parts?: readonly string[]; license: { allows: readonly ('export' | 'report' | 'post')[] } } | undefined> }; dir: string };
  settings(): { delivery: Record<string, unknown>; screenshots?: Record<string, unknown>; yours: string[] };
  raw(query: string, params?: (string | number | null)[]): Promise<unknown[]>;
  sessions(): ForgeSession[];
  unguarded(session: ForgeSession | undefined, data: { ref: string; commit: string; pusher: string | null; call: string | null; command: string | null }): Promise<void>;
  pushed(repo: string, change: { ref: string; commit: string; pusher: string | null }): Promise<void>;
  hear(session: ForgeSession, text: string): void;
  state: string;
  snapshots: string;
  plant?: 'posts-on-head' | 'unguarded-marks-every-push' | 'unguarded-marks-none';
}
export interface SessionCredentials {
  repoOf(remote: string): string | undefined;
  sessionToken(api: string, app: AppKey, repo: string, statuses?: boolean): Promise<{ token: string; login: string | null }>;
  revoke(api: string, token: string): Promise<void>;
}
interface ForgeCall { method?: string; token?: string | undefined; body?: unknown; signal?: AbortSignal }
export interface ForgeReads {
  pullFor(repo: string, branch: string): Promise<string | null | undefined>;
  pull(pr: Pr): Promise<{ state: 'open' | 'checks running' | 'merged' | 'released'; closes: number | undefined } | undefined>;
  nextIssue(pr: Pr, issue: number): Promise<{ number: number; url: string } | null>;
  ready(repo: string): Promise<Raw | undefined>;
}
export interface ForgeProvider extends SessionCredentials {
  open(options: ForgeOptions): ForgeObserver;
  gateTokens(api: string, app: () => AppKey | undefined, landing?: boolean): (repo: string) => Promise<string | undefined>;
  request(api: string, path: string, call: ForgeCall): Promise<Response>;
  reads(api: string, token: string | undefined): ForgeReads;
  issues(api: string, token: string | undefined, signal?: AbortSignal): Fetch;
  graphql(api: string, token: string | undefined): Graphql;
}
