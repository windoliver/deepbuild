---------------------------- MODULE RenderShadowAndFusionCost ----------------------------
EXTENDS Integers, Sequences, FiniteSets

CONSTANTS Solids, PointBytes, Frames, Planted

Chain == <<[name |-> "grade", reads |-> {"color"}, seeded |-> FALSE],
           [name |-> "film_grain", reads |-> {"color"}, seeded |-> TRUE],
           [name |-> "vignette", reads |-> {"color"}, seeded |-> FALSE],
           [name |-> "bloom_composite", reads |-> {"color"}, seeded |-> FALSE],
           [name |-> "depth_ink_outline", reads |-> {"color", "depth"}, seeded |-> FALSE]>>

PixelWise(op) ==
  /\ ("base" \notin Planted \/ ~op.seeded)
  /\ ("base" \notin Planted \/ op.reads = {"color"})

RECURSIVE Breaks(_)
Breaks(i) ==
  IF i > Len(Chain) THEN 0
  ELSE (IF PixelWise(Chain[i - 1]) /\ PixelWise(Chain[i]) THEN 0 ELSE 1) + Breaks(i + 1)

SeedOf(k) == IF "drop-seed" \in Planted THEN 1 ELSE k
DepthOf(k) == IF "misread-depth" \in Planted /\ k > 1 THEN "color" ELSE "depth"

VARIABLES part, scanned, shadowClipAllocs, frame, sun, casters, drawnKey, staticShadowDraws,
          stale, postPasses, seeds, depthReads

vars == <<part, scanned, shadowClipAllocs, frame, sun, casters, drawnKey, staticShadowDraws,
          stale, postPasses, seeds, depthReads>>

Init ==
  /\ part \in {"clip", "shadow", "post"}
  /\ scanned = 0
  /\ shadowClipAllocs = 0
  /\ frame = 0
  /\ sun = 0
  /\ casters = 0
  /\ drawnKey = <<-1, -1>>
  /\ staticShadowDraws = 0
  /\ stale = FALSE
  /\ postPasses = 0
  /\ seeds = <<>>
  /\ depthReads = {}

ScanSolid ==
  /\ part = "clip"
  /\ scanned < Solids
  /\ scanned' = scanned + 1
  /\ shadowClipAllocs' = IF "vec" \in Planted THEN shadowClipAllocs + 16 * PointBytes
                         ELSE shadowClipAllocs
  /\ UNCHANGED <<part, frame, sun, casters, drawnKey, staticShadowDraws, stale, postPasses,
                 seeds, depthReads>>

Draw(s, c, cameraOnly) ==
  LET key == <<s, c>>
      draws == "redraw" \in Planted \/ drawnKey # key
      kept == IF "stale" \in Planted /\ drawnKey # <<-1, -1>> THEN drawnKey ELSE key
  IN /\ drawnKey' = IF draws THEN kept ELSE drawnKey
     /\ staticShadowDraws' = IF draws /\ cameraOnly /\ frame > 0
                             THEN staticShadowDraws + 1 ELSE staticShadowDraws
     /\ stale' = ((IF draws THEN kept ELSE drawnKey) # key)

ShadowFrame ==
  /\ part = "shadow"
  /\ frame < Frames
  /\ frame' = frame + 1
  /\ \/ /\ Draw(sun, casters, TRUE)
        /\ UNCHANGED <<sun, casters>>
     \/ /\ sun' = sun + 1
        /\ Draw(sun + 1, casters, FALSE)
        /\ UNCHANGED casters
     \/ /\ casters' = casters + 1
        /\ Draw(sun, casters + 1, FALSE)
        /\ UNCHANGED sun
  /\ UNCHANGED <<part, scanned, shadowClipAllocs, postPasses, seeds, depthReads>>

CompilePost ==
  /\ part = "post"
  /\ postPasses = 0
  /\ postPasses' = 1 + Breaks(2)
  /\ seeds' = [k \in 1..Len(Chain) |-> SeedOf(k)]
  /\ depthReads' = {DepthOf(k) : k \in {k \in 1..Len(Chain) : "depth" \in Chain[k].reads}}
  /\ UNCHANGED <<part, scanned, shadowClipAllocs, frame, sun, casters, drawnKey,
                 staticShadowDraws, stale>>

Next == ScanSolid \/ ShadowFrame \/ CompilePost

Spec == Init /\ [][Next]_vars

ZeroShadowClipHeapAllocs == shadowClipAllocs = 0
StaticShadowCachedOnCameraOnly == staticShadowDraws = 0
ShadowMapMatchesScene == ~stale
FusedPostChain == postPasses <= 2
EachMemberKeepsItsSeed == Cardinality({seeds[k] : k \in DOMAIN seeds}) = Len(seeds)
DepthReadsDepth == depthReads \subseteq {"depth"}
=========================================================================================
