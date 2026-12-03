---- MODULE MultiDeviceAndChannels ----
EXTENDS Integers, FiniteSets

CONSTANTS Locked, Synced, CheckLive, Sever, Keep, KeepTimedOut

Parts == {"invite", "revoke", "channel"}
Redeemers == {"r1", "r2"}
Socks == {"s1", "s2"}
Cards == {1, 2}

VARIABLES
  part,
  live, disk, seen, pc, cut, inviteRedeems,
  cred, open, phase, frames, servedAfterRevoke,
  drawn, inflight, sending, acked, ackedBefore, everTried, restarts, resentAcked, maxRev, revDropped,
  ramTried, ramSent, ramDrawn, ramChanges, diskTried, diskSent, diskDrawn, diskChanges

inviteVars == <<live, disk, seen, pc, cut, inviteRedeems>>
revokeVars == <<cred, open, phase, frames, servedAfterRevoke>>
ram == <<ramTried, ramSent, ramDrawn, ramChanges>>
kept == <<diskTried, diskSent, diskDrawn, diskChanges>>
channelVars == <<drawn, inflight, sending, acked, ackedBefore, everTried, restarts, resentAcked, maxRev, revDropped, ram, kept>>
vars == <<part, inviteVars, revokeVars, channelVars>>

InviteInit ==
  /\ live = TRUE
  /\ disk = TRUE
  /\ seen = [r \in Redeemers |-> FALSE]
  /\ pc = [r \in Redeemers |-> "idle"]
  /\ cut = FALSE
  /\ inviteRedeems = 0

Spend(r) ==
  /\ inviteRedeems' = inviteRedeems + 1
  /\ live' = FALSE
  /\ disk' = IF Synced THEN FALSE ELSE disk

AtomicRedeem(r) ==
  /\ Locked
  /\ pc[r] = "idle"
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ IF live THEN Spend(r) ELSE UNCHANGED <<live, disk, inviteRedeems>>
  /\ UNCHANGED <<seen, cut>>

ReadInvite(r) ==
  /\ ~Locked
  /\ pc[r] = "idle"
  /\ seen' = [seen EXCEPT ![r] = live]
  /\ pc' = [pc EXCEPT ![r] = "read"]
  /\ UNCHANGED <<live, disk, cut, inviteRedeems>>

WriteInvite(r) ==
  /\ ~Locked
  /\ pc[r] = "read"
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ IF seen[r] THEN Spend(r) ELSE UNCHANGED <<live, disk, inviteRedeems>>
  /\ UNCHANGED <<seen, cut>>

Flush ==
  /\ disk # live
  /\ disk' = live
  /\ UNCHANGED <<live, seen, pc, cut, inviteRedeems>>

PowerCut ==
  /\ ~cut
  /\ cut' = TRUE
  /\ live' = disk
  /\ pc' = [r \in Redeemers |-> IF pc[r] = "read" THEN "idle" ELSE pc[r]]
  /\ UNCHANGED <<disk, seen, inviteRedeems>>

InviteNext ==
  \/ \E r \in Redeemers : AtomicRedeem(r) \/ ReadInvite(r) \/ WriteInvite(r)
  \/ Flush
  \/ PowerCut

RevokeInit ==
  /\ cred = TRUE
  /\ open = Socks
  /\ phase = "live"
  /\ frames = 0
  /\ servedAfterRevoke = 0

Frame(s) ==
  /\ s \in open
  /\ frames < 3
  /\ frames' = frames + 1
  /\ IF CheckLive /\ ~cred
       THEN /\ open' = {}
            /\ UNCHANGED servedAfterRevoke
       ELSE /\ servedAfterRevoke' = servedAfterRevoke + (IF cred THEN 0 ELSE 1)
            /\ UNCHANGED open
  /\ UNCHANGED <<cred, phase>>

CoreRevoke ==
  /\ phase = "live"
  /\ cred' = FALSE
  /\ phase' = "revoked"
  /\ UNCHANGED <<open, frames, servedAfterRevoke>>

RevokeReplies ==
  /\ phase = "revoked"
  /\ phase' = "done"
  /\ open' = IF Sever THEN {} ELSE open
  /\ UNCHANGED <<cred, frames, servedAfterRevoke>>

RevokeNext == (\E s \in Socks : Frame(s)) \/ CoreRevoke \/ RevokeReplies

