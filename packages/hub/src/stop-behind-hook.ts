import type { HookMeta } from './wire.js';

const STOP_BEHIND_ITS_HOOK = "DeepBuild hasn't judged this stop yet: its hook is still waiting behind the hooks before it. Its claim is made once the hook is in the record, and its verdict lands then.";

export async function stopBehindItsHook(meta: HookMeta, hooked: Promise<unknown> | undefined, until: number, judgeLater: () => Promise<void>): Promise<{ message: string } | undefined> {
  if (meta.event !== 'Stop' || !hooked) {
    await hooked;
    return undefined;
  }
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<false>((done) => { timer = setTimeout(() => done(false), Math.max(0, until - Date.now())); });
  const inTime = await Promise.race([hooked.then(() => true, () => true), late]).finally(() => clearTimeout(timer));
  if (inTime) return undefined;
  void hooked.then(judgeLater).catch(() => undefined);
  return { message: STOP_BEHIND_ITS_HOOK };
}
