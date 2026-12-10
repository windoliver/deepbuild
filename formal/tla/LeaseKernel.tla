---------------------------- MODULE LeaseKernel ----------------------------
EXTENDS Naturals, FiniteSets, TLC

CONSTANTS Hosts, Holders, Kernels, MaxIds, PoolSize, KeyedById, Gate, Learns, WaitsForTracked

Port == "port"
Slot == "slot"
PortReqs == [host : Hosts, res : {Port}, holder : Holders, mode : {"exclusive", "shared"}]
SlotReqs == [host : Hosts, res : {Slot}, holder : Holders, mode : {"exclusive"}]
Req == PortReqs \cup SlotReqs
NoReq == [host |-> "none", res |-> "none", holder |-> "none", mode |-> "none"]
Ids == 1..MaxIds

VARIABLES entry, by, state, told, next, rows, pending, runs
vars == <<entry, by, state, told, next, rows, pending, runs>>

Held == {i \in Ids : state[i] = "held"}
Asked(k) == {i \in Ids : by[i] = k /\ state[i] = "asked"}
Mine(k) == {i \in told : by[i] = k}
Conflicts(a, b) == a.host = b.host /\ a.res = Port /\ b.res = Port /\ a.holder # b.holder
                   /\ (a.mode = "exclusive" \/ b.mode = "exclusive")
PoolUse(S, h) == Cardinality({i \in S : entry[i].res = Slot /\ entry[i].host = h})
KernelRefuses(S, q) == (\E j \in S : Conflicts(entry[j], q)) \/ (q.res = Slot /\ PoolUse(S, q.host) >= PoolSize)
RecordRefuses(i) == \E j \in Held : Conflicts(entry[j], entry[i])
RowKey(i) == IF KeyedById THEN i ELSE entry[i].res
Write(i, st) == {r \in rows : r.k # RowKey(i)} \cup {[k |-> RowKey(i), id |-> i, st |-> st]}
Blocking == IF WaitsForTracked THEN {"starting", "tracked"} ELSE {"tracked"}

Init ==
  /\ entry = [i \in Ids |-> NoReq]
  /\ by = [i \in Ids |-> "none"]
  /\ state = [i \in Ids |-> "none"]
  /\ told = {}
  /\ next = 1
  /\ rows = {}
  /\ pending = [k \in Kernels |-> {}]
  /\ runs = [i \in Ids |-> "none"]

Ask(k, q) ==
  /\ pending[k] = {} /\ Asked(k) = {}
  /\ ~KernelRefuses(Held \cup Mine(k), q)
  /\ pending' = [pending EXCEPT ![k] = {q}]
  /\ UNCHANGED <<entry, by, state, told, next, rows, runs>>

Decide(k, q) ==
  /\ q \in pending[k]
  /\ pending' = [pending EXCEPT ![k] = {}]
  /\ IF next > MaxIds \/ KernelRefuses(Held \cup Mine(k), q)
       THEN UNCHANGED <<entry, by, state, next>>
       ELSE /\ entry' = [entry EXCEPT ![next] = q]
            /\ by' = [by EXCEPT ![next] = k]
            /\ state' = [state EXCEPT ![next] = "asked"]
            /\ next' = next + 1
  /\ UNCHANGED <<told, rows, runs>>

Append(k, i) ==
  /\ i \in Asked(k)
  /\ IF Gate /\ RecordRefuses(i)
       THEN /\ state' = [state EXCEPT ![i] = "refused"]
            /\ told' = IF Learns THEN told ELSE told \cup {i}
            /\ UNCHANGED rows
       ELSE /\ state' = [state EXCEPT ![i] = "held"]
            /\ told' = told \cup {i}
            /\ rows' = Write(i, "held")
  /\ UNCHANGED <<entry, by, next, pending, runs>>

Start(i) == /\ state[i] = "held" /\ entry[i].res = Slot /\ runs[i] = "none"
            /\ runs' = [runs EXCEPT ![i] = "starting"]
            /\ UNCHANGED <<entry, by, state, told, next, rows, pending>>
Track(i) == /\ runs[i] = "starting"
            /\ runs' = [runs EXCEPT ![i] = "tracked"]
            /\ UNCHANGED <<entry, by, state, told, next, rows, pending>>
Clean(i) == /\ runs[i] = "starting"
            /\ runs' = [runs EXCEPT ![i] = "ended"]
            /\ UNCHANGED <<entry, by, state, told, next, rows, pending>>
End(i) ==   /\ runs[i] = "tracked"
            /\ runs' = [runs EXCEPT ![i] = "ended"]
            /\ UNCHANGED <<entry, by, state, told, next, rows, pending>>

Release(k, i) ==
  /\ i \in Mine(k)
  /\ runs[i] \notin Blocking
  /\ told' = told \ {i}
  /\ IF state[i] = "held"
       THEN /\ state' = [state EXCEPT ![i] = "released"]
            /\ rows' = Write(i, "released")
       ELSE UNCHANGED <<state, rows>>
  /\ UNCHANGED <<entry, by, next, pending, runs>>

IdsSpent == next > MaxIds /\ \A k \in Kernels : Asked(k) = {} /\ pending[k] = {}
            /\ UNCHANGED vars

Next ==
  \/ \E k \in Kernels, q \in Req : Ask(k, q) \/ Decide(k, q)
  \/ \E k \in Kernels, i \in Ids : Append(k, i) \/ Release(k, i)
  \/ \E i \in Ids : Start(i) \/ Track(i) \/ Clean(i) \/ End(i)
  \/ IdsSpent

Spec == Init /\ [][Next]_vars
Symmetric == Permutations(Hosts) \cup Permutations(Holders) \cup Permutations(Kernels)

Live == told \cup Held
MutualExclusion ==
  /\ \A a, b \in Live : a # b => ~Conflicts(entry[a], entry[b])
  /\ \A k \in Kernels, h \in Hosts : PoolUse(Mine(k), h) <= PoolSize
NoProjectionOverwrite == \A i \in Held : \E r \in rows : r.id = i /\ r.st = "held"
NoEarlyRelease == \A i \in Ids : state[i] = "released" => runs[i] \in {"none", "ended"}
=============================================================================
