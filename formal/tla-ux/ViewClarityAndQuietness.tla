---- MODULE ViewClarityAndQuietness ----
EXTENDS FiniteSets, Naturals

CONSTANTS CalmWhileHubDown, DebugErrorShown, UntitledShowsId, DetailsOnTop

Ops == {"View", "Select", "Answer", "Type"}
Regions == {"stream", "stage", "box"}
Details == {"Terminal", "Changes", "Checks", "About", "Numbers", "Agents", "Wiki", "Decided"}
AtRest == IF DetailsOnTop THEN Regions \cup Details ELSE Regions
Stages == {"project", "session", "ask"}

Reach == {"down", "reading", "read"}
Errors == {"io", "protocol", "refused", "refused_bare", "older"}
Names == {"given", "task", "agent", "prompt", "none"}

EmptyOf(r) ==
  IF r = "down" THEN "unreachable"
  ELSE IF r = "reading" THEN "reading"
  ELSE "nothing"

Drawn(e) == IF CalmWhileHubDown /\ e = "unreachable" THEN "nothing" ELSE e

Words(e) ==
  CASE e = "nothing" -> "Nothing needs you"
    [] e = "reading" -> "Reading"
    [] e = "unreachable" -> "The hub isn't answering"

Mark(e) ==
  CASE e = "nothing" -> "idle"
    [] e = "reading" -> "running"
    [] e = "unreachable" -> "blocked"

Why(err) ==
  IF DebugErrorShown THEN "debug"
  ELSE IF err = "refused" THEN "hub"
  ELSE "plain"

Title(nm) ==
  IF nm # "none" THEN "words"
  ELSE IF UntitledShowsId THEN "id"
  ELSE "plain"

VARIABLES reach, items, stage, open, shownError, shownTitle, used, regions

vars == <<reach, items, stage, open, shownError, shownTitle, used, regions>>

Init ==
  /\ reach = "reading"
  /\ items = 0
  /\ stage = "project"
  /\ open = {}
  /\ shownError = "none"
  /\ shownTitle = "none"
  /\ used = {}
  /\ regions = AtRest

HubGoesDown ==
  /\ reach' = "down"
  /\ UNCHANGED <<items, stage, open, shownError, shownTitle, used, regions>>

HubAnswers ==
  /\ reach' = "read"
  /\ UNCHANGED <<items, stage, open, shownError, shownTitle, used, regions>>

RecordChanges(n) ==
  /\ reach = "read"
  /\ items' = n
  /\ UNCHANGED <<reach, stage, open, shownError, shownTitle, used, regions>>

Named(nm) ==
  /\ shownTitle' = Title(nm)
  /\ UNCHANGED <<reach, items, stage, open, shownError, used, regions>>

View ==
  /\ used' = used \cup {"View"}
  /\ UNCHANGED <<reach, items, stage, open, shownError, shownTitle, regions>>

Select(s) ==
  /\ used' = used \cup {"Select"}
  /\ stage' = s
  /\ open' = {}
  /\ UNCHANGED <<reach, items, shownError, shownTitle, regions>>

Disclose(d) ==
  /\ stage = "session"
  /\ used' = used \cup {"Select"}
  /\ open' = open \cup {d}
  /\ UNCHANGED <<reach, items, stage, shownError, shownTitle, regions>>

WriteFails(op, err) ==
  /\ used' = used \cup {op}
  /\ shownError' = Why(err)
  /\ UNCHANGED <<reach, items, stage, open, shownTitle, regions>>

Next ==
  \/ HubGoesDown
  \/ HubAnswers
  \/ \E n \in 0..1 : RecordChanges(n)
  \/ \E nm \in Names : Named(nm)
  \/ View
  \/ \E s \in Stages : Select(s)
  \/ \E d \in Details : Disclose(d)
  \/ \E op \in {"Answer", "Type"}, err \in Errors : WriteFails(op, err)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ reach \in Reach
  /\ items \in 0..1
  /\ stage \in Stages
  /\ open \subseteq Details
  /\ shownError \in {"none", "plain", "hub", "debug"}
  /\ shownTitle \in {"none", "words", "plain", "id"}
  /\ used \subseteq Ops

ShownEmpty == IF items = 0 \/ reach # "read" THEN Drawn(EmptyOf(reach)) ELSE "rows"

ThreeEmptiesDistinct ==
  /\ (items = 0 \/ reach # "read") => ShownEmpty = EmptyOf(reach)
  /\ reach = "down" => ShownEmpty = "unreachable"
  /\ \A a, b \in {"nothing", "reading", "unreachable"} :
       a # b => Words(a) # Words(b) /\ Mark(a) # Mark(b)
  /\ \A e \in {"reading", "unreachable"} : Mark(e) # "idle"

NoRawDebugOrIds ==
  /\ shownError \in {"none", "plain", "hub"}
  /\ shownTitle # "id"

MaxFourTopLevelOps ==
  /\ used \subseteq Ops
  /\ Cardinality(used) <= 4
  /\ regions = Regions
  /\ stage # "session" => open = {}
====
