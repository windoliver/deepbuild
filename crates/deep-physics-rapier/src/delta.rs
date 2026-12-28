use std::collections::HashMap;

const BLOCK: usize = 32;
const PRIME: u64 = 0x0000_0100_0000_01b3;
const LITERAL: u8 = 0;
const COPY: u8 = 1;

pub(crate) struct Reference {
    bytes: Vec<u8>,
    blocks: HashMap<u64, usize>,
}

fn hash(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0u64, |h, b| {
        h.wrapping_mul(PRIME).wrapping_add(u64::from(*b))
    })
}

fn put(out: &mut Vec<u8>, mut n: u64) {
    while n >= 0x80 {
        out.push(n as u8 | 0x80);
        n >>= 7;
    }
    out.push(n as u8);
}

fn literal(out: &mut Vec<u8>, bytes: &[u8]) {
    if !bytes.is_empty() {
        out.push(LITERAL);
        put(out, bytes.len() as u64);
        out.extend_from_slice(bytes);
    }
}

fn zigzag(n: isize) -> u64 {
    ((n << 1) ^ (n >> (isize::BITS - 1))) as u64
}

impl Reference {
    pub(crate) fn new(bytes: Vec<u8>) -> Reference {
        let mut blocks = HashMap::new();
        for at in (0..bytes.len().saturating_sub(BLOCK - 1)).step_by(BLOCK) {
            blocks.entry(hash(&bytes[at..at + BLOCK])).or_insert(at);
        }
        Reference { bytes, blocks }
    }

    pub(crate) fn encode(&self, target: &[u8]) -> Vec<u8> {
        let (from, n) = (&self.bytes, target.len());
        let top = (1..BLOCK).fold(1u64, |p, _| p.wrapping_mul(PRIME));
        let mut out = Vec::new();
        let (mut start, mut p, mut diagonal, mut ended) = (0, 0, 0isize, 0usize);
        let mut h = if n >= BLOCK {
            hash(&target[..BLOCK])
        } else {
            0
        };
        while p + BLOCK <= n {
            let matches = |at: usize| from.get(at..at + BLOCK) == Some(&target[p..p + BLOCK]);
            let along = p.checked_add_signed(diagonal).filter(|at| matches(*at));
            let found = along.or_else(|| self.blocks.get(&h).copied().filter(|at| matches(*at)));
            let Some(at) = found else {
                if p + BLOCK < n {
                    h = h
                        .wrapping_sub(u64::from(target[p]).wrapping_mul(top))
                        .wrapping_mul(PRIME)
                        .wrapping_add(u64::from(target[p + BLOCK]));
                }
                p += 1;
                continue;
            };
            let mut len = BLOCK;
            while at + len < from.len() && p + len < n && from[at + len] == target[p + len] {
                len += 1;
            }
            let mut back = 0;
            while back < p - start && back < at && from[at - back - 1] == target[p - back - 1] {
                back += 1;
            }
            literal(&mut out, &target[start..p - back]);
            out.push(COPY);
            put(&mut out, zigzag((at - back) as isize - ended as isize));
            put(&mut out, (len + back) as u64);
            ended = at + len;
            diagonal = at as isize - p as isize;
            p += len;
            start = p;
            if p + BLOCK <= n {
                h = hash(&target[p..p + BLOCK]);
            }
        }
        literal(&mut out, &target[start..]);
        out
    }

    pub(crate) fn decode(&self, mut delta: &[u8]) -> Option<Vec<u8>> {
        fn get(delta: &mut &[u8]) -> Option<u64> {
            let mut n = 0u64;
            for shift in (0..64).step_by(7) {
                let (b, rest) = delta.split_first()?;
                *delta = rest;
                n |= u64::from(b & 0x7f) << shift;
                if b & 0x80 == 0 {
                    return Some(n);
                }
            }
            None
        }
        let (mut out, mut ended) = (Vec::new(), 0usize);
        while let Some((op, rest)) = delta.split_first() {
            delta = rest;
            match *op {
                LITERAL => {
                    let len = usize::try_from(get(&mut delta)?).ok()?;
                    let (head, tail) = (delta.get(..len)?, delta.get(len..)?);
                    out.extend_from_slice(head);
                    delta = tail;
                }
                COPY => {
                    let z = get(&mut delta)?;
                    let shift = (z >> 1) as isize ^ -((z & 1) as isize);
                    let at = ended.checked_add_signed(shift)?;
                    let len = usize::try_from(get(&mut delta)?).ok()?;
                    ended = at.checked_add(len)?;
                    out.extend_from_slice(self.bytes.get(at..ended)?);
                }
                _ => return None,
            }
        }
        Some(out)
    }
}

#[cfg(test)]
mod tests {
    use super::Reference;

    fn varied(n: usize, seed: u64) -> Vec<u8> {
        let mut s = seed;
        (0..n)
            .map(|_| {
                s = s
                    .wrapping_mul(6364136223846793005)
                    .wrapping_add(1442695040888963407);
                (s >> 56) as u8
            })
            .collect()
    }

    #[test]
    fn a_state_with_a_few_changed_and_inserted_bytes_decodes_exactly_and_costs_far_less_than_itself(
    ) {
        let reference = varied(200_000, 7);
        let mut state = reference.clone();
        state[1_000] ^= 0xff;
        state.splice(50_000..50_000, varied(300, 9));
        state[150_000..150_040].copy_from_slice(&varied(40, 11));
        for at in (160_000..190_000).step_by(100) {
            state[at] ^= 0x55;
        }
        let r = Reference::new(reference);
        let delta = r.encode(&state);
        assert_eq!(r.decode(&delta), Some(state));
        assert!(delta.len() < 2_500, "{} B", delta.len());
    }

    #[test]
    fn a_state_unlike_the_reference_decodes_exactly() {
        let r = Reference::new(varied(5_000, 1));
        let state = varied(7_777, 2);
        assert_eq!(r.decode(&r.encode(&state)), Some(state));
        assert_eq!(r.decode(&r.encode(&[])), Some(Vec::new()));
    }

    #[test]
    fn a_cut_delta_decodes_to_nothing() {
        let r = Reference::new(varied(5_000, 1));
        let delta = r.encode(&varied(6_000, 3));
        assert_eq!(r.decode(&delta[..delta.len() - 1]), None);
    }
}
