---- MODULE AgentToolDiscoverability ----
EXTENDS Naturals

CONSTANTS MintsDoc, TakesObjects, DryRunKeepsRev, Calls

Forms == {"object", "string"}

VARIABLES docs, rev, calls, stuck, refusedForm, dryAdvanced

vars == <<docs, rev, calls, stuck, refusedForm, dryAdvanced>>

Init ==
  /\ docs = 0
  /\ rev = 0
  /\ calls = 0
  /\ stuck = FALSE
  /\ refusedForm = FALSE
  /\ dryAdvanced = FALSE

Show(new, form, dry) ==
  /\ calls < Calls
  /\ new \/ docs > 0
  /\ calls' = calls + 1
  /\ IF new /\ ~MintsDoc
       THEN /\ stuck' = TRUE
            /\ UNCHANGED <<docs, rev, refusedForm, dryAdvanced>>
     ELSE IF form = "object" /\ ~TakesObjects
       THEN /\ refusedForm' = TRUE
            /\ UNCHANGED <<docs, rev, stuck, dryAdvanced>>
     ELSE IF dry
       THEN /\ rev' = IF DryRunKeepsRev THEN rev ELSE rev + 1
            /\ dryAdvanced' = (dryAdvanced \/ ~DryRunKeepsRev)
            /\ UNCHANGED <<docs, stuck, refusedForm>>
       ELSE /\ docs' = IF new THEN docs + 1 ELSE docs
            /\ rev' = rev + 1
            /\ UNCHANGED <<stuck, refusedForm, dryAdvanced>>

Done == calls = Calls /\ UNCHANGED vars

Next == (\E new \in BOOLEAN, form \in Forms, dry \in BOOLEAN : Show(new, form, dry)) \/ Done

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ docs \in 0..Calls /\ rev \in 0..Calls /\ calls \in 0..Calls
  /\ stuck \in BOOLEAN /\ refusedForm \in BOOLEAN /\ dryAdvanced \in BOOLEAN

CanMintNewDocWithoutPreMint == ~stuck

AcceptsNativeJsonObjects == ~refusedForm

DryRunKeepsRevision == ~dryAdvanced
====
