---- MODULE GraphAndMotionEvalCost ----
EXTENDS Integers, FiniteSets

CONSTANTS N, Nodes, Ranks, Width, Reach, MaxSteps, Planted

Abs(b) == IF b < 0 THEN -b ELSE b
ChainLength(b) == Abs(b) + 1
Buckets == -Reach..Reach

VARIABLES steps, frame, motionEvals, rankSize, graphNodesMoved, avoid, bucket, cache, shown, labelBucketsRun

vars == <<steps, frame, motionEvals, rankSize, graphNodesMoved, avoid, bucket, cache, shown, labelBucketsRun>>

Init ==
  /\ steps = 0
  /\ frame = "start"
  /\ motionEvals = 0
  /\ rankSize = [r \in 1..Ranks |-> Width]
  /\ graphNodesMoved = 0
  /\ avoid = 0
  /\ bucket = 0
  /\ cache = {<<0, 0>>}
  /\ shown = <<0, 0>>
  /\ labelBucketsRun = 0

Hit(a, b) == IF "key-without-avoid" \in Planted
             THEN {k \in cache : k[2] = b}
             ELSE {k \in cache : k = <<a, b>>}

Show(a, b) ==
  IF Hit(a, b) # {} /\ "rechain" \notin Planted
  THEN /\ shown' = CHOOSE k \in Hit(a, b) : TRUE
       /\ cache' = cache
       /\ labelBucketsRun' = 0
  ELSE /\ shown' = <<a, b>>
       /\ cache' = cache \cup {<<a, b>>}
       /\ labelBucketsRun' = ChainLength(b)

MotionFrame ==
  /\ frame' = "motion"
  /\ motionEvals' = IF "per-constraint" \in Planted THEN N * N ELSE N
  /\ UNCHANGED <<rankSize, graphNodesMoved, avoid, bucket, cache, shown, labelBucketsRun>>

AddNode(r) ==
  /\ frame' = "edit"
  /\ rankSize' = [rankSize EXCEPT ![r] = @ + 1]
  /\ graphNodesMoved' = IF "full-relayout" \in Planted
                        THEN Nodes + steps + 1
                        ELSE rankSize[r] + 1
  /\ avoid' = avoid + 1
  /\ Show(avoid + 1, bucket)
  /\ UNCHANGED <<motionEvals, bucket>>

Zoom(b) ==
  /\ b # bucket
  /\ frame' = "zoom"
  /\ bucket' = b
  /\ Show(avoid, b)
  /\ UNCHANGED <<motionEvals, rankSize, graphNodesMoved, avoid>>

Pan ==
  /\ frame' = "pan"
  /\ Show(avoid, bucket)
  /\ UNCHANGED <<motionEvals, rankSize, graphNodesMoved, avoid, bucket>>

Next ==
  /\ steps < MaxSteps
  /\ steps' = steps + 1
  /\ \/ MotionFrame
     \/ \E r \in 1..Ranks : AddNode(r)
     \/ \E b \in Buckets : Zoom(b)
     \/ Pan

Spec == Init /\ [][Next]_vars

LinearMotionEval == motionEvals <= N

IncrementalGraphLayout == graphNodesMoved <= 500

PanReusesZoomBucket == frame = "pan" => labelBucketsRun = 0

PlacementMatchesCold == shown = <<avoid, bucket>>

====
