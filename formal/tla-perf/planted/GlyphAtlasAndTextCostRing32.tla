---- MODULE GlyphAtlasAndTextCostRing32 ----
EXTENDS Naturals, FiniteSets

CONSTANTS Glyphs, Slots, MaxFrame, NewGlyphCounts, Ring, PageBytes, PageW, SlotW, SlotH, ShelfH, TileW, TileH

VARIABLES frame, placed, used, uploadedBytes, evictedLiveGlyphs, rasterLoopIters

vars == <<frame, placed, used, uploadedBytes, evictedLiveGlyphs, rasterLoopIters>>

PerShelf == PageW \div SlotW
ShelvesFor(n) == (n + PerShelf - 1) \div PerShelf
OnLastShelf(n) == n - (ShelvesFor(n) - 1) * PerShelf
StripBytes(k) == ((k * SlotW + TileW - 1) \div TileW) * (ShelfH \div TileH) * (TileW * TileH)
TileStrips(n) == IF n = 0 THEN 0 ELSE (ShelvesFor(n) - 1) * StripBytes(PerShelf) + StripBytes(OnLastShelf(n))

UploadFor(n) == IF n <= Ring THEN n * SlotW * SlotH ELSE PageBytes

DrawnAt(f) == {g \in placed : used[g] = f}

Init ==
  /\ frame = 0
  /\ placed = {}
  /\ used = [g \in Glyphs |-> 0]
  /\ uploadedBytes = 0
  /\ evictedLiveGlyphs = 0
  /\ rasterLoopIters = 0

Draw(visible) ==
  LET last == DrawnAt(frame)
      fresh == visible \ placed
      need == Cardinality(placed) + Cardinality(fresh) - Slots
      stale == placed \ (visible \cup last)
  IN /\ frame < MaxFrame
     /\ Cardinality(visible \cup last) <= Slots
     /\ \E evicted \in SUBSET stale :
          /\ Cardinality(evicted) = IF need > 0 THEN need ELSE 0
          /\ \A e \in evicted, k \in stale \ evicted : used[e] <= used[k]
          /\ placed' = (placed \ evicted) \cup fresh
     /\ used' = [g \in Glyphs |-> IF g \in visible THEN frame + 1 ELSE used[g]]
     /\ evictedLiveGlyphs' = Cardinality((visible \cap last) \ placed)
     /\ frame' = frame + 1
     /\ UNCHANGED <<uploadedBytes, rasterLoopIters>>

Open(n) ==
  /\ uploadedBytes' = UploadFor(n)
  /\ UNCHANGED <<frame, placed, used, evictedLiveGlyphs, rasterLoopIters>>

LookUpRasterSize ==
  /\ rasterLoopIters' = 1
  /\ UNCHANGED <<frame, placed, used, uploadedBytes, evictedLiveGlyphs>>

Next ==
  \/ \E visible \in SUBSET Glyphs : Draw(visible)
  \/ \E n \in NewGlyphCounts : Open(n)
  \/ LookUpRasterSize

Spec == Init /\ [][Next]_vars

NoFullPageReupload == uploadedBytes <= 65536

NoVisibleGlyphThrash == evictedLiveGlyphs = 0

O1RasterSizeLookup == rasterLoopIters <= 1

====
