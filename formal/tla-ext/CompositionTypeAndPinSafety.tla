---- MODULE CompositionTypeAndPinSafety ----
EXTENDS Naturals, FiniteSets

CONSTANTS VerifyDigests, HoldPreferred, FullGraph, RunUnloaded

None == "none"

Matches(r) ==
  IF ~r.keeps THEN ~VerifyDigests \/ ~r.states
  ELSE r.states /\ r.equal

Rows == [keeps : BOOLEAN, states : BOOLEAN, equal : BOOLEAN]

Pieces == {"alpha", "x", "y"}
Closure(E) ==
  LET two == {<<a, c>> \in Pieces \X Pieces : \E b \in Pieces : <<a, b>> \in E /\ <<b, c>> \in E}
      three == {<<a, d>> \in Pieces \X Pieces : \E b \in Pieces : <<a, b>> \in two /\ <<b, d>> \in E}
  IN E \cup two \cup three
HasCycle(E) == \E p \in Pieces : <<p, p>> \in Closure(E)
CycleThrough(E, p) == <<p, p>> \in Closure(E)
XReads(alphaMatches) == IF alphaMatches THEN "alpha" ELSE "y"
Edges(alphaMatches) == {<<"y", "x">>, <<"x", XReads(alphaMatches)>>}

Users == {"u1", "u2"}

VARIABLES
  row, wired,
  pref, other, to, pinPhase, silent,
  alphaMatches, edges,
  loaded, passes, rows, upgraded

vars == <<row, wired, pref, other, to, pinPhase, silent, alphaMatches, edges, loaded, passes, rows, upgraded>>
DigestVars == <<row, wired>>
PinVars == <<pref, other, to, pinPhase, silent>>
CycleVars == <<alphaMatches, edges>>
ContractVars == <<loaded, passes, rows, upgraded>>

Resolve(p, o) == IF p THEN "pref" ELSE IF o THEN "other" ELSE None

Init ==
  /\ row \in Rows
  /\ wired = FALSE
  /\ pref = TRUE
  /\ other \in BOOLEAN
  /\ to = "pref"
  /\ pinPhase = "running"
  /\ silent = FALSE
  /\ alphaMatches = TRUE
  /\ edges = Edges(TRUE)
  /\ loaded \in [Users -> BOOLEAN]
  /\ passes \in [Users -> BOOLEAN]
  /\ rows = {}
  /\ upgraded = FALSE

Wire ==
  /\ ~wired
  /\ Matches(row)
  /\ wired' = TRUE
  /\ UNCHANGED <<row, PinVars, CycleVars, ContractVars>>

UpgradePreferred ==
  /\ pinPhase = "running" /\ pref
  /\ IF HoldPreferred /\ other
     THEN pinPhase' = "refused" /\ UNCHANGED <<pref, to, silent>>
     ELSE /\ pref' = FALSE
          /\ to' = Resolve(FALSE, other)
          /\ silent' = (Resolve(FALSE, other) = "other")
          /\ pinPhase' = "upgraded"
  /\ UNCHANGED <<other, DigestVars, CycleVars, ContractVars>>

DisablePreferred ==
  /\ pinPhase = "running"
  /\ IF HoldPreferred /\ other
     THEN pinPhase' = "asking" /\ UNCHANGED <<pref, to, silent>>
     ELSE /\ pref' = FALSE
          /\ to' = Resolve(FALSE, other)
          /\ silent' = (Resolve(FALSE, other) = "other")
          /\ pinPhase' = "removed"
  /\ UNCHANGED <<other, DigestVars, CycleVars, ContractVars>>

Answer ==
  /\ pinPhase = "asking"
  /\ \/ /\ pref' = FALSE /\ to' = Resolve(FALSE, other) /\ pinPhase' = "removed"
     \/ /\ pinPhase' = "kept" /\ UNCHANGED <<pref, to>>
  /\ UNCHANGED <<other, silent, DigestVars, CycleVars, ContractVars>>

ReplacePreferred ==
  /\ pinPhase = "running" /\ other
  /\ pref' = FALSE /\ to' = "other" /\ pinPhase' = "replaced"
  /\ UNCHANGED <<other, silent, DigestVars, CycleVars, ContractVars>>

InstallAlpha ==
  /\ alphaMatches
  /\ \E m \in BOOLEAN :
       LET after == Edges(m)
           refused == IF FullGraph THEN HasCycle(after) ELSE CycleThrough(after, "alpha")
       IN /\ ~refused
          /\ alphaMatches' = m
          /\ edges' = after
  /\ UNCHANGED <<DigestVars, PinVars, ContractVars>>

UpgradeProvider ==
  /\ ~upgraded
  /\ upgraded' = TRUE
  /\ \E starts \in [Users -> BOOLEAN] :
       rows' = {[user |-> u,
                 ran |-> loaded[u] \/ (RunUnloaded /\ starts[u]),
                 passed |-> IF loaded[u] \/ (RunUnloaded /\ starts[u]) THEN passes[u] ELSE ~RunUnloaded]
                : u \in Users}
  /\ UNCHANGED <<loaded, passes, DigestVars, PinVars, CycleVars>>

Next ==
  \/ Wire
  \/ UpgradePreferred \/ DisablePreferred \/ Answer \/ ReplacePreferred
  \/ InstallAlpha
  \/ UpgradeProvider

Spec == Init /\ [][Next]_vars

NoUnverifiedDigestBypass == (wired /\ row.states) => (row.keeps /\ row.equal)
NoSilentUntrustedFallback == ~silent
NoIndirectCycle == ~HasCycle(edges)
UnloadedUserNeverMarkedPassed == \A r \in rows : r.passed => (r.ran /\ passes[r.user])
====
