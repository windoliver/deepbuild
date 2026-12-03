---- MODULE RemoteHostAndRootPlan ----
EXTENDS Integers, FiniteSets

CONSTANTS Recover, StartLock, Private, PidRecord, Serialized, Exact

Parts == {"start", "root", "follow"}

Readers == {"you", "other"}
Followers == {"f1", "f2"}
Group(p) == IF p = "old" THEN {"old", "sib"} ELSE {p}

VARIABLES
  part,
  spc, stale, dir, state, units, live, began, exited, execs, view, tries,
  rpc, made, leaked, wrongSaid,
  fpc, lock, record, seen, alive, sibKilled

startVars == <<spc, stale, dir, state, units, live, began, exited, execs, view, tries>>
rootVars == <<rpc, made, leaked, wrongSaid>>
followVars == <<fpc, lock, record, seen, alive, sibKilled>>
vars == <<part, startVars, rootVars, followVars>>

StartInit ==
  /\ spc = "idle"
  /\ stale = FALSE
  /\ dir = FALSE
  /\ state = "none"
  /\ units = 0
  /\ live = FALSE
  /\ began = FALSE
  /\ exited = FALSE
  /\ execs = 0
  /\ view = "none"
  /\ tries = 0

Locked == spc \in {"made", "ran"}

Send ==
  /\ view \in {"none", "not_started"}
  /\ tries < 2
  /\ spc' = "sent"
  /\ stale' = (stale \/ spc = "made")
  /\ view' = "sent"
  /\ tries' = tries + 1
  /\ UNCHANGED <<dir, state, units, live, began, exited, execs>>

Mkdir ==
  /\ spc = "sent"
  /\ IF dir THEN spc' = "ended" /\ UNCHANGED dir ELSE spc' = "made" /\ dir' = TRUE
  /\ UNCHANGED <<stale, state, units, live, began, exited, execs, view, tries>>

SystemdRun ==
  /\ spc = "made"
  /\ spc' = "ran"
  /\ units' = units + 1
  /\ UNCHANGED <<stale, dir, state, live, began, exited, execs, view, tries>>

StaleSystemdRun ==
  /\ stale
  /\ stale' = FALSE
  /\ units' = units + 1
  /\ UNCHANGED <<spc, dir, state, live, began, exited, execs, view, tries>>

EchoStarted ==
  /\ spc = "ran"
  /\ spc' = "ended"
  /\ state' = "started"
  /\ UNCHANGED <<stale, dir, units, live, began, exited, execs, view, tries>>

HostReboots ==
  /\ spc' = IF spc \in {"sent", "made", "ran"} THEN "dead" ELSE spc
  /\ stale' = FALSE
  /\ units' = 0
  /\ live' = FALSE
  /\ UNCHANGED <<dir, state, began, exited, execs, view, tries>>

UnitBegins ==
  /\ units > 0
  /\ units' = units - 1
  /\ live' = TRUE
  /\ began' = TRUE
  /\ execs' = execs + 1
  /\ UNCHANGED <<spc, stale, dir, state, exited, view, tries>>

UnitEnds ==
  /\ live
  /\ live' = FALSE
  /\ exited' = TRUE
  /\ UNCHANGED <<spc, stale, dir, state, units, began, execs, view, tries>>

SshDropBetweenMkdirAndEchoStarted ==
  /\ view = "sent"
  /\ (StartLock => ~Locked)
  /\ CASE ~dir -> view' = "absent" /\ UNCHANGED <<dir, state>>
       [] state /= "none" -> view' = state /\ UNCHANGED <<dir, state>>
       [] ~Recover -> view' = "unknown" /\ UNCHANGED <<dir, state>>
       [] units > 0 \/ live \/ began \/ exited -> view' = "started" /\ state' = "started" /\ UNCHANGED dir
       [] OTHER -> view' = "not_started" /\ dir' = FALSE /\ UNCHANGED state
  /\ UNCHANGED <<spc, stale, units, live, began, exited, execs, tries>>

Start == Send \/ Mkdir \/ SystemdRun \/ StaleSystemdRun \/ EchoStarted \/ HostReboots \/ UnitBegins \/ UnitEnds \/ SshDropBetweenMkdirAndEchoStarted

