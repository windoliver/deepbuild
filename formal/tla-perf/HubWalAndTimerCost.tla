---------------------------- MODULE HubWalAndTimerCost ----------------------------
(***************************************************************************)
(* The hub's cost ledger (#4425): the SQLite transactions a hook burst     *)
(* costs, and the timer wakeups an idle hub costs.                         *)
(*                                                                         *)
(* The record (packages/record/src/index.ts, `batched`) queues stream      *)
(* events and commits them together once its window ends with no hook      *)
(* still on its way in, or once Cap are queued; a FULL event commits the   *)
(* queue first, then itself alone. CommitEach is the planted hub that      *)
(* commits every event on its own.                                         *)
(*                                                                         *)
(* A background job (packages/hub/src/beat.ts) beats while it finds work   *)
(* and parks once Quiet beats in a row find none; an event or a due time   *)
(* gives it work and arms it again. The disk probe is armed only while     *)
(* appends fail. Polling is the planted hub whose jobs run on a fixed      *)
(* interval and whose probe is always armed.                               *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Burst, Cap, Jobs, Quiet, CommitEach, Polling

VARIABLES inflight, queue, fullLeft, streamTxns, fullTxns, sessions, work, beating, quiet, blocked, probe, polled

wal == <<inflight, queue, fullLeft, streamTxns, fullTxns>>
timers == <<sessions, work, beating, quiet, blocked, probe, polled>>
vars == <<wal, timers>>

Idle == sessions = 0 /\ work = {} /\ ~blocked

Init ==
  /\ inflight = Burst /\ queue = 0 /\ fullLeft = 1 /\ streamTxns = 0 /\ fullTxns = 0
  /\ sessions = 0 /\ work = {} /\ beating = Jobs /\ quiet = [j \in Jobs |-> 0]
  /\ blocked = FALSE /\ probe = Polling /\ polled = 0

(* A hook's event is appended: in a commit of its own under CommitEach, else into the queue, which commits at Cap. *)
Intake ==
  /\ inflight > 0
  /\ inflight' = inflight - 1
  /\ IF CommitEach \/ queue + 1 >= Cap
       THEN streamTxns' = streamTxns + 1 /\ queue' = 0
       ELSE queue' = queue + 1 /\ UNCHANGED streamTxns
  /\ UNCHANGED <<fullLeft, fullTxns>> /\ UNCHANGED timers

(* The window ends once no hook is on its way in. *)
WindowEnds ==
  /\ queue > 0 /\ inflight = 0
  /\ queue' = 0 /\ streamTxns' = streamTxns + 1
  /\ UNCHANGED <<inflight, fullLeft, fullTxns>> /\ UNCHANGED timers

(* A FULL event (a verdict) mid-burst commits the queue first, then itself alone. *)
Full ==
  /\ fullLeft = 1 /\ fullLeft' = 0
  /\ IF queue > 0 THEN queue' = 0 /\ streamTxns' = streamTxns + 1 ELSE UNCHANGED <<queue, streamTxns>>
  /\ fullTxns' = fullTxns + 1
  /\ UNCHANGED inflight /\ UNCHANGED timers

SessionStarts == sessions = 0 /\ sessions' = 1 /\ UNCHANGED <<work, beating, quiet, blocked, probe, polled>> /\ UNCHANGED wal
SessionEnds == sessions = 1 /\ sessions' = 0 /\ UNCHANGED <<work, beating, quiet, blocked, probe, polled>> /\ UNCHANGED wal

(* An event or a due time gives a job work, and arms its beat. *)
Wake(j) ==
  /\ j \notin work
  /\ work' = work \cup {j} /\ beating' = beating \cup {j} /\ quiet' = [quiet EXCEPT ![j] = 0]
  /\ UNCHANGED <<sessions, blocked, probe, polled>> /\ UNCHANGED wal

(* A beat that comes after its job's quiet run, on an idle hub, is polling. *)
Beat(j) ==
  /\ j \in beating
  /\ polled' = IF Idle /\ quiet[j] >= Quiet THEN 1 ELSE polled
  /\ IF j \in work
       THEN work' = work \ {j} /\ quiet' = [quiet EXCEPT ![j] = 0] /\ UNCHANGED beating
       ELSE /\ quiet' = [quiet EXCEPT ![j] = IF quiet[j] < Quiet THEN quiet[j] + 1 ELSE Quiet]
            /\ beating' = IF quiet[j] + 1 >= Quiet /\ ~Polling THEN beating \ {j} ELSE beating
            /\ UNCHANGED work
  /\ UNCHANGED <<sessions, blocked, probe>> /\ UNCHANGED wal

(* Appends fail and arm the probe; a probe whose synced write succeeds clears the block and disarms. *)
AppendsFail ==
  /\ ~blocked /\ blocked' = TRUE /\ probe' = TRUE
  /\ UNCHANGED <<sessions, work, beating, quiet, polled>> /\ UNCHANGED wal
Probe ==
  /\ probe
  /\ polled' = IF Idle THEN 1 ELSE polled
  /\ \/ blocked' = FALSE /\ probe' = Polling
     \/ UNCHANGED <<blocked, probe>>
  /\ UNCHANGED <<sessions, work, beating, quiet>> /\ UNCHANGED wal

Next ==
  \/ Intake \/ WindowEnds \/ Full
  \/ SessionStarts \/ SessionEnds \/ AppendsFail \/ Probe
  \/ \E j \in Jobs : Wake(j) \/ Beat(j)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ inflight \in 0..Burst /\ queue \in 0..Burst /\ fullLeft \in 0..1
  /\ beating \subseteq Jobs /\ work \subseteq Jobs
  /\ blocked \in BOOLEAN /\ probe \in BOOLEAN /\ polled \in 0..1

BatchedWalCommits == streamTxns <= 2

FullCommitsAlone == fullTxns = 1 - fullLeft

ZeroIdlePolling == polled = 0
====================================================================================
