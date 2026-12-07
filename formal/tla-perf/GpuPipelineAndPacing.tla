----------------------------- MODULE GpuPipelineAndPacing -----------------------------
EXTENDS Naturals

CONSTANTS Frames, Reads, Slots, Renders, Refreshes, ValidUntil, Planted

VARIABLES submitted, done, cpu, copied, mapping, drains, copiedIntoMapping,
          free, waiter, renders, spins,
          t, stillDraws

oit == <<submitted, done, cpu, copied, mapping, drains, copiedIntoMapping>>
ring == <<free, waiter, renders, spins>>
still == <<t, stillDraws>>
vars == <<oit, ring, still>>

ReadIds == 1..Reads

Init ==
  /\ submitted = 0
  /\ done = 0
  /\ cpu = "submit"
  /\ copied = 0
  /\ mapping = [r \in ReadIds |-> 0]
  /\ drains = 0
  /\ copiedIntoMapping = FALSE
  /\ free = Slots
  /\ waiter = "running"
  /\ renders = 0
  /\ spins = 0
  /\ t = 0
  /\ stillDraws = 0

First(k) == ((k - 1) % Reads) + 1
Turn(k, n) == ((First(k) + n - 1) % Reads) + 1
IdleFrom(k) == {n \in 0..(Reads - 1) : mapping[Turn(k, n)] = 0}
Pick(k) ==
  IF "one-read" \in Planted THEN First(k)
  ELSE IF IdleFrom(k) = {} THEN 0
  ELSE Turn(k, CHOOSE n \in IdleFrom(k) : \A m \in IdleFrom(k) : n <= m)

SubmitFrame ==
  /\ cpu = "submit"
  /\ submitted < Frames
  /\ LET k == submitted + 1
         r == Pick(k)
     IN /\ submitted' = k
        /\ copied' = r
        /\ copiedIntoMapping' = (copiedIntoMapping \/ (r # 0 /\ mapping[r] # 0))
  /\ cpu' = "check"
  /\ UNCHANGED <<done, mapping, drains, ring, still>>

GpuFinishes ==
  /\ done < submitted
  /\ done' = done + 1
  /\ UNCHANGED <<submitted, cpu, copied, mapping, drains, copiedIntoMapping, ring, still>>

Resolved(m, d) == [r \in ReadIds |-> IF m[r] # 0 /\ m[r] <= d THEN 0 ELSE m[r]]

CheckFragments ==
  /\ cpu = "check"
  /\ LET waits == "sync-drain" \in Planted
         d == IF waits THEN submitted ELSE done
         m == IF copied = 0 THEN mapping ELSE [mapping EXCEPT ![copied] = submitted]
     IN /\ done' = d
        /\ drains' = IF waits THEN drains + 1 ELSE drains
        /\ mapping' = Resolved(m, d)
  /\ copied' = 0
  /\ cpu' = "submit"
  /\ UNCHANGED <<submitted, copiedIntoMapping, ring, still>>

BeginRender ==
  /\ waiter = "running"
  /\ renders < Renders
  /\ IF free > 0
       THEN /\ free' = free - 1
            /\ renders' = renders + 1
            /\ UNCHANGED waiter
       ELSE /\ waiter' = IF "sleep-poll" \in Planted THEN "polling" ELSE "asleep"
            /\ UNCHANGED <<free, renders>>
  /\ UNCHANGED <<spins, oit, still>>

SleepPollWakes ==
  /\ waiter = "polling"
  /\ waiter' = "running"
  /\ spins' = IF free = 0 THEN spins + 1 ELSE spins
  /\ UNCHANGED <<free, renders, oit, still>>

SlotFrees ==
  /\ free < Slots
  /\ free' = free + 1
  /\ waiter' = IF waiter = "asleep" /\ "no-notify" \notin Planted THEN "running" ELSE waiter
  /\ UNCHANGED <<renders, spins, oit, still>>

Refresh ==
  /\ t < Refreshes
  /\ t' = t + 1
  /\ LET draws == "still-repaint" \in Planted \/ t' = ValidUntil
     IN stillDraws' = IF draws /\ t' < ValidUntil THEN stillDraws + 1 ELSE stillDraws
  /\ UNCHANGED <<oit, ring>>

Next ==
  \/ SubmitFrame
  \/ GpuFinishes
  \/ CheckFragments
  \/ BeginRender
  \/ SleepPollWakes
  \/ SlotFrees
  \/ Refresh

Spec == Init /\ [][Next]_vars

NoSyncGpuDrainInLiveFrame == drains = 0
NoCopyIntoMappingRead == ~copiedIntoMapping
ZeroBusySpinSlotWait == spins = 0
NoSleepPastFreeSlot == ~(waiter = "asleep" /\ free > 0)
ZeroStillViewGpuBurn == stillDraws = 0
=======================================================================================
