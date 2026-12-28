---- MODULE AppListAndEventFoldCost ----
EXTENDS Naturals, FiniteSets

CONSTANTS Rows, MaxEvents

VARIABLES events, version, drawn, order, pointer, eventsScannedPerRow, rowsRebuiltPerEvent, viewsRepainted

vars == <<events, version, drawn, order, pointer, eventsScannedPerRow, rowsRebuiltPerEvent, viewsRepainted>>

Init ==
  /\ events = 0
  /\ version = [r \in Rows |-> 0]
  /\ drawn = [r \in Rows |-> 0]
  /\ order = [r \in Rows |-> 0]
  /\ pointer \in Rows
  /\ eventsScannedPerRow = 0
  /\ rowsRebuiltPerEvent = 0
  /\ viewsRepainted = 0

Moved(r, moves) == {r} \cup (IF moves THEN {"heading"} ELSE {})

HubEvent(r, moves) ==
  /\ events < MaxEvents
  /\ events' = events + 1
  /\ version' = [version EXCEPT ![r] = @ + 1]
  /\ order' = IF moves THEN [order EXCEPT ![r] = events + 1] ELSE order
  /\ drawn' = [s \in Rows |-> IF s = r THEN version'[s] ELSE drawn[s]]
  /\ rowsRebuiltPerEvent' = Cardinality(Moved(r, moves))
  /\ eventsScannedPerRow' = 0
  /\ UNCHANGED <<pointer, viewsRepainted>>

Hover(to) ==
  /\ to # pointer
  /\ pointer' = to
  /\ viewsRepainted' = Cardinality({pointer, to})
  /\ UNCHANGED <<events, version, drawn, order, eventsScannedPerRow, rowsRebuiltPerEvent>>

Next ==
  \/ \E r \in Rows, moves \in BOOLEAN : HubEvent(r, moves)
  \/ \E to \in Rows : Hover(to)

Spec == Init /\ [][Next]_vars

DrawnIsRecord == drawn = version

NoReverseEventScanPerRow == eventsScannedPerRow = 0

IncrementalRowPatch == rowsRebuiltPerEvent <= 2

HoverRepaintsOnlyChanged == viewsRepainted <= 2

====
