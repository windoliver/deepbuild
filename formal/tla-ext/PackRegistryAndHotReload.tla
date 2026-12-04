---- MODULE PackRegistryAndHotReload ----
EXTENDS Naturals

CONSTANTS Retry, Verify, UniqueTmp, Synced, Breaker, OffThread

Parts == {"cache", "disk", "panel"}
Writers == {"w1", "w2"}
Saved == {"a", "b"}
Content(w) == IF w = "w1" THEN "a" ELSE "b"
TmpOf(w) == IF UniqueTmp THEN w ELSE "shared"
Strikes == 3

VARIABLES
  part,
  coreUp, release, rows, calls,
  wpc, tmp, file, flushed, cut, held,
  panel, crashes, hasV1, coreLive

cacheVars == <<coreUp, release, rows, calls>>
diskVars == <<wpc, tmp, file, flushed, cut, held>>
panelVars == <<panel, crashes, hasV1, coreLive>>
vars == <<part, cacheVars, diskVars, panelVars>>

CacheInit ==
  /\ coreUp = FALSE
  /\ release = "none"
  /\ rows = "none"
  /\ calls = 0

CoreStarts ==
  /\ ~coreUp
  /\ coreUp' = TRUE
  /\ UNCHANGED <<release, rows, calls>>

Shipped ==
  /\ calls < 3
  /\ calls' = calls + 1
  /\ UNCHANGED coreUp
  /\ IF release = "cached"
       THEN UNCHANGED <<release, rows>>
       ELSE IF coreUp
         THEN rows' = "installed" /\ release' = "cached"
         ELSE rows' = "not_checked" /\ release' = IF Retry THEN "none" ELSE "cached"

Cache == CoreStarts \/ Shipped

DiskInit ==
  /\ wpc = [w \in Writers |-> "idle"]
  /\ tmp = [t \in Writers \cup {"shared"} |-> "none"]
  /\ file = "none"
  /\ flushed = TRUE
  /\ cut = FALSE
  /\ held = "none"

Open(w) ==
  /\ wpc[w] = "idle"
  /\ wpc' = [wpc EXCEPT ![w] = "opened"]
  /\ tmp' = [tmp EXCEPT ![TmpOf(w)] = "partial"]
  /\ UNCHANGED <<file, flushed, cut, held>>

Write(w) ==
  /\ wpc[w] = "opened"
  /\ wpc' = [wpc EXCEPT ![w] = IF Synced THEN "written" ELSE "synced"]
  /\ tmp' = [tmp EXCEPT ![TmpOf(w)] = Content(w)]
  /\ UNCHANGED <<file, flushed, cut, held>>

Sync(w) ==
  /\ wpc[w] = "written"
  /\ wpc' = [wpc EXCEPT ![w] = "synced"]
  /\ UNCHANGED <<tmp, file, flushed, cut, held>>

Rename(w) ==
  /\ wpc[w] = "synced"
  /\ wpc' = [wpc EXCEPT ![w] = "renamed"]
  /\ file' = tmp[TmpOf(w)]
  /\ flushed' = Synced
  /\ UNCHANGED <<tmp, cut, held>>

PowerCut ==
  /\ ~cut
  /\ cut' = TRUE
  /\ file' = IF flushed THEN file ELSE "partial"
  /\ flushed' = TRUE
  /\ UNCHANGED <<wpc, tmp, held>>

Tamper ==
  /\ file \in Saved
  /\ file' = "tampered"
  /\ UNCHANGED <<wpc, tmp, flushed, cut, held>>

Reload ==
  /\ held' = IF file \in Saved THEN file ELSE IF file = "tampered" /\ ~Verify THEN "tampered" ELSE "none"
  /\ UNCHANGED <<wpc, tmp, file, flushed, cut>>

Disk == PowerCut \/ Tamper \/ Reload \/ \E w \in Writers : Open(w) \/ Write(w) \/ Sync(w) \/ Rename(w)

PanelInit ==
  /\ panel = "running"
  /\ crashes = 0
  /\ hasV1 \in BOOLEAN
  /\ coreLive = TRUE

Struck ==
  /\ crashes' = crashes + 1
  /\ panel' = IF Breaker /\ crashes + 1 >= Strikes THEN (IF hasV1 THEN "v1" ELSE "quarantined") ELSE "restarting"
  /\ coreLive' = TRUE
  /\ UNCHANGED hasV1

Crash == panel = "running" /\ crashes < Strikes + 1 /\ Struck

Hang ==
  /\ panel = "running"
  /\ panel' = "stuck"
  /\ coreLive' = OffThread
  /\ UNCHANGED <<crashes, hasV1>>

StuckKilled == panel = "stuck" /\ crashes < Strikes + 1 /\ Struck

Restart ==
  /\ panel = "restarting"
  /\ panel' = "running"
  /\ UNCHANGED <<crashes, hasV1, coreLive>>

WindowPasses ==
  /\ panel = "running"
  /\ crashes > 0
  /\ crashes' = 0
  /\ UNCHANGED <<panel, hasV1, coreLive>>

Panel == Crash \/ Hang \/ StuckKilled \/ Restart \/ WindowPasses

Init == part \in Parts /\ CacheInit /\ DiskInit /\ PanelInit
Next ==
  \/ part = "cache" /\ Cache /\ UNCHANGED <<part, diskVars, panelVars>>
  \/ part = "disk" /\ Disk /\ UNCHANGED <<part, cacheVars, panelVars>>
  \/ part = "panel" /\ Panel /\ UNCHANGED <<part, cacheVars, diskVars>>
Spec == Init /\ [][Next]_vars

NoPermanentPackStuckCache == (coreUp /\ release = "cached") => rows = "installed"
PackDiskIntegrityVerified == held \in Saved \cup {"none"} /\ file # "partial"
CrashCircuitBreakerProtectsCore ==
  /\ coreLive
  /\ crashes >= Strikes => panel \in {"v1", "quarantined"}
  /\ panel = "v1" => hasV1
====
