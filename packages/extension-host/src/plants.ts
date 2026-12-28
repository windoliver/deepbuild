import type { BuildPlant } from './job-kinds.js';
import type { JoinPlant } from './replies.js';
import type { TerminalPlant } from './terminals.js';

export type Plant = 'hub-unless-agent-built' | 'grants-only-in-record-query' | 'first-party-appends-every-kind'
  | 'context-as-text' | 'writer-from-arguments' | JoinPlant | 'stop-provider-first'
  | 'both-adapters-deliver' | 'first-to-bind-owns' | 'refuses-only-the-ring' | 'trusts-envelope-digest'
  | 'skips-kind-declare' | 'drops-mode' | 'holder-from-arguments' | 'declares-kind-on-first-lease'
  | 'close-stops-every-host' | 'narrower-grant-implies-run-as-you' | 'revoke-keeps-running' | 'revoke-stops-programs-only'
  | 'input-from-any-writer' | 'piece-writes-input' | 'unwired-method' | BuildPlant
  | 'stable-may-call-preview' | 'rewires-to-newest' | 'lease-grants-one-session-every-replica'
  | 'record-by-grant-words' | 'copies-report-changed' | 'keeps-malformed-verified'
  | 'compares-names-alone' | 'serves-newest-minor' | 'wires-by-name' | 'detaches-silently' | 'optional-reads-empty' | 'call-under-provider-grant'
  | TerminalPlant
  | 'plays-any-seed'
  | 'churn-keeps-every-answer' | 'churn-keeps-every-result' | 'churn-keeps-every-name-set' | 'forgets-request-runs-again'
  | 'failures-never-cleared'
  | 'hands-one-writable-event'
  | 'reads-files-at-start-only' | 'grants-host-unasked'
  | 'keeps-schedule-timer' | 'binds-chord-each-load' | 'delivers-held-answer' | 'leaves-new-chord-bound' | 'rollback-keeps-registered'
  | 'restores-chords-then-loads' | 'first-failed-unload-ends-close' | 'stop-without-deadline' | 'keeps-failed-leases'
  | 'hold-applies-plugin'
  | 'shown-while-minimized' | 'fetch-under-provider-grant' | 'rollback-drops-rows' | 'reopens-claims-twice';
