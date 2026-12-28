---------------------------- MODULE GpuUploadAndCacheCost ----------------------------
EXTENDS Naturals, Sequences

CONSTANTS Instances, InstanceBytes, Revisions, TailBytes, Budget, CacheEntries, RevisionKeys, Planted

Unit == 4
Full == Instances * InstanceBytes
Pad(n) == ((n + Unit - 1) \div Unit) * Unit
Min(a, b) == IF a < b THEN a ELSE b
Max(a, b) == IF a > b THEN a ELSE b

VARIABLES pending, queued, deltaQueued, tailQueued, retired,
          staleUploaded, deltaBytes, tailHeapAllocs, cacheScanned

vars == <<pending, queued, deltaQueued, tailQueued, retired,
          staleUploaded, deltaBytes, tailHeapAllocs, cacheScanned>>

Entry(buf, s, e, kind) == [buf |-> buf, s |-> s, e |-> e, kind |-> kind]

Parts(p, buf, ns, ne) ==
  IF p.buf # buf \/ p.e <= ns \/ ne <= p.s THEN <<p>>
  ELSE (IF p.s < ns THEN <<Entry(p.buf, p.s, ns, p.kind)>> ELSE <<>>)
       \o (IF ne < p.e THEN <<Entry(p.buf, ne, p.e, p.kind)>> ELSE <<>>)

RECURSIVE Trim(_, _, _, _)
Trim(q, buf, ns, ne) ==
  IF q = <<>> THEN <<>> ELSE Parts(Head(q), buf, ns, ne) \o Trim(Tail(q), buf, ns, ne)

Queue(e) ==
  pending' = IF "fifo" \in Planted THEN Append(pending, e)
             ELSE Append(Trim(pending, e.buf, e.s, e.e), e)

Overlap(buf, a, b, p) == IF p.buf = buf THEN Max(0, Min(b, p.e) - Max(a, p.s)) ELSE 0

RECURSIVE Covered(_, _, _, _)
Covered(q, buf, a, b) ==
  IF q = <<>> THEN 0 ELSE Max(Overlap(buf, a, b, Head(q)), Covered(Tail(q), buf, a, b))

Init ==
  /\ pending = <<>>
  /\ queued = 0
  /\ deltaQueued = FALSE
  /\ tailQueued = FALSE
  /\ retired = FALSE
  /\ staleUploaded = 0
  /\ deltaBytes = 0
  /\ tailHeapAllocs = 0
  /\ cacheScanned = 0

QueueRevision ==
  /\ queued < Revisions
  /\ queued' = queued + 1
  /\ Queue(Entry("inst", 0, Full, "revision"))
  /\ UNCHANGED <<deltaQueued, tailQueued, retired, staleUploaded, deltaBytes, tailHeapAllocs, cacheScanned>>

QueueDelta(i) ==
  /\ ~deltaQueued
  /\ deltaQueued' = TRUE
  /\ Queue(IF "full" \in Planted THEN Entry("inst", 0, Full, "delta")
           ELSE Entry("inst", i * InstanceBytes, (i + 1) * InstanceBytes, "delta"))
  /\ UNCHANGED <<queued, tailQueued, retired, staleUploaded, deltaBytes, tailHeapAllocs, cacheScanned>>

QueueTail ==
  /\ ~tailQueued
  /\ tailQueued' = TRUE
  /\ Queue(Entry("tail", 0, TailBytes, "tail"))
  /\ UNCHANGED <<queued, deltaQueued, retired, staleUploaded, deltaBytes, tailHeapAllocs, cacheScanned>>

Flush ==
  /\ pending # <<>>
  /\ LET p == Head(pending)
         n == Min(Budget, p.e - p.s)
         rest == Tail(pending)
         done == Entry(p.buf, p.s + n, p.e, p.kind)
     IN /\ pending' = IF p.s + n = p.e THEN rest ELSE <<done>> \o rest
        /\ staleUploaded' = staleUploaded + Min(n, Covered(rest, p.buf, p.s, p.s + n))
        /\ deltaBytes' = IF p.kind = "delta" THEN deltaBytes + Pad(n) ELSE deltaBytes
        /\ tailHeapAllocs' = IF "tailvec" \in Planted /\ n % Unit # 0 THEN tailHeapAllocs + 1 ELSE tailHeapAllocs
  /\ UNCHANGED <<queued, deltaQueued, tailQueued, retired, cacheScanned>>

Retire ==
  /\ ~retired
  /\ retired' = TRUE
  /\ cacheScanned' = IF "scan" \in Planted THEN CacheEntries ELSE RevisionKeys
  /\ UNCHANGED <<pending, queued, deltaQueued, tailQueued, staleUploaded, deltaBytes, tailHeapAllocs>>

Next ==
  \/ QueueRevision
  \/ \E i \in {0, Instances \div 2, Instances - 1} : QueueDelta(i)
  \/ QueueTail
  \/ Flush
  \/ Retire

Spec == Init /\ [][Next]_vars

NoStaleBufferUploads == staleUploaded = 0
DirtyRangeUploadOnly == deltaBytes <= 256
ZeroUploadHeapAllocs == tailHeapAllocs = 0
RetireIsOTouched == cacheScanned <= 16
=======================================================================================
