# 0052: H.264 encodes only on the hardware encoder

Status: accepted (#2172). Moved here from comments in `crates/deep-codecs/src/apple/encoder.rs` and `crates/deep-codecs/src/export.rs` (docs/adr/0001).

## Decision

An H.264 session on macOS requires VideoToolbox's hardware encoder (`kVTVideoEncoderSpecification_RequireHardwareAcceleratedVideoEncoder`). Past the sessions the hardware holds, VideoToolbox would fall back to its software encoder, whose bytes differ, so the same frames would give another file beside other encodes. A session instead waits for a hardware one to come free, for `HARDWARE_WAIT` (5 s): under the 10 s deep-show's export gives the encode tool to open a part, so the export hears why when it gives up. The answers that mean "the hardware is full" are `HARDWARE_FULL`: kVTInvalidSessionErr (-12903), seen on an M3 with 48 sessions open, and kVTVideoEncoderNotAvailableNowErr (-12915), which VideoToolbox documents for an encoder busy now. Any other answer fails at once.

An HEVC session requires the hardware encoder too, and waits the same way (#2140). Its parts aren't the same bytes from one session to the next even on the hardware, but VideoToolbox's software HEVC encoder refuses `kVTCompressionPropertyKey_Quality` (-12902), so an export at a quality tier that fell back to it failed whenever other sessions held the hardware. ProRes 4444 is left to the platform's choice, since most Apple chips encode it only in software.

## Proof

`the_same_frames_give_the_same_h264_part_beside_other_encodes` in `export.rs`: sessions encoding the same frames at once, beside sessions encoding other frames, give the part the same frames give alone, byte for byte, with 48 sessions open, more than an M3's hardware encoder holds. `hevc_parts_at_a_quality_encode_beside_more_sessions_than_the_hardware_holds` in `export.rs`: 48 HEVC sessions at the standard quality, opened at once, each give their four frames on the hardware.