Mode(f) == IF ~Private THEN Readers ELSE IF f = "receipt" THEN {"you"} ELSE {}
Readable(r, f) == f \in made /\ r \in Mode(f)
Truth == IF rpc \in {"running", "printed"} THEN "running" ELSE rpc
Said ==
  CASE rpc = "ended" /\ (Readable("you", "receipt") \/ Readable("you", "exit")) -> "ended"
    [] Private /\ PidRecord /\ Readable("you", "receipt") -> IF rpc = "crashed" THEN "crashed" ELSE "running"
    [] OTHER -> "empty"

RootInit ==
  /\ rpc = "idle"
  /\ made = {}
  /\ leaked = FALSE
  /\ wrongSaid = FALSE

RootStep(from, to, files) ==
  /\ rpc = from
  /\ rpc' = to
  /\ made' = made \cup files
  /\ UNCHANGED <<leaked, wrongSaid>>

RootRun ==
  \/ RootStep("idle", "made", {"dir"})
  \/ RootStep("made", "copied", {"script"} \cup (IF Private /\ PidRecord THEN {"receipt"} ELSE {}))
  \/ RootStep("copied", "running", {"out", "err"})
  \/ RootStep("running", "printed", {"prints"})
  \/ RootStep("printed", "ended", IF Private THEN {"exit", "receipt"} ELSE {"exit"})
  \/ RootStep("running", "crashed", {})
  \/ RootStep("printed", "crashed", {})

LocalUserReadsRootOutput ==
  /\ \E f \in made : Readable("other", f)
  /\ leaked' = TRUE
  /\ UNCHANGED <<rpc, made, wrongSaid>>

Ran ==
  /\ rpc \in {"running", "printed", "crashed", "ended"}
  /\ wrongSaid' = (wrongSaid \/ Said /= Truth)
  /\ UNCHANGED <<rpc, made, leaked>>

Root == RootRun \/ LocalUserReadsRootOutput \/ Ran

FollowInit ==
  /\ fpc = [r \in Followers |-> "idle"]
  /\ lock = "none"
  /\ record = "old"
  /\ seen = [r \in Followers |-> "none"]
  /\ alive = {"old", "sib"}
  /\ sibKilled = FALSE

FStep(r, from, to) == fpc[r] = from /\ fpc' = [fpc EXCEPT ![r] = to]

Reconnect(r) ==
  /\ FStep(r, "idle", "locked")
  /\ IF Serialized THEN lock = "none" /\ lock' = r ELSE UNCHANGED lock
  /\ alive' = alive \cup {r}
  /\ UNCHANGED <<record, seen, sibKilled>>

ReadFollower(r) ==
  /\ FStep(r, "locked", "read")
  /\ seen' = [seen EXCEPT ![r] = record]
  /\ UNCHANGED <<lock, record, alive, sibKilled>>

KillFollower(r) ==
  /\ FStep(r, "read", "killed")
  /\ LET gone == IF Exact THEN {seen[r]} ELSE Group(seen[r]) IN
       /\ alive' = alive \ gone
       /\ sibKilled' = (sibKilled \/ "sib" \in gone)
  /\ UNCHANGED <<lock, record, seen>>

RecordFollower(r) ==
  /\ FStep(r, "killed", "streaming")
  /\ record' = r
  /\ lock' = IF lock = r THEN "none" ELSE lock
  /\ UNCHANGED <<seen, alive, sibKilled>>

Follow == \E r \in Followers : Reconnect(r) \/ ReadFollower(r) \/ KillFollower(r) \/ RecordFollower(r)

Init == part \in Parts /\ StartInit /\ RootInit /\ FollowInit
Next ==
  \/ part = "start" /\ Start /\ UNCHANGED <<part, rootVars, followVars>>
  \/ part = "root" /\ Root /\ UNCHANGED <<part, startVars, followVars>>
  \/ part = "follow" /\ Follow /\ UNCHANGED <<part, startVars, rootVars>>
Spec == Init /\ [][Next]_vars

NoStrandedRemoteToken == ~(view = "unknown" /\ dir /\ units = 0 /\ ~began)
StartsAtMostOnce == execs <= 1
RootPlanOutputsPrivate == ~leaked
RanReadsRootPlan == ~wrongSaid
SafeFollowerReconnect ==
  /\ ~sibKilled
  /\ (\A r \in Followers : fpc[r] = "streaming") => Cardinality(alive \cap {"old", "f1", "f2"}) = 1
====
