//! relay@1's wire (packages/contracts/slots/relay@1.json): its committed digest, the relay's
//! limits, match IDs and the frame in its documented little-endian layout.

/// The protocol a relay's hello must name.
pub const PROTOCOL: &str = "relay@1";
/// #277: relay@2 (packages/contracts/slots/relay@2.json), beside relay@1: a copy asks for it by the
/// WebSocket subprotocol `relay.2` (a subprotocol is an HTTP token, which holds no `@`), and a
/// relay that speaks it says so in its hello.
pub const PROTOCOL2: &str = "relay@2";
pub const SUBPROTOCOL2: &str = "relay.2";
/// A frame's header: match 16 B, player u8, confirmed u32, first u32, count u16.
pub const HEADER: usize = 27;
/// The shipped relay's limits per connection (canvas primitives: Net: relay protocol relay@1).
pub const FRAMES_PER_S: u64 = 240;
pub const FRAME_BYTES: u64 = 65_536;

pub type MatchId = [u8; 16];

/// relay@1's digest as committed in packages/contracts/digests.json.
pub fn digest() -> String {
    digest_of(PROTOCOL)
}

/// A relay protocol's digest as committed in packages/contracts/digests.json.
pub fn digest_of(protocol: &str) -> String {
    let digests: serde_json::Value =
        serde_json::from_str(include_str!("../../../packages/contracts/digests.json"))
            .unwrap_or_default();
    digests[protocol].as_str().unwrap_or_default().to_string()
}

/// Bytes as lowercase hex.
pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// A match ID from its 32 lowercase hex digits.
pub fn match_id(text: &str) -> Option<MatchId> {
    if text.len() != 32 || !text.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) {
        return None;
    }
    let mut id = [0; 16];
    for (i, byte) in id.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&text[2 * i..2 * i + 2], 16).ok()?;
    }
    Some(id)
}

/// What a relay's hello allows per connection.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Limits {
    pub frames_per_s: u64,
    pub frame_bytes: u64,
}

/// The host a relay URL names: `https://<host>[/...]` → `<host>`.
pub fn host(relay: &str) -> String {
    let rest = relay.strip_prefix("https://").unwrap_or(relay);
    rest.split('/').next().unwrap_or_default().to_string()
}

/// The hello check: a relay that names another protocol or digest, or no limits, is refused
/// before anything is sent, naming its host and what it answered.
pub fn check_hello(host: &str, hello: &serde_json::Value) -> Result<Limits, String> {
    check_hello_as(host, hello, PROTOCOL)
}

/// The hello check for the protocol `want` the copy asked for (#277: relay@2).
pub fn check_hello_as(host: &str, hello: &serde_json::Value, want: &str) -> Result<Limits, String> {
    speaks(host, hello, want)?;
    limits(hello)
        .ok_or_else(|| format!("refused the relay {host}: its hello names no usable limits"))
}

pub fn speaks(host: &str, hello: &serde_json::Value, want: &str) -> Result<(), String> {
    let protocol = hello["protocol"].as_str().unwrap_or("nothing");
    if protocol != want {
        return Err(format!(
            "refused the relay {host}: its hello answered {protocol}, not {want}"
        ));
    }
    let (digest, committed) = (hello["digest"].as_str().unwrap_or("none"), digest_of(want));
    if digest != committed {
        return Err(format!(
            "refused the relay {host}: its hello answered {want} with the digest {digest}, not the committed {committed}"
        ));
    }
    Ok(())
}

pub fn limits(hello: &serde_json::Value) -> Option<Limits> {
    let limit = |name: &str| hello["limits"][name].as_u64().filter(|n| *n > 0);
    match (limit("frames_per_s"), limit("frame_bytes")) {
        (Some(frames_per_s), Some(frame_bytes)) if frame_bytes > HEADER as u64 => Some(Limits {
            frames_per_s,
            frame_bytes,
        }),
        _ => None,
    }
}

pub const SHIPPED: Limits = Limits {
    frames_per_s: FRAMES_PER_S,
    frame_bytes: FRAME_BYTES,
};

pub const RATE_SECONDS: u32 = 3;

#[derive(Clone, Copy, Debug, Default)]
pub struct Rate {
    second: u64,
    count: u64,
    over: u32,
}

impl Rate {
    pub fn passed(&mut self, second: u64, frames_per_s: u64) -> bool {
        if second != self.second {
            if second != self.second + 1 || self.count <= frames_per_s {
                self.over = 0;
            }
            self.second = second;
            self.count = 0;
        }
        self.count += 1;
        if self.count == frames_per_s + 1 {
            self.over += 1;
        }
        self.over >= RATE_SECONDS
    }
}

/// One frame: a copy's steps from `first`, each step's entries opaque to the relay.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Frame {
    pub game: MatchId,
    pub player: u8,
    /// The lowest step this copy holds every player's entries for.
    pub confirmed: u32,
    pub first: u32,
    pub steps: Vec<Vec<u8>>,
}

impl Frame {
    pub fn encode(&self) -> Vec<u8> {
        let mut out =
            Vec::with_capacity(HEADER + self.steps.iter().map(|s| 2 + s.len()).sum::<usize>());
        out.extend_from_slice(&self.game);
        out.push(self.player);
        out.extend_from_slice(&self.confirmed.to_le_bytes());
        out.extend_from_slice(&self.first.to_le_bytes());
        out.extend_from_slice(&(self.steps.len() as u16).to_le_bytes());
        for step in &self.steps {
            out.extend_from_slice(&(step.len() as u16).to_le_bytes());
            out.extend_from_slice(step);
        }
        out
    }