ChannelInit ==
  /\ drawn = 1
  /\ inflight = FALSE
  /\ sending = 0
  /\ acked = {}
  /\ ackedBefore = {}
  /\ everTried = FALSE
  /\ restarts = 0
  /\ resentAcked = 0
  /\ maxRev = 0
  /\ revDropped = FALSE
  /\ ramTried = FALSE /\ ramSent = 0 /\ ramDrawn = 0 /\ ramChanges = 0
  /\ diskTried = FALSE /\ diskSent = 0 /\ diskDrawn = 0 /\ diskChanges = 0

Durable == Keep # "none"

StartSend ==
  /\ ~inflight
  /\ ramSent # drawn
  /\ LET changes == IF ramDrawn = 0 \/ ramDrawn = drawn THEN ramChanges ELSE ramChanges + 1
         rev == 1 + changes
     IN /\ ramDrawn' = drawn
        /\ ramChanges' = changes
        /\ diskDrawn' = IF Durable THEN drawn ELSE diskDrawn
        /\ diskChanges' = IF Durable THEN changes ELSE diskChanges
        /\ maxRev' = IF rev > maxRev THEN rev ELSE maxRev
        /\ revDropped' = (revDropped \/ rev < maxRev)
  /\ inflight' = TRUE
  /\ sending' = drawn
  /\ ramTried' = TRUE
  /\ diskTried' = IF Keep = "before" THEN TRUE ELSE diskTried
  /\ everTried' = TRUE
  /\ resentAcked' = resentAcked + (IF drawn \in ackedBefore THEN 1 ELSE 0)
  /\ UNCHANGED <<drawn, acked, ackedBefore, restarts, ramSent, diskSent>>

Delivered ==
  /\ inflight
  /\ inflight' = FALSE
  /\ acked' = acked \cup {sending}
  /\ ramSent' = sending
  /\ diskSent' = IF Durable THEN sending ELSE diskSent
  /\ diskTried' = IF Durable THEN TRUE ELSE diskTried
  /\ UNCHANGED <<drawn, sending, ackedBefore, everTried, restarts, resentAcked, maxRev, revDropped, ramTried, ramDrawn, ramChanges, diskDrawn, diskChanges>>

TimedOut ==
  /\ inflight
  /\ inflight' = FALSE
  /\ acked' \in {acked, acked \cup {sending}}
  /\ diskTried' = IF Durable THEN TRUE ELSE diskTried
  /\ diskSent' = IF Durable /\ KeepTimedOut THEN sending ELSE diskSent
  /\ UNCHANGED <<drawn, sending, ackedBefore, everTried, restarts, resentAcked, maxRev, revDropped, ram, diskDrawn, diskChanges>>

Redraw ==
  /\ drawn = 1
  /\ drawn' = 2
  /\ UNCHANGED <<inflight, sending, acked, ackedBefore, everTried, restarts, resentAcked, maxRev, revDropped, ram, kept>>

Restart ==
  /\ restarts < 1
  /\ restarts' = restarts + 1
  /\ inflight' = FALSE
  /\ ackedBefore' = acked
  /\ ramTried' = diskTried /\ ramSent' = diskSent /\ ramDrawn' = diskDrawn /\ ramChanges' = diskChanges
  /\ UNCHANGED <<drawn, sending, acked, everTried, resentAcked, maxRev, revDropped, kept>>

ChannelNext == StartSend \/ Delivered \/ TimedOut \/ Redraw \/ Restart

Init ==
  /\ part \in Parts
  /\ InviteInit
  /\ RevokeInit
  /\ ChannelInit

Next ==
  \/ part = "invite" /\ InviteNext /\ UNCHANGED <<part, revokeVars, channelVars>>
  \/ part = "revoke" /\ RevokeNext /\ UNCHANGED <<part, inviteVars, channelVars>>
  \/ part = "channel" /\ ChannelNext /\ UNCHANGED <<part, inviteVars, revokeVars>>

Spec == Init /\ [][Next]_vars

SingleUseInviteAtomic == inviteRedeems <= 1

ImmediateRevocationDisconnect ==
  /\ servedAfterRevoke = 0
  /\ phase = "done" => open = {}

NoDuplicateChannelSendOnRestart ==
  /\ resentAcked = 0
  /\ ~revDropped
  /\ everTried => ramTried

====
