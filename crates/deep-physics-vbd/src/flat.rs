use crate::World;

const MAGIC: &[u8; 4] = b"vbd1";

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Unread {
    Magic,
    Short,
    Shape {
        particles: u32,
        springs: u32,
        bodies: u32,
    },
}

impl std::fmt::Display for Unread {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Unread::Magic => write!(f, "the soft-body state doesn't start with {MAGIC:?}"),
            Unread::Short => write!(f, "the soft-body state ends early"),
            Unread::Shape { particles, springs, bodies } => write!(
                f,
                "the soft-body state holds {particles} particles, {springs} springs and {bodies} bodies, not this world's"
            ),
        }
    }
}

fn tearing(w: &World) -> bool {
    w.bodies.iter().any(|b| b.tear.is_some())
}

impl World {
    pub fn flat_len(&self) -> usize {
        let n = self.x.len();
        let s = self.springs.len();
        let stress = if tearing(self) {
            4 * s + s.div_ceil(8)
        } else {
            0
        };
        16 + 24 * n + stress + self.bodies.len().div_ceil(8)
    }

    pub fn write_flat(&self, out: &mut Vec<u8>) {
        out.reserve(self.flat_len());
        out.extend_from_slice(MAGIC);
        for count in [self.x.len(), self.springs.len(), self.bodies.len()] {
            out.extend_from_slice(&(count as u32).to_le_bytes());
        }
        for p in self.x.iter().chain(&self.v) {
            for c in p {
                out.extend_from_slice(&c.to_bits().to_le_bytes());
            }
        }
        if tearing(self) {
            for s in &self.stress {
                out.extend_from_slice(&s.to_bits().to_le_bytes());
            }
            bits(out, self.torn.iter().copied());
        }
        bits(out, self.bodies.iter().map(|b| b.quarantined));
    }

    pub fn read_flat<'a>(&mut self, bytes: &'a [u8]) -> Result<&'a [u8], Unread> {
        let rest = bytes.strip_prefix(MAGIC).ok_or(Unread::Magic)?;
        let (head, mut rest) = split(rest, 12)?;
        let count = |k: usize| u32::from_le_bytes([head[k], head[k + 1], head[k + 2], head[k + 3]]);
        let (particles, springs, bodies) = (count(0), count(4), count(8));
        if (particles as usize, springs as usize, bodies as usize)
            != (self.x.len(), self.springs.len(), self.bodies.len())
        {
            return Err(Unread::Shape {
                particles,
                springs,
                bodies,
            });
        }
        let n = self.x.len();
        let (points, after) = split(rest, 24 * n)?;
        rest = after;
        let mut words = points
            .as_chunks::<4>()
            .0
            .iter()
            .map(|c| f32::from_bits(u32::from_le_bytes(*c)));
        for p in self.x.iter_mut().chain(self.v.iter_mut()) {
            for c in p.iter_mut() {
                *c = words.next().unwrap_or(0.0);
            }
        }
        if tearing(self) {
            let s = self.springs.len();
            let (stress, after) = split(rest, 4 * s)?;
            for (v, c) in self.stress.iter_mut().zip(stress.as_chunks::<4>().0) {
                *v = f32::from_bits(u32::from_le_bytes(*c));
            }
            let (torn, after) = split(after, s.div_ceil(8))?;
            for (k, t) in self.torn.iter_mut().enumerate() {
                *t = torn[k / 8] >> (k % 8) & 1 == 1;
            }
            rest = after;
        }
        let (held, after) = split(rest, self.bodies.len().div_ceil(8))?;
        for (k, b) in self.bodies.iter_mut().enumerate() {
            b.quarantined = held[k / 8] >> (k % 8) & 1 == 1;
        }
        Ok(after)
    }
}

fn split(bytes: &[u8], n: usize) -> Result<(&[u8], &[u8]), Unread> {
    if bytes.len() < n {
        return Err(Unread::Short);
    }
    Ok(bytes.split_at(n))
}

fn bits(out: &mut Vec<u8>, of: impl Iterator<Item = bool>) {
    let mut byte = 0u8;
    let mut used = 0;
    for b in of {
        byte |= u8::from(b) << used;
        used += 1;
        if used == 8 {
            out.push(byte);
            (byte, used) = (0, 0);
        }
    }
    if used > 0 {
        out.push(byte);
    }
}
