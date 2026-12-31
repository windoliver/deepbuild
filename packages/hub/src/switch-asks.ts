import { canonicalize, sha256Hex } from '@deepbuild/contracts';
import type { GateRecord } from './gate-record.js';
import { DAY } from './hub-shared.js';
import type { StopJudgingOptions } from './stop-judging-options.js';

export type OffSwitch = { name: string; state: 'off' | 'unset' };

/** Asks you once whether a switch the change adds stays off where it's deployed (#325). */
export class SwitchAsks {
  private switching: Promise<unknown> = Promise.resolve();
  constructor(private readonly options: StopJudgingOptions, private readonly gateRecord: GateRecord) {}

  ask(session: string, cwd: string, repo: string, task: string, issue: number, w: OffSwitch, deployed: string): Promise<string> {
    const raised = this.switching.then(async () => {
      const known = (await this.gateRecord.asks()).findLast((a) => a.action.kind === 'switch.off' && a.action.repo === repo && a.action.name === w.name);
      if (known) return known.ask;
      return this.raise(session, cwd, repo, task, issue, w, deployed);
    });
    this.switching = raised.catch(() => undefined);
    return raised;
  }

  private async raise(session: string, cwd: string, repo: string, task: string, issue: number, w: OffSwitch, deployed: string): Promise<string> {
    const agent = this.options.state().live.get(session)?.agent ?? 'claude-code';
    const question = `The change for #${issue} ships behind ${w.name}, which is ${w.state === 'off' ? 'off' : 'unset'} where it's deployed (${deployed}). Does it stay off for now? Then the pull request may say Closes, with a follow-up to turn ${w.name} on.`;
    return this.options.services.asks.raise(this.options.events.connection('core', { session, agent }), 'switch.off', {
      action: { kind: 'switch.off', repo, name: w.name, deployed, task, issue }, kind: 'exception', may_answer: 'trusted_path', question,
      options: [{ id: 'stay-off', label: `${w.name} stays off: close it with a follow-up to turn it on`, decision: 'none' }, { id: 'not-yet', label: "Keep the pull request at Part of until it's on", decision: 'none' }],
      recommended: 'stay-off', deadline: this.options.services.now() + 2 * DAY, fallback: 'you', default: 'not-yet', provisional: false, owner: 'you',
      key: sha256Hex(canonicalize({ kind: 'switch.off', repo, name: w.name })), pinned_to: await this.options.mcp().pinOf(cwd, question),
    });
  }
}
