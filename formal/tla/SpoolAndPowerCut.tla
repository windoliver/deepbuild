---- MODULE SpoolAndPowerCut ----
EXTENDS Integers, FiniteSets

CONSTANTS Recheck, Gate, SyncBeforeRemoval

Hooks == {"h1", "h2"}
Inodes == 1..3
MaxTries == 3

VARIABLES name, contents, wpc, fd, tries, hpc, cur, todo, seen, recorded, durable, effects, durableEffects, crashes, cuts

writerVars == <<wpc, fd, tries>>
hubVars == <<hpc, cur, todo, seen>>
recordVars == <<recorded, durable, effects, durableEffects>>
vars == <<name, contents, writerVars, hubVars, recordVars, crashes, cuts>>

Init ==
  /\ name = [i \in Inodes |-> "free"]
  /\ contents = [i \in Inodes |-> {}]
  /\ wpc = [h \in Hooks |-> "idle"]
  /\ fd = [h \in Hooks |-> 0]
  /\ tries = [h \in Hooks |-> 0]
  /\ hpc = "idle"
  /\ cur = 0
  /\ todo = {}
  /\ seen = {}
  /\ recorded = {}
  /\ durable = {}
  /\ effects = [h \in Hooks |-> 0]
  /\ durableEffects = [h \in Hooks |-> 0]
  /\ crashes = 0
  /\ cuts = 0

WriterOpen(h) ==
  /\ wpc[h] = "idle"
  /\ tries[h] < MaxTries
  /\ \/ \E i \in Inodes :
          /\ name[i] = "live"
          /\ fd' = [fd EXCEPT ![h] = i]
          /\ UNCHANGED name
     \/ /\ ~\E i \in Inodes : name[i] = "live"
        /\ \E i \in Inodes :
             /\ name[i] = "free"
             /\ name' = [name EXCEPT ![i] = "live"]
             /\ fd' = [fd EXCEPT ![h] = i]
  /\ wpc' = [wpc EXCEPT ![h] = "opened"]
  /\ tries' = [tries EXCEPT ![h] = @ + 1]
  /\ UNCHANGED <<contents, hubVars, recordVars, crashes, cuts>>

WriterWrite(h) ==
  /\ wpc[h] = "opened"
  /\ contents' = [contents EXCEPT ![fd[h]] = @ \cup {h}]
  /\ wpc' = [wpc EXCEPT ![h] = "written"]
  /\ UNCHANGED <<name, fd, tries, hubVars, recordVars, crashes, cuts>>

WriterCheck(h) ==
  /\ wpc[h] = "written"
  /\ wpc' = [wpc EXCEPT ![h] =
       IF ~Recheck \/ name[fd[h]] = "live" THEN "done"
       ELSE IF tries[h] < MaxTries THEN "idle" ELSE "gaveup"]
  /\ UNCHANGED <<name, contents, fd, tries, hubVars, recordVars, crashes, cuts>>

HubRename ==
  /\ hpc = "idle"
  /\ \E i \in Inodes :
       /\ name[i] = "live"
       /\ name' = [name EXCEPT ![i] = "moved"]
  /\ UNCHANGED <<contents, writerVars, hubVars, recordVars, crashes, cuts>>

HubPick ==
  /\ hpc = "idle"
  /\ \E i \in Inodes :
       /\ name[i] = "moved"
       /\ cur' = i
  /\ hpc' = "picked"
  /\ UNCHANGED <<name, contents, writerVars, todo, seen, recordVars, crashes, cuts>>

HubRead ==
  /\ hpc = "picked"
  /\ todo' = contents[cur]
  /\ seen' = contents[cur]
  /\ hpc' = "replaying"
  /\ UNCHANGED <<name, contents, writerVars, cur, recordVars, crashes, cuts>>

HubReplayLine ==
  /\ hpc = "replaying"
  /\ \E h \in todo :
       /\ todo' = todo \ {h}
       /\ recorded' = recorded \cup {h}
       /\ effects' = [effects EXCEPT ![h] = IF Gate /\ h \in recorded THEN @ ELSE @ + 1]
  /\ UNCHANGED <<name, contents, writerVars, hpc, cur, seen, durable, durableEffects, crashes, cuts>>

HubSync ==
  /\ hpc = "replaying"
  /\ todo = {}
  /\ hpc' = "synced"
  /\ IF SyncBeforeRemoval
       THEN /\ durable' = recorded
            /\ durableEffects' = effects
       ELSE UNCHANGED <<durable, durableEffects>>
  /\ UNCHANGED <<name, contents, writerVars, cur, todo, seen, recorded, effects, crashes, cuts>>

HubReadAgain ==
  /\ hpc = "synced"
  /\ ~(contents[cur] \subseteq seen)
  /\ todo' = contents[cur] \ seen
  /\ seen' = contents[cur]
  /\ hpc' = "replaying"
  /\ UNCHANGED <<name, contents, writerVars, cur, recordVars, crashes, cuts>>

HubRemove ==
  /\ hpc = "synced"
  /\ contents[cur] \subseteq seen
  /\ name' = [name EXCEPT ![cur] = "gone"]
  /\ hpc' = "idle"
  /\ UNCHANGED <<contents, writerVars, cur, todo, seen, recordVars, crashes, cuts>>

HubCrash ==
  /\ crashes < 1
  /\ hpc # "idle"
  /\ crashes' = crashes + 1
  /\ hpc' = "idle"
  /\ todo' = {}
  /\ UNCHANGED <<name, contents, writerVars, cur, seen, recordVars, cuts>>

PowerCut ==
  /\ cuts < 1
  /\ cuts' = cuts + 1
  /\ hpc' = "idle"
  /\ todo' = {}
  /\ recorded' = durable
  /\ effects' = durableEffects
  /\ UNCHANGED <<name, contents, writerVars, cur, seen, durable, durableEffects, crashes>>

Next ==
  \/ \E h \in Hooks : WriterOpen(h) \/ WriterWrite(h) \/ WriterCheck(h)
  \/ HubRename \/ HubPick \/ HubRead \/ HubReplayLine \/ HubSync \/ HubReadAgain \/ HubRemove
  \/ HubCrash \/ PowerCut

Spec == Init /\ [][Next]_vars

NoLostSpooledEvent ==
  \A h \in Hooks :
    wpc[h] = "done" =>
      \/ h \in recorded
      \/ \E i \in Inodes : name[i] \in {"live", "moved"} /\ h \in contents[i]

AtMostOnceSideEffects == \A h \in Hooks : effects[h] <= 1
====
