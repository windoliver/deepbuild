---- MODULE ModularCleanUnloadAndIsolation ----
EXTENDS Naturals, FiniteSets

CONSTANTS TurnsOff, DropsSchedules, ReleasesLeases, HoldsRemoval, ClearsRoutesOnLoad, SafeReadsAsEmpty, KeepsUnreadable, AnswersAsks

None == "none"

Packages == {"alpha", "beta", "user", "watcher", "projectPackage"}
Providers == {"alpha", "beta"}
Users == {"user", "watcher"}
Required == {"user"}
Installed == Packages \ {"projectPackage"}
Resources == {"schedule", "route", "view", "cadence"}
Files == {"installed", "manifest", "packs"}

ProviderIn(L) == IF "alpha" \in L THEN "alpha" ELSE IF "beta" \in L THEN "beta" ELSE None
Wiring(L) == [u \in Users |-> IF u \in L THEN ProviderIn(L) ELSE None]
Wireable(p, L) == p \in Required => ProviderIn(L) # None

VARIABLES
  mode, disk, core, ask,
  loaded, res, live, lease, pending, stray, edges,
  asking, leftByYourYes, inside

vars == <<mode, disk, core, ask, loaded, res, live, lease, pending, stray, edges, asking, leftByYourYes, inside>>
SafeVars == <<mode, disk, core, ask>>
LoadVars == <<loaded, res, live, lease, pending, stray, edges>>

HeldBy(p) == {u \in (loaded \ {p}) \cap Required : ProviderIn(loaded) = p /\ ProviderIn(loaded \ {p}) = None}

Init ==
  /\ mode \in {"normal", "safe"}
  /\ disk \in IF mode = "safe" THEN [Files -> {"good", "corrupt"}] ELSE {[f \in Files |-> "good"]}
  /\ core = IF mode = "safe" THEN "starting" ELSE "up"
  /\ ask = None
  /\ loaded = {}
  /\ res = [p \in Packages |-> {}]
  /\ live = [p \in Packages |-> FALSE]
  /\ lease = [p \in Packages |-> FALSE]
  /\ pending = [p \in Packages |-> FALSE]
  /\ stray = [p \in Packages |-> FALSE]
  /\ edges = Wiring({})
  /\ asking = None
  /\ leftByYourYes = {}
  /\ inside = 0

LoadNow(p) ==
  /\ loaded' = loaded \cup {p}
  /\ res' = [res EXCEPT ![p] = Resources]
  /\ live' = [live EXCEPT ![p] = TRUE]
  /\ lease' = [lease EXCEPT ![p] = TRUE]
  /\ edges' = IF ClearsRoutesOnLoad THEN Wiring(loaded \cup {p})
              ELSE [u \in Users |-> IF u = p THEN ProviderIn(loaded \cup {p}) ELSE edges[u]]
  /\ leftByYourYes' = IF p \in Providers THEN {} ELSE leftByYourYes
  /\ UNCHANGED <<pending, stray>>

Unload(p) ==
  \E clean \in BOOLEAN :
    /\ loaded' = loaded \ {p}
    /\ edges' = Wiring(loaded \ {p})
    /\ live' = [live EXCEPT ![p] = FALSE]
    /\ res' = [res EXCEPT ![p] = (IF TurnsOff THEN {} ELSE @ \cap {"route"})
                                 \cup (IF DropsSchedules THEN {} ELSE @ \cap {"schedule"})]
    /\ stray' = [stray EXCEPT ![p] = @ \/ ~clean]
    /\ lease' = [lease EXCEPT ![p] = @ /\ ~ReleasesLeases]
    /\ pending' = [pending EXCEPT ![p] = @ \/ (lease[p] /\ ReleasesLeases /\ ~clean)]

Load(p) ==
  /\ p \in Installed \ loaded
  /\ asking = None
  /\ mode = "normal"
  /\ Wireable(p, loaded)
  /\ LoadNow(p)
  /\ UNCHANGED <<SafeVars, asking, inside>>

