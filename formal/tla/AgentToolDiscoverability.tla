---- MODULE AgentToolDiscoverability ----
EXTENDS Naturals

CONSTANTS MintsDoc, TakesObjects, DryRunKeepsRev, Calls, StartGroups, ListsOnRequest, CoreTokens, CanvasTokens, DriveTokens, HostsTokens, Budget

Forms == {"object", "string"}

Groups == {"canvas", "drive", "hosts"}

TokensOf(group) == CASE group = "canvas" -> CanvasTokens [] group = "drive" -> DriveTokens [] group = "hosts" -> HostsTokens

TokensListed(groups) == CoreTokens + (IF "canvas" \in groups THEN TokensOf("canvas") ELSE 0) + (IF "drive" \in groups THEN TokensOf("drive") ELSE 0) + (IF "hosts" \in groups THEN TokensOf("hosts") ELSE 0)

VARIABLES docs, rev, calls, stuck, refusedForm, dryAdvanced, listed, asked

vars == <<docs, rev, calls, stuck, refusedForm, dryAdvanced, listed, asked>>

Init ==
  /\ docs = 0
  /\ rev = 0
  /\ calls = 0
  /\ stuck = FALSE
  /\ refusedForm = FALSE
  /\ dryAdvanced = FALSE
  /\ listed = StartGroups
  /\ asked = {}

Show(new, form, dry) ==
  /\ calls < Calls
  /\ new \/ docs > 0
  /\ calls' = calls + 1
  /\ UNCHANGED <<listed, asked>>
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

CallsOrReadsGuideOf(group) ==
  /\ group \notin asked
  /\ asked' = asked \cup {group}
  /\ listed' = IF ListsOnRequest THEN listed \cup {group} ELSE listed
  /\ UNCHANGED <<docs, rev, calls, stuck, refusedForm, dryAdvanced>>

Done == calls = Calls /\ UNCHANGED vars

Next == (\E new \in BOOLEAN, form \in Forms, dry \in BOOLEAN : Show(new, form, dry)) \/ (\E group \in Groups : CallsOrReadsGuideOf(group)) \/ Done

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ docs \in 0..Calls /\ rev \in 0..Calls /\ calls \in 0..Calls
  /\ stuck \in BOOLEAN /\ refusedForm \in BOOLEAN /\ dryAdvanced \in BOOLEAN
  /\ listed \subseteq Groups /\ asked \subseteq Groups

CanMintNewDocWithoutPreMint == ~stuck

AcceptsNativeJsonObjects == ~refusedForm

DryRunKeepsRevision == ~dryAdvanced

LeanCoreTokenBudget == asked = {} => TokensListed(listed) <= Budget

ListedOnRequest == listed = StartGroups \cup asked
====
