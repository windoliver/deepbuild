# 0071: relay frames name their seat, and a match starts once

Decisions in `crates/deep-relay/src/relay.rs`, from #4420.

- **On relay@1, the relay forwards only a frame that names its sender's seat.** `forward`. A frame's `player` byte that is not the sender's seat is dropped, and no byte of it reaches another copy. The connection stays open: relay@1's `closed` reasons are `left`, `rate` and `size`, and a new reason would be a new protocol. relay@2's copies forward a leaving or absent seat's messages as that seat's frames (#277), so relay@2 frames are forwarded whatever seat they name, and the copies check every input's player, as peers do.
- **A match's `start` goes once.** `control`. Once the relay has sent `start`, a join to a seat that a copy left before the first frame is refused `started`. The relay@1 contract's `refused` describes `full` and `started` for a match whose seats are all taken; this case has a free seat, and `started` is the answer that tells the copy why.