Disable(p) ==
  /\ asking = None
  /\ p \in loaded \cap Installed
  /\ IF HoldsRemoval /\ HeldBy(p) # {}
     THEN /\ asking' = p
          /\ UNCHANGED <<LoadVars, leftByYourYes>>
     ELSE /\ Unload(p)
          /\ UNCHANGED <<asking, leftByYourYes>>
  /\ UNCHANGED <<SafeVars, inside>>

AnswerRemoval ==
  /\ asking # None
  /\ asking' = None
  /\ \/ /\ Unload(asking)
        /\ leftByYourYes' = leftByYourYes \cup HeldBy(asking)
     \/ UNCHANGED <<LoadVars, leftByYourYes>>
  /\ UNCHANGED <<SafeVars, inside>>

EnterProject ==
  /\ mode = "normal"
  /\ asking = None
  /\ inside < 2
  /\ inside' = inside + 1
  /\ IF "projectPackage" \in loaded
     THEN UNCHANGED <<LoadVars, leftByYourYes>>
     ELSE LoadNow("projectPackage")
  /\ UNCHANGED <<SafeVars, asking>>

LeaveProject ==
  /\ asking = None
  /\ inside > 0
  /\ inside' = inside - 1
  /\ IF inside > 1 THEN UNCHANGED LoadVars ELSE Unload("projectPackage")
  /\ UNCHANGED <<SafeVars, asking, leftByYourYes>>

ProveGone(p) ==
  /\ stray[p]
  /\ stray' = [stray EXCEPT ![p] = FALSE]
  /\ pending' = [pending EXCEPT ![p] = FALSE]
  /\ UNCHANGED <<SafeVars, loaded, res, live, lease, edges, asking, leftByYourYes, inside>>

StopsOnCorruptFile == ~SafeReadsAsEmpty /\ \E f \in Files : disk[f] = "corrupt"

Save(f) ==
  /\ mode = "safe"
  /\ core = "up"
  /\ disk[f] = "corrupt"
  /\ ~KeepsUnreadable
  /\ disk' = [disk EXCEPT ![f] = "overwritten"]
  /\ UNCHANGED <<mode, core, ask, LoadVars, asking, leftByYourYes, inside>>

SafeStart ==
  /\ mode = "safe"
  /\ core = "starting"
  /\ core' = IF StopsOnCorruptFile THEN "stopped" ELSE "up"
  /\ UNCHANGED <<mode, disk, ask, LoadVars, asking, leftByYourYes, inside>>

RaiseAsk ==
  /\ core = "up"
  /\ ask = None
  /\ ask' = "open"
  /\ UNCHANGED <<mode, disk, core, LoadVars, asking, leftByYourYes, inside>>

AnswerAsk ==
  /\ AnswersAsks
  /\ core = "up"
  /\ ask = "open"
  /\ ask' = "answered"
  /\ UNCHANGED <<mode, disk, core, LoadVars, asking, leftByYourYes, inside>>

Next ==
  \/ \E p \in Packages : Load(p) \/ Disable(p) \/ ProveGone(p)
  \/ AnswerRemoval
  \/ EnterProject \/ LeaveProject
  \/ SafeStart \/ RaiseAsk \/ AnswerAsk
  \/ \E f \in Files : Save(f)

Spec == Init /\ [][Next]_vars

FairSpec == Spec /\ WF_vars(SafeStart) /\ WF_vars(RaiseAsk) /\ WF_vars(AnswerAsk)

NoDanglingRequiredDependent == \A u \in loaded \cap Required : ProviderIn(loaded) # None \/ u \in leftByYourYes

ZeroLeakedResourcesOnUnload ==
  /\ \A p \in Packages \ loaded : res[p] = {} /\ ~live[p] /\ ~lease[p]
  /\ \A p \in Packages : pending[p] => stray[p]
  /\ inside = 0 => "projectPackage" \notin loaded

OrderIndependentComposition == edges = Wiring(loaded)

SafeModeRecoveryGuaranteed ==
  mode = "safe" => /\ core # "stopped"
                   /\ loaded = {}
                   /\ \A p \in Packages : res[p] = {} /\ ~live[p]
                   /\ \A f \in Files : disk[f] # "overwritten"

SafeAsksAnswered == mode = "safe" ~> ask = "answered"
====