    /// Reads a frame, naming the field that doesn't fit.
    pub fn decode(bytes: &[u8]) -> Result<Frame, String> {
        if bytes.len() < HEADER {
            return Err(format!(
                "{} bytes, short of the {HEADER}-byte header",
                bytes.len()
            ));
        }
        let u32_at =
            |at: usize| u32::from_le_bytes(bytes[at..at + 4].try_into().unwrap_or_default());
        let count = u16::from_le_bytes([bytes[25], bytes[26]]);
        let mut steps = Vec::with_capacity(count as usize);
        let mut at = HEADER;
        for step in 0..count {
            let Some(len) = bytes.get(at..at + 2) else {
                return Err(format!(
                    "count {count}, yet the frame ends before step {step}'s bytes"
                ));
            };
            let len = u16::from_le_bytes([len[0], len[1]]) as usize;
            let Some(entries) = bytes.get(at + 2..at + 2 + len) else {
                return Err(format!(
                    "step {step}'s bytes {len} run past the frame's end"
                ));
            };
            steps.push(entries.to_vec());
            at += 2 + len;
        }
        if at != bytes.len() {
            return Err(format!(
                "count {count}, yet {} bytes follow its steps",
                bytes.len() - at
            ));
        }
        Ok(Frame {
            game: bytes[..16].try_into().unwrap_or_default(),
            player: bytes[16],
            confirmed: u32_at(17),
            first: u32_at(21),
            steps,
        })
    }
}

/// #5870 spike, on its branch alone: relay@1's frame with a two-byte seat, so one match can seat
/// past 255 copies. Header: match 16 B, player u16, confirmed u32, first u32, count u16.
pub const WIDE_HEADER: usize = 28;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct WideFrame {
    pub game: MatchId,
    pub player: u16,
    pub confirmed: u32,
    pub first: u32,
    pub steps: Vec<Vec<u8>>,
}

impl WideFrame {
    pub fn encode(&self) -> Vec<u8> {
        let size = WIDE_HEADER + self.steps.iter().map(|s| 2 + s.len()).sum::<usize>();
        let mut out = Vec::with_capacity(size);
        out.extend_from_slice(&self.game);
        out.extend_from_slice(&self.player.to_le_bytes());
        out.extend_from_slice(&self.confirmed.to_le_bytes());
        out.extend_from_slice(&self.first.to_le_bytes());
        out.extend_from_slice(&(self.steps.len() as u16).to_le_bytes());
        for step in &self.steps {
            out.extend_from_slice(&(step.len() as u16).to_le_bytes());
            out.extend_from_slice(step);
        }
        out
    }

    pub fn decode(bytes: &[u8]) -> Result<WideFrame, String> {
        if bytes.len() < WIDE_HEADER {
            return Err(format!("{} bytes, short of the wide header", bytes.len()));
        }
        let u32_at = |at: usize| {
            u32::from_le_bytes([bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]])
        };
        let count = u16::from_le_bytes([bytes[26], bytes[27]]);
        let mut steps = Vec::with_capacity(count as usize);
        let mut at = WIDE_HEADER;
        for step in 0..count {
            let Some(len) = bytes.get(at..at + 2) else {
                return Err(format!(
                    "count {count}, yet the frame ends before step {step}"
                ));
            };
            let len = u16::from_le_bytes([len[0], len[1]]) as usize;
            let Some(entries) = bytes.get(at + 2..at + 2 + len) else {
                return Err(format!(
                    "step {step}'s bytes {len} run past the frame's end"
                ));
            };
            steps.push(entries.to_vec());
            at += 2 + len;
        }
        let mut game = [0; 16];
        game.copy_from_slice(&bytes[..16]);
        Ok(WideFrame {
            game,
            player: u16::from_le_bytes([bytes[16], bytes[17]]),
            confirmed: u32_at(18),
            first: u32_at(22),
            steps,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_frame_reads_back_field_by_field() {
        let f = Frame {
            game: [7; 16],
            player: 3,
            confirmed: 0x0102_0304,
            first: 0x0a0b_0c0d,
            steps: vec![vec![1, 2], vec![]],
        };
        let bytes = f.encode();
        assert_eq!(&bytes[17..21], &[4, 3, 2, 1]);
        assert_eq!(&bytes[21..25], &[0x0d, 0x0c, 0x0b, 0x0a]);
        assert_eq!(&bytes[25..27], &[2, 0]);
        assert_eq!(Frame::decode(&bytes), Ok(f));
        assert!(Frame::decode(&bytes[..bytes.len() - 1]).is_err());
    }

    #[test]
    fn three_seconds_running_past_the_rate_close_a_connection() {
        let flood = |rate: &mut Rate, second: u64, frames: u64| {
            (0..frames).any(|_| rate.passed(second, FRAMES_PER_S))
        };
        let mut rate = Rate::default();
        assert!(!flood(&mut rate, 0, 300) && !flood(&mut rate, 1, 300));
        assert!(
            flood(&mut rate, 2, 300),
            "the third second running closes it"
        );
        let mut rate = Rate::default();
        assert!(!flood(&mut rate, 0, 300) && !flood(&mut rate, 1, 300));
        assert!(
            !flood(&mut rate, 2, 100) && !flood(&mut rate, 3, 300) && !flood(&mut rate, 4, 300)
        );
        assert!(flood(&mut rate, 5, 300));
        let mut slow = Rate::default();
        assert!((0..3).all(|s| !flood(&mut slow, s, 30)));
        assert!((3..6).any(|s| (0..31).any(|_| slow.passed(s, 30))));
    }

    #[test]
    fn the_digest_is_the_committed_one() {
        assert!(
            digest().starts_with("d1:") && digest().len() == 67,
            "{}",
            digest()
        );
        assert_eq!(match_id(&hex(&[0xab; 16])), Some([0xab; 16]));
        assert_eq!(match_id("AB"), None);
    }
}
