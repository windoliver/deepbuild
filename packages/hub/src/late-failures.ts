import type { Standing } from './claim-types.js';
import type { Live } from './session-types.js';
import type { StopJudgingOptions } from './stop-judging-options.js';
import { gatesOff } from './watch.js';
import type { HookMeta } from './wire.js';

interface Judging {
  sentBackFor(claim: string, of: (check: Standing) => boolean): string | undefined;
  questionHolds(session: string): Promise<boolean>;
  prDelivery(judged: Live): Promise<string | null | undefined>;
  stallGate(meta: HookMeta, claim: string, sendBack: string | undefined): Promise<string | undefined>;
}

export class LateFailures {
  private readonly claims = new Map<string, { session: string; checks: readonly string[] }>();

  constructor(private readonly options: Pick<StopJudgingOptions, 'services' | 'state' | 'delivery'>, private readonly judging: Judging) {}

  has(claim: string): boolean { return this.claims.has(claim); }
  delete(claim: string): void { this.claims.delete(claim); }

  async follow(session: string, claim: string, unjudged: readonly string[] = this.options.services.gate.standing(claim).map((c) => c.check)): Promise<void> {
    if (!unjudged.length) return this.delete(claim);
    this.claims.set(claim, { session, checks: unjudged });
    await this.landed(claim);
  }

  async landed(claim: string): Promise<void> {
    const followed = this.claims.get(claim);
    const live = followed && this.options.state().live.get(followed.session);
    if (!followed || !live) return;
    const green = this.options.services.gate.standing(claim).every((c) => c.result === 'PASS' && !c.stale);
    if (!green) return this.options.delivery().offer(followed.session);
    this.claims.delete(claim);
    await this.counted(followed.session, live, claim, undefined).catch(() => undefined);
  }

  atPrompt(session: string): string | undefined {
    const failed = this.failed(session), said = new Set<string>();
    for (const { claim } of failed) this.claims.delete(claim);
    return failed.flatMap((f) => f.sendBack(said) ?? []).join('\n') || undefined;
  }

  async toWake(session: string): Promise<string[]> {
    const live = this.options.state().live.get(session);
    const failed = this.failed(session);
    if (!live || !failed.length || gatesOff(this.options.services.root.dir)) return [];
    if (await this.judging.questionHolds(session) || await this.judging.prDelivery(live) === null) return [];
    const told: string[] = [];
    let said = new Set<string>();
    for (const { claim, sendBack } of failed) {
      this.claims.delete(claim);
      const withThis = new Set(said), unsaid = sendBack(withThis);
      const text = await this.counted(session, live, claim, unsaid).catch(() => unsaid);
      if (!text) continue;
      told.push(text);
      said = withThis;
    }
    return told;
  }

  private failed(session: string): { claim: string; sendBack: (said: Set<string>) => string | undefined }[] {
    return [...this.claims].reverse().flatMap(([claim, followed]) => {
      const late = (c: Standing): boolean => !c.stale && followed.checks.includes(c.check);
      if (followed.session !== session || !this.judging.sentBackFor(claim, late)) return [];
      return [{ claim, sendBack: (said) => this.judging.sentBackFor(claim, (c) => late(c) && !said.has(c.check) && Boolean(said.add(c.check))) }];
    });
  }

  private counted(session: string, live: Live, claim: string, sendBack: string | undefined): Promise<string | undefined> {
    return this.judging.stallGate({ session, agent: live.agent, cwd: live.cwd } as HookMeta, claim, sendBack);
  }
}
