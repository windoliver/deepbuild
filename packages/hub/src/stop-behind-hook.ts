import type { recordHeld } from './stop-held.js';
import { ulidTime, type HookMeta } from './wire.js';

const STOP_BEHIND_ITS_HOOK = "DeepBuild hasn't judged this stop yet: its hook is still waiting behind the hooks before it. Its claim is made once the hook is in the record, and its verdict lands then.";

type Held = Parameters<typeof recordHeld>[1];
interface BehindItsHook { judgeLater: () => Promise<void>; held: (r: Held) => Promise<void>; now: () => number; stepped: number }

export async function stopBehindItsHook(meta: HookMeta, hooked: Promise<unknown> | undefined, until: number, o: BehindItsHook): Promise<{ message: string } | undefined> {
  if (meta.event !== 'Stop' || !hooked) {
    await hooked;
    return undefined;
  }
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<false>((done) => { timer = setTimeout(() => done(false), Math.max(0, until - Date.now())); });
  const inTime = await Promise.race([hooked.then(() => true, () => true), late]).finally(() => clearTimeout(timer));
  if (inTime || meta.event === 'Stop') return undefined;
  const replyAt = o.now();
  await o.held({ session: meta.session, stop: meta.id, claim: null, stopAt: ulidTime(meta.id) + o.stepped, readyAt: replyAt, replyAt, questionMs: 0, codeChanging: false, budgetCost: [] }).catch(() => undefined);
  void hooked.then(o.judgeLater).catch(() => undefined);
  return { message: STOP_BEHIND_ITS_HOOK };
}
