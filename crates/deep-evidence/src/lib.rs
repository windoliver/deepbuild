mod fields;
pub mod scrub;
mod text;

use sha2::digest::generic_array::GenericArray;

pub const INITIAL: [u32; 8] = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];
pub const MAX_BYTES: u64 = (1 << 53) - 1;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Sha256 {
    words: [u32; 8],
    bytes: u64,
    tail: Vec<u8>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum DigestError {
    Continuation,
    Tail,
    TooLong,
}

impl std::fmt::Display for DigestError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            DigestError::Continuation => "invalid SHA-256 continuation",
            DigestError::Tail => "invalid SHA-256 continuation tail",
            DigestError::TooLong => "SHA-256 input exceeds the exact byte-count range",
        })
    }
}

impl Default for Sha256 {
    fn default() -> Self {
        Sha256 {
            words: INITIAL,
            bytes: 0,
            tail: Vec::with_capacity(64),
        }
    }
}

impl Sha256 {
    pub fn resume(words: [u32; 8], bytes: u64, tail: &[u8]) -> Result<Sha256, DigestError> {
        if bytes > MAX_BYTES {
            return Err(DigestError::Continuation);
        }
        if tail.len() as u64 != bytes % 64 {
            return Err(DigestError::Tail);
        }
        let mut kept = Vec::with_capacity(64);
        kept.extend_from_slice(tail);
        Ok(Sha256 {
            words,
            bytes,
            tail: kept,
        })
    }

    pub fn words(&self) -> [u32; 8] {
        self.words
    }

    pub fn bytes(&self) -> u64 {
        self.bytes
    }

    pub fn tail(&self) -> &[u8] {
        &self.tail
    }

    pub fn update(&mut self, mut data: &[u8]) -> Result<(), DigestError> {
        let total = self
            .bytes
            .checked_add(data.len() as u64)
            .filter(|&n| n <= MAX_BYTES)
            .ok_or(DigestError::TooLong)?;
        self.bytes = total;
        if !self.tail.is_empty() {
            let take = (64 - self.tail.len()).min(data.len());
            self.tail.extend_from_slice(&data[..take]);
            data = &data[take..];
            if self.tail.len() < 64 {
                return Ok(());
            }
            let block: [u8; 64] = self.tail[..].try_into().expect("a full block");
            compress256(&mut self.words, &[block]);
            self.tail.clear();
        }
        let (blocks, rest) = data.as_chunks::<64>();
        compress256(&mut self.words, blocks);
        self.tail.extend_from_slice(rest);
        Ok(())
    }

    pub fn finish(&self) -> [u8; 32] {
        let mut words = self.words;
        let mut last = [0u8; 128];
        let len = self.tail.len();
        last[..len].copy_from_slice(&self.tail);
        last[len] = 0x80;
        let end = if len < 56 { 64 } else { 128 };
        last[end - 8..end].copy_from_slice(&(self.bytes * 8).to_be_bytes());
        let (blocks, _) = last[..end].as_chunks::<64>();
        compress256(&mut words, blocks);
        let mut out = [0u8; 32];
        for (chunk, word) in out.as_chunks_mut::<4>().0.iter_mut().zip(words) {
            chunk.copy_from_slice(&word.to_be_bytes());
        }
        out
    }
}

fn compress256(words: &mut [u32; 8], blocks: &[[u8; 64]]) {
    for block in blocks {
        sha2::compress256(words, std::slice::from_ref(GenericArray::from_slice(block)));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sha2::Digest;

    fn hex(bytes: &[u8]) -> String {
        bytes.iter().map(|b| format!("{b:02x}")).collect()
    }

    #[test]
    fn matches_sha2_at_every_length_around_the_padding_edges() {
        let data: Vec<u8> = (0..300u32).map(|i| (i * 31 % 251) as u8).collect();
        for len in 0..data.len() {
            let mut hash = Sha256::default();
            hash.update(&data[..len]).unwrap();
            assert_eq!(
                hex(&hash.finish()),
                hex(&sha2::Sha256::digest(&data[..len])),
                "{len}"
            );
        }
    }

    #[test]
    fn a_resumed_state_continues_where_it_stopped() {
        let data: Vec<u8> = (0..1000u32).map(|i| (i * 7 % 256) as u8).collect();
        for cut in [0, 1, 63, 64, 65, 500, 999] {
            let mut first = Sha256::default();
            first.update(&data[..cut]).unwrap();
            let mut resumed = Sha256::resume(first.words(), first.bytes(), first.tail()).unwrap();
            for piece in data[cut..].chunks(37) {
                resumed.update(piece).unwrap();
            }
            assert_eq!(
                hex(&resumed.finish()),
                hex(&sha2::Sha256::digest(&data)),
                "{cut}"
            );
        }
    }

    #[test]
    fn a_tail_that_disagrees_with_the_byte_count_is_refused() {
        assert_eq!(Sha256::resume(INITIAL, 3, b"ab"), Err(DigestError::Tail));
        assert_eq!(
            Sha256::resume(INITIAL, MAX_BYTES + 1, b""),
            Err(DigestError::Continuation)
        );
    }
}
