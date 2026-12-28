---- MODULE AgentEndToEndClosure ----
EXTENDS Naturals

CONSTANTS Defaults, Batch, Explicit, Hints, Checks, Mistakes

Phases == {"start", "claimed", "running", "done", "stuck"}
Slips == {"tool", "commit"}

VARIABLES pc, boilerplate, turns, slips, ranUnknown, ran

vars == <<pc, boilerplate, turns, slips, ranUnknown, ran>>

Init ==
  /\ pc = "start"
  /\ boilerplate = 0
  /\ turns = 0
  /\ slips = 0
  /\ ranUnknown = FALSE
  /\ ran = 0

Refused == IF Hints THEN pc ELSE "stuck"

Claim ==
  /\ pc = "start"
  /\ turns' = turns + 1
  /\ IF Defaults
       THEN /\ pc' = "claimed" /\ UNCHANGED boilerplate
       ELSE /\ boilerplate' = boilerplate + 1 /\ pc' = Refused
  /\ UNCHANGED <<slips, ranUnknown, ran>>

LookUpHead ==
  /\ ~Defaults
  /\ pc = "start"
  /\ boilerplate > 0
  /\ turns' = turns + 1
  /\ pc' = "claimed"
  /\ UNCHANGED <<boilerplate, slips, ranUnknown, ran>>

Run ==
  /\ pc \in {"claimed", "running"}
  /\ turns' = turns + 1
  /\ IF Batch
       THEN /\ ran' = Checks /\ pc' = "done" /\ UNCHANGED boilerplate
       ELSE /\ ran' = ran + 1
            /\ pc' = IF ran + 1 = Checks THEN "done" ELSE "running"
            /\ boilerplate' = IF ran > 0 THEN boilerplate + 1 ELSE boilerplate
  /\ UNCHANGED <<slips, ranUnknown>>

Slip(s) ==
  /\ pc \in {"start", "claimed"}
  /\ slips < Mistakes
  /\ slips' = slips + 1
  /\ turns' = turns + 1
  /\ IF s = "tool" /\ ~Explicit
       THEN /\ ranUnknown' = TRUE /\ ran' = ran + 1 /\ pc' = pc
       ELSE /\ pc' = Refused /\ UNCHANGED <<ranUnknown, ran>>
  /\ UNCHANGED boilerplate

Done == pc \in {"done", "stuck"} /\ UNCHANGED vars

Next == Claim \/ LookUpHead \/ Run \/ (\E s \in Slips : Slip(s)) \/ Done

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ pc \in Phases
  /\ boilerplate \in Nat /\ turns \in Nat /\ slips \in 0..Mistakes /\ ran \in Nat
  /\ ranUnknown \in BOOLEAN

ZeroBoilerplateTurns == boilerplate = 0

NoDeadEndOrLoop ==
  /\ pc # "stuck"
  /\ ~ranUnknown
  /\ turns <= 2 + Mistakes
====
