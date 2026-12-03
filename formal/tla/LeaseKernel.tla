---------------------------- MODULE LeaseKernel ----------------------------
EXTENDS Naturals, FiniteSets

CONSTANTS Hosts, Holders, Kernels, MaxIds, PoolSize, KeyedById, Gate, Resync, WaitsForTracked

Port == "port"
Slot == "slot"
PortReqs == [host : Hosts, res : {Port}, holder : Holders, mode : {"exclusive", "shared"}]
SlotReqs == [host : Hosts, res : {Slot}, holder : Holders, mode : {"exclusive"}]
Req == PortReqs \cup SlotReqs
NoReq == [host |-> "none", res |-> "none", holder |-> "none", mode |-> "none"]
Ids == 1..MaxIds
Direct == "direct"

VARIABLES entry, by, state, told, next, rows, view, pending, runs
vars == <<entry, by, state, told, next, rows, view, pending, runs>>

Held == {i \in Ids : state[i] = "held"}
Mine(k) == {i \in told : by[i] = k}
Conflicts(a, b) == a.host = b.host /\ a.res = Port /\ b.res = Port /\ a.holder # b.holder
                   /\ (a.mode = "exclusive" \/ b.mode = "exclusive")
PoolUse(S, h) == Cardinality({i \in S : entry[i].res = Slot /\ entry[i].host = h})
KernelRefuses(S, q) == (\E j \in S : Conflicts(entry[j], q)) \/ (q.res = Slot /\ PoolUse(S, q.host) >= PoolSize)
RecordRefuses(q) == \E j \in Held : Conflicts(entry[j], q)
RowKey(i) == IF KeyedById THEN i ELSE IF entry[i].res = Port THEN 0 ELSE MaxIds + 1
Write(i, st) == {r \in rows : r.k # RowKey(i)} \cup {[k |-> RowKey(i), id |-> i, st |-> st]}
Blocking == IF WaitsForTracked THEN {"starting", "tracked"} ELSE {"tracked"}

Init ==
  /\ entry = [i \in Ids |-> NoReq]
  /\ by = [i \in Ids |-> "none"]
  /\ state = [i \in Ids |-> "none"]
  /\ told = {}
  /\ next = 1
  /\ rows = {}
  /\ view = [k \in Kernels |-> {}]
  /\ pending = [k \in Kernels |-> {}]
  /\ runs = [i \in Ids |-> "none"]

Append(i, q, who) ==
  /\ entry' = [entry EXCEPT ![i] = q]
  /\ by' = [by EXCEPT ![i] = who]
  /\ next' = next + 1
  /\ IF Gate /\ RecordRefuses(q)
       THEN /\ state' = [state EXCEPT ![i] = "refused"]
            /\ UNCHANGED rows
       ELSE /\ state' = [state EXCEPT ![i] = "held"]
            /\ rows' = {r \in rows : r.k # (IF KeyedById THEN i ELSE IF q.res = Port THEN 0 ELSE MaxIds + 1)}
                       \cup {[k |-> IF KeyedById THEN i ELSE IF q.res = Port THEN 0 ELSE MaxIds + 1, id |-> i, st |-> "held"]}

Ask(k, q) ==
  /\ pending[k] = {}
  /\ view' = [view EXCEPT ![k] = Held \cup Mine(k)]
  /\ ~KernelRefuses(Held \cup Mine(k), q)
  /\ pending' = [pending EXCEPT ![k] = {q}]
  /\ UNCHANGED <<entry, by, state, told, next, rows, runs>>

Answer(k, q) ==
  LET seen == IF Resync THEN Held \cup Mine(k) ELSE view[k] \cup Mine(k)
  IN /\ q \in pending[k]
     /\ next <= MaxIds
     /\ pending' = [pending EXCEPT ![k] = {}]
     /\ IF KernelRefuses(seen, q)
          THEN /\ view' = [view EXCEPT ![k] = seen]
               /\ UNCHANGED <<entry, by, state, told, next, rows, runs>>
          ELSE /\ view' = [view EXCEPT ![k] = seen \cup {next}]
               /\ told' = told \cup {next}
               /\ Append(next, q, k)
               /\ UNCHANGED runs

DirectAcquire(q) ==
  /\ q.res = Port
  /\ next <= MaxIds
  /\ Append(next, q, Direct)
  /\ UNCHANGED <<told, view, pending, runs>>

Start(i) == /\ state[i] = "held" /\ runs[i] = "none"
            /\ runs' = [runs EXCEPT ![i] = "starting"]
            /\ UNCHANGED <<entry, by, state, told, next, rows, view, pending>>
Track(i) == /\ runs[i] = "starting"
            /\ runs' = [runs EXCEPT ![i] = "tracked"]
            /\ UNCHANGED <<entry, by, state, told, next, rows, view, pending>>
Clean(i) == /\ runs[i] = "starting"
            /\ runs' = [runs EXCEPT ![i] = "ended"]
            /\ UNCHANGED <<entry, by, state, told, next, rows, view, pending>>
End(i) ==   /\ runs[i] = "tracked"
            /\ runs' = [runs EXCEPT ![i] = "ended"]
            /\ UNCHANGED <<entry, by, state, told, next, rows, view, pending>>

Release(k, i) ==
  /\ i \in Mine(k)
  /\ runs[i] \notin Blocking
  /\ told' = told \ {i}
  /\ IF state[i] = "held"
       THEN /\ state' = [state EXCEPT ![i] = "released"]
            /\ rows' = Write(i, "released")
       ELSE UNCHANGED <<state, rows>>
  /\ UNCHANGED <<entry, by, next, view, pending, runs>>

Next ==
  \/ \E k \in Kernels, q \in Req : Ask(k, q) \/ Answer(k, q)
  \/ \E q \in Req : DirectAcquire(q)
  \/ \E i \in Ids : Start(i) \/ Track(i) \/ Clean(i) \/ End(i)
  \/ \E k \in Kernels, i \in Ids : Release(k, i)

Spec == Init /\ [][Next]_vars

Live == told \cup Held
MutualExclusion ==
  /\ \A a, b \in Live : a # b => ~Conflicts(entry[a], entry[b])
  /\ \A h \in Hosts : PoolUse(told, h) <= PoolSize
NoProjectionOverwrite == \A i \in Held : \E r \in rows : r.id = i /\ r.st = "held"
NoEarlyRelease == \A i \in Ids : state[i] = "released" => runs[i] \in {"none", "ended"}
=============================================================================
