import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const HERE = fileURLToPath(new URL('./', import.meta.url));

export const corpusText = (path: string): string => readFileSync(`${ROOT}adapters/corpus/${path}`, 'utf8');
export const fixtureText = (path: string): string => readFileSync(`${HERE}fixtures/${path}`, 'utf8');

export const CLAUDE_OWN_ROUTE = { ANTHROPIC_AUTH_TOKEN: false, CLAUDE_CODE_USE_BEDROCK: false, CLAUDE_CODE_USE_VERTEX: false, ANTHROPIC_BASE_URL: false };
export const CLAUDE_LOCAL_LISTENER_ROUTE = { ...CLAUDE_OWN_ROUTE, ANTHROPIC_BASE_URL: true };
export const CLAUDE_PLAN_BILLING = { ANTHROPIC_API_KEY: false };
export const CLAUDE_API_KEY_BILLING = { ANTHROPIC_API_KEY: true };
export const CODEX_OWN_ROUTE = { OPENAI_BASE_URL: false, model_provider: false };
export const CODEX_PLAN_BILLING = { OPENAI_API_KEY: false };

export interface SessionInput {
  session: string;
  agent: 'claude-code' | 'codex';
  account: string | null;
  start: { route: Record<string, boolean>; billing: Record<string, boolean> } | null;
  transcripts: string[];
}

export const claudePlanSession = (session: string, account: string, transcripts: string[]): SessionInput =>
  ({ session, agent: 'claude-code', account, start: { route: CLAUDE_OWN_ROUTE, billing: CLAUDE_PLAN_BILLING }, transcripts });
export const claudeApiKeySession = (session: string, account: string, transcripts: string[]): SessionInput =>
  ({ session, agent: 'claude-code', account, start: { route: CLAUDE_OWN_ROUTE, billing: CLAUDE_API_KEY_BILLING }, transcripts });
export const claudeLocalListenerSession = (session: string, account: string, transcripts: string[]): SessionInput =>
  ({ session, agent: 'claude-code', account, start: { route: CLAUDE_LOCAL_LISTENER_ROUTE, billing: CLAUDE_PLAN_BILLING }, transcripts });
export const codexPlanSession = (session: string, account: string, transcripts: string[]): SessionInput =>
  ({ session, agent: 'codex', account, start: { route: CODEX_OWN_ROUTE, billing: CODEX_PLAN_BILLING }, transcripts });

export const SUBAGENT_308 = '2c362a08-f8fa-47fd-9521-6ac80ef93454';
export const COMPACT_308 = '02f45d93-997e-4ca5-97b5-b072fda443b2';
export const CRASH_308 = 'b2e18afc-18c3-48a7-a6bc-d4febe4363d1';
export const SUBAGENT_304 = 'claude-code-2.1.304-subagent';
export const SUBAGENT_299 = 'claude-code-2.1.299-subagent';
export const CRASH_MID_TURN = '6d1f0c2e-8a47-4b8e-9d55-2f3a7c1e0b64';
export const LOCAL_LISTENER = '4b7e2d90-1c3a-4f6e-8a21-0d9c5e7f3b18';
export const CODEX_THREAD = '01a1581d-622c-7322-ac93-4b40cc111d91';

export const subagentSession308 = (withSubagentFile: boolean): SessionInput => claudePlanSession(SUBAGENT_308, 'acct-1', [
  corpusText('claude-code/2.1.308/subagent/transcript.jsonl'),
  ...(withSubagentFile ? [fixtureText('claude-code/2.1.308/subagent/subagents/agent-aa655931df71547ef.jsonl')] : []),
]);
