# 0118: a rule counts as told once its hook took the reply

Decisions in `packages/hub/src/rules-heard.ts`, `server.ts`, `core.ts` and `session-memory.ts`.

A session hears each of your rules once. The hub used to mark a rule as told when it had worked out the reply. deep-hook waits 20 ms for the hub and then lets the call run, so on a busy machine some replies reach nobody, and those sessions never heard the rule. The main thread says path rules itself, so no call waits for the core thread, and it still does.

- **Each told rule names the hook whose reply carried it.** It is marked at once, so two calls sent together say it once. The mark goes when that hook turns out to have left without the reply, and the session's next call or prompt carries the rule again.
- **Two signs say that a hook left.** Its socket closed before the reply was written, or the write failed. Or its line came back from the spool marked late. The second sign is needed because a reply that was written and never read closes like one that was read.
- **The late line can come first.** The hub may read it while it still works on that hook's reply. So the main thread and the core thread each remember a late hook for a minute, and a reply to it counts as not taken.
- **A late start takes back every rule carried before it.** A compaction whose hook gave up still emptied the agent's context. Hook IDs sort by time, so the hub drops the rules carried by older hooks and keeps those carried since.
- **A denied call told nothing.** A deny takes the place of the reply that held the rule, whether the gate or an extension denied the call.
- **A path rule's delivery is recorded after its hook took it.** The record is append-only. When a reply was written and never read, that one delivery stays, next to the reading that says the hook was let through late.
