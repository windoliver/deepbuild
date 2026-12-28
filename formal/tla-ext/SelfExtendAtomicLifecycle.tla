---- MODULE SelfExtendAtomicLifecycle ----
EXTENDS FiniteSets

CONSTANTS Locked, KeepPrevious, Durable, OneWrite

Parts == {"install", "upgrade", "replace"}
Installers == {"A", "B"}
Uses == {<<"A", "B">>, <<"B", "A">>}
Cycle(s) == \E e \in Uses : e[1] \in s /\ e[2] \in s /\ <<e[2], e[1]>> \in Uses
Old == {"O1", "O2"}

VARIABLES
  part,
  ipc, lock, installed,
  upc, entry, prev, pending, folders, serving,
  rpc, disk

installVars == <<ipc, lock, installed>>
upgradeVars == <<upc, entry, prev, pending, folders, serving>>
replaceVars == <<rpc, disk>>
vars == <<part, installVars, upgradeVars, replaceVars>>

InstallInit ==
  /\ ipc = [p \in Installers |-> "idle"]
  /\ lock = "none"
  /\ installed = {}

WireCheck(p) ==
  /\ ipc[p] = "idle"
  /\ Locked => lock = "none"
  /\ IF Cycle(installed \cup {p})
       THEN ipc' = [ipc EXCEPT ![p] = "refused"] /\ UNCHANGED lock
       ELSE ipc' = [ipc EXCEPT ![p] = "checked"] /\ lock' = IF Locked THEN p ELSE lock
  /\ UNCHANGED installed

Commit(p) ==
  /\ ipc[p] = "checked"
  /\ ipc' = [ipc EXCEPT ![p] = "installed"]
  /\ installed' = installed \cup {p}
  /\ lock' = IF lock = p THEN "none" ELSE lock

Install == \E p \in Installers : WireCheck(p) \/ Commit(p)

UpgradeInit ==
  /\ upc = "v1"
  /\ entry = "v1"
  /\ prev = "none"
  /\ pending = FALSE
  /\ folders = {"v1"}
  /\ serving = "v1"

InstallV2 ==
  /\ upc = "v1"
  /\ upc' = "installed"
  /\ entry' = "v2"
  /\ prev' = IF KeepPrevious THEN "v1" ELSE "none"
  /\ pending' = KeepPrevious
  /\ folders' = IF KeepPrevious THEN {"v1", "v2"} ELSE {"v2"}
  /\ UNCHANGED serving

V2Starts ==
  /\ upc \in {"installed", "restarted"}
  /\ entry = "v2"
  /\ upc' = "loading"
  /\ serving' = "v2"
  /\ UNCHANGED <<entry, prev, pending, folders>>

TakeBack ==
  IF pending /\ prev = "v1" /\ "v1" \in folders
    THEN entry' = "v1" /\ prev' = "none" /\ pending' = FALSE /\ folders' = {"v1"} /\ serving' = "v1"
    ELSE serving' = "none" /\ UNCHANGED <<entry, prev, pending, folders>>

V2CrashesOnLoad ==
  /\ upc = "loading"
  /\ upc' = "failed"
  /\ TakeBack

HubKilled ==
  /\ upc \in {"installed", "loading"}
  /\ upc' = "killed"
  /\ serving' = "none"
  /\ pending' = (pending /\ Durable)
  /\ UNCHANGED <<entry, prev, folders>>

HubStarts ==
  /\ upc = "killed"
  /\ upc' = "restarted"
  /\ UNCHANGED <<entry, prev, pending, folders, serving>>

Upgrade == InstallV2 \/ V2Starts \/ V2CrashesOnLoad \/ HubKilled \/ HubStarts

ReplaceInit ==
  /\ rpc = "idle"
  /\ disk = Old

Save(from, to, d) == rpc = from /\ rpc' = to /\ disk' = d

ReplaceSteps ==
  IF OneWrite
    THEN Save("idle", "done", {"N"})
    ELSE \/ Save("idle", "saved", Old \cup {"N"})
         \/ Save("saved", "removed1", {"O2", "N"})
         \/ Save("removed1", "done", {"N"})

ReplaceKilled ==
  /\ rpc \notin {"done", "killed"}
  /\ rpc' = "killed"
  /\ UNCHANGED disk

Replace == ReplaceSteps \/ ReplaceKilled

Init == part \in Parts /\ InstallInit /\ UpgradeInit /\ ReplaceInit
Next ==
  \/ part = "install" /\ Install /\ UNCHANGED <<part, upgradeVars, replaceVars>>
  \/ part = "upgrade" /\ Upgrade /\ UNCHANGED <<part, installVars, replaceVars>>
  \/ part = "replace" /\ Replace /\ UNCHANGED <<part, installVars, upgradeVars>>
Spec == Init /\ [][Next]_vars

GlobalGraphAcyclicUnderConcurrency == ~Cycle(installed)
AtomicRollbackPreservesPrevious == upc = "failed" => (serving = "v1" /\ entry = "v1" /\ "v1" \in folders)
NoPartialMultiReplace == disk \in {Old, {"N"}}
====
