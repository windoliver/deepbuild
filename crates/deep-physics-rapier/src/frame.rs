use serde::de::DeserializeOwned;
use serde::Serialize;

const MAGIC: &[u8; 4] = b"dpk1";
const RAW: u8 = 0;
const DEFLATED: u8 = 1;
const LEVEL: u8 = 1;

pub(crate) fn encode<T: Serialize>(value: &T) -> Vec<u8> {
    postcard::to_allocvec(value).expect("a checkpoint part encodes")
}

pub(crate) fn decode<T: DeserializeOwned>(bytes: &[u8]) -> Result<T, String> {
    postcard::from_bytes(bytes).map_err(|e| e.to_string())
}

pub(crate) fn world<T: Serialize>(value: &T, squeeze: bool) -> Vec<u8> {
    let plain = encode(value);
    let (how, body) = if squeeze {
        (
            DEFLATED,
            miniz_oxide::deflate::compress_to_vec(&plain, LEVEL),
        )
    } else {
        (RAW, plain)
    };
    let mut out = Vec::with_capacity(9 + body.len());
    out.extend_from_slice(MAGIC);
    out.push(how);
    out.extend_from_slice(&(body.len() as u32).to_le_bytes());
    out.extend(body);
    out
}

pub(crate) fn world_of<T: DeserializeOwned>(bytes: &[u8]) -> Result<(T, &[u8]), String> {
    let rest = bytes
        .strip_prefix(MAGIC)
        .ok_or_else(|| format!("it doesn't start with the frame mark {MAGIC:?}"))?;
    let (&how, rest) = rest.split_first().ok_or("it ends before its encoding")?;
    let (len, rest) = rest
        .split_first_chunk::<4>()
        .ok_or("it ends before its world's length")?;
    let len = u32::from_le_bytes(*len) as usize;
    if rest.len() < len {
        return Err(format!(
            "its world needs {len} bytes and {} remain",
            rest.len()
        ));
    }
    let (body, rest) = rest.split_at(len);
    let value = match how {
        RAW => decode(body)?,
        DEFLATED => {
            let plain = miniz_oxide::inflate::decompress_to_vec(body)
                .map_err(|e| format!("its world doesn't inflate: {e:?}"))?;
            decode(&plain)?
        }
        other => return Err(format!("its world's encoding {other} is unknown")),
    };
    Ok((value, rest))
}

const RIGID: &[u8; 4] = b"dpk2";
const EMPTY: u8 = 0;
const SAME: u8 = 1;
const TAGGED: u8 = 2;
const LITERAL: u8 = 3;

struct Columns {
    words: Vec<Vec<u32>>,
    side: Vec<u8>,
}

struct Packed {
    high: Vec<u8>,
    low: Vec<u8>,
    dense: bool,
}

fn recent(seen: &mut [u32; 3], w: u32) -> u8 {
    if seen[0] == w {
        0
    } else if seen[1] == w {
        seen.swap(0, 1);
        1
    } else if seen[2] == w {
        *seen = [w, seen[0], seen[1]];
        2
    } else {
        *seen = [w, seen[0], seen[1]];
        LITERAL
    }
}

fn recalled(seen: &mut [u32; 3], tag: u8) -> u32 {
    match tag {
        0 => seen[0],
        1 => {
            seen.swap(0, 1);
            seen[0]
        }
        _ => {
            *seen = [seen[2], seen[0], seen[1]];
            seen[0]
        }
    }
}

impl Columns {
    fn new() -> Self {
        Columns {
            words: vec![Vec::new(); rapier3d::geometry::CHECKPOINT_COLUMNS],
            side: Vec::new(),
        }
    }

    fn packed(self) -> Packed {
        let (mut head, mut tags, mut literals) = (Vec::new(), Vec::new(), Vec::new());
        let mut all = 0;
        put(&mut head, self.side.len());
        head.extend_from_slice(&self.side);
        for c in &self.words {
            all += c.len();
            put(&mut head, c.len());
            let Some(first) = c.first() else {
                head.push(EMPTY);
                continue;
            };
            if c.iter().all(|w| w == first) {
                head.push(SAME);
                head.extend_from_slice(&first.to_le_bytes());
                continue;
            }
            head.push(TAGGED);
            let mut seen = [0u32; 3];
            for chunk in c.chunks(4) {
                let mut byte = 0u8;
                for (k, w) in chunk.iter().enumerate() {
                    let t = recent(&mut seen, *w);
                    if t == LITERAL {
                        literals.push(*w);
                    }
                    byte |= t << (2 * k);
                }
                tags.push(byte);
            }
        }
        let dense = literals.len() * 4 > all;
        head.extend(tags);
        let plane = |p: u32| literals.iter().map(move |w| (w >> (8 * p)) as u8);
        head.extend(plane(3).chain(plane(2)));
        Packed {
            high: head,
            low: plane(1).chain(plane(0)).collect(),
            dense,
        }
    }
}

impl rapier3d::geometry::CheckpointSink for Columns {
    #[inline]
    fn word(&mut self, column: usize, word: u32) {
        self.words[column].push(word);
    }

    fn side<T: Serialize + ?Sized>(&mut self, value: &T) {
        self.side = postcard::to_extend(value, std::mem::take(&mut self.side))
            .expect("a checkpoint part encodes");
    }
}

struct Reader<'a> {
    words: Vec<Vec<u32>>,
    read: Vec<usize>,
    side: &'a [u8],
}

impl<'a> Reader<'a> {
    fn new(bytes: &'a [u8], low: &[u8]) -> Result<Self, String> {
        let mut at = 0;
        let side_len = take(bytes, &mut at)?;
        let side = bytes
            .get(at..at + side_len)
            .ok_or("its contacts end inside their side values")?;
        at += side_len;
        let n = rapier3d::geometry::CHECKPOINT_COLUMNS;
        let mut shapes = Vec::with_capacity(n);
        for _ in 0..n {
            let len = take(bytes, &mut at)?;
            let mode = *bytes
                .get(at)
                .ok_or("its contacts end inside a column's head")?;
            at += 1;
            let same = if mode == SAME {
                let w = bytes
                    .get(at..at + 4)
                    .ok_or("its contacts end inside a column's word")?;
                at += 4;
                u32::from_le_bytes(w.try_into().expect("four bytes"))
            } else {
                0
            };
            shapes.push((len, mode, same));
        }
        let mut words = Vec::with_capacity(n);
        let tag_len: usize = shapes
            .iter()
            .filter(|s| s.1 == TAGGED)
            .map(|s| s.0.div_ceil(4))
            .sum();
        let tags = bytes
            .get(at..at + tag_len)
            .ok_or("its contacts end inside their tags")?;
        let high = bytes
            .get(at + tag_len..)
            .ok_or("its contacts end before their words")?;
        let count = low.len() / 2;
        if count * 2 != low.len() || high.len() != low.len() {
            return Err("its contacts' words aren't whole".into());
        }
        let mut literal = 0;
        let mut tags_at = 0;
        for (len, mode, same) in shapes {
            let c = match mode {
                EMPTY => Vec::new(),
                SAME => vec![same; len],
                TAGGED => {
                    let mut c = Vec::with_capacity(len);
                    let mut seen = [0u32; 3];
                    for i in 0..len {
                        let t = (tags[tags_at + i / 4] >> (2 * (i % 4))) & 3;
                        let w = if t == LITERAL {
                            if literal == count {
                                return Err("a column's words end early".into());
                            }
                            let w = u32::from_le_bytes([
                                low[count + literal],
                                low[literal],
                                high[count + literal],
                                high[literal],
                            ]);
                            literal += 1;
                            seen = [w, seen[0], seen[1]];
                            w
                        } else {
                            recalled(&mut seen, t)
                        };
                        c.push(w);
                    }
                    tags_at += len.div_ceil(4);
                    c
                }
                other => return Err(format!("a column's coding {other} is unknown")),
            };
            words.push(c);
        }
        Ok(Reader {
            words,
            read: vec![0; n],
            side,
        })
    }
}

impl rapier3d::geometry::CheckpointSource for Reader<'_> {
    #[inline]
    fn word(&mut self, column: usize) -> Result<u32, String> {
        let at = self.read[column];
        self.read[column] = at + 1;
        self.words[column]
            .get(at)
            .copied()
            .ok_or_else(|| "a column ends early".to_string())
    }

    fn side<T: DeserializeOwned>(&mut self) -> Result<T, String> {
        let (value, rest) = postcard::take_from_bytes(self.side).map_err(|e| e.to_string())?;
        self.side = rest;
        Ok(value)
    }
}

fn put(out: &mut Vec<u8>, mut n: usize) {
    while n >= 0x80 {
        out.push(n as u8 | 0x80);
        n >>= 7;
    }
    out.push(n as u8);
}

fn take(bytes: &[u8], at: &mut usize) -> Result<usize, String> {
    let mut n = 0usize;
    for shift in (0..64).step_by(7) {
        let b = *bytes.get(*at).ok_or("it ends inside a length")?;
        *at += 1;
        n |= ((b & 0x7f) as usize) << shift;
        if b < 0x80 {
            return Ok(n);
        }
    }
    Err("a length runs past 64 bits".into())
}

#[derive(Serialize)]
struct Parts<'a> {
    gravity: &'a rapier3d::math::Vector,
    integration_parameters: &'a rapier3d::dynamics::IntegrationParameters,
    islands: &'a rapier3d::dynamics::IslandManager,
    broad_phase: &'a rapier3d::geometry::BroadPhaseBvh,
    bodies: &'a rapier3d::dynamics::RigidBodySet,
    colliders: &'a rapier3d::geometry::ColliderSet,
    impulse_joints: &'a rapier3d::dynamics::ImpulseJointSet,
    multibody_joints: &'a rapier3d::dynamics::MultibodyJointSet,
    soft_bodies: &'a rapier3d::dynamics::SoftBodySet,
}

#[derive(serde::Deserialize)]
struct Owned {
    gravity: rapier3d::math::Vector,
    integration_parameters: rapier3d::dynamics::IntegrationParameters,
    islands: rapier3d::dynamics::IslandManager,
    broad_phase: rapier3d::geometry::BroadPhaseBvh,
    bodies: rapier3d::dynamics::RigidBodySet,
    colliders: rapier3d::geometry::ColliderSet,
    impulse_joints: rapier3d::dynamics::ImpulseJointSet,
    multibody_joints: rapier3d::dynamics::MultibodyJointSet,
    soft_bodies: rapier3d::dynamics::SoftBodySet,
}

fn section(plain: Vec<u8>, squeeze: bool) -> Vec<u8> {
    let (how, body) = if squeeze {
        (
            DEFLATED,
            miniz_oxide::deflate::compress_to_vec(&plain, LEVEL),
        )
    } else {
        (RAW, plain)
    };
    let mut out = Vec::with_capacity(5 + body.len());
    out.push(how);
    out.extend_from_slice(&(body.len() as u32).to_le_bytes());
    out.extend(body);
    out
}

struct Section<'a> {
    how: u8,
    body: &'a [u8],
}

fn section_of_head(bytes: &[u8]) -> Result<(Section<'_>, &[u8]), String> {
    let (&how, rest) = bytes
        .split_first()
        .ok_or("it ends before a part's encoding")?;
    let (len, rest) = rest
        .split_first_chunk::<4>()
        .ok_or("it ends before a part's length")?;
    let len = u32::from_le_bytes(*len) as usize;
    if rest.len() < len {
        return Err(format!(
            "a part needs {len} bytes and {} remain",
            rest.len()
        ));
    }
    let (body, rest) = rest.split_at(len);
    Ok((Section { how, body }, rest))
}

fn section_body(Section { how, body }: Section<'_>) -> Result<std::borrow::Cow<'_, [u8]>, String> {
    match how {
        RAW => Ok(std::borrow::Cow::Borrowed(body)),
        DEFLATED => miniz_oxide::inflate::decompress_to_vec(body)
            .map(std::borrow::Cow::Owned)
            .map_err(|e| format!("a part doesn't inflate: {e:?}")),
        other => Err(format!("a part's encoding {other} is unknown")),
    }
}

pub(crate) fn rigid(world: &rapier3d::prelude::PhysicsWorld, squeeze: bool) -> Vec<u8> {
    let parts = Parts {
        gravity: &world.gravity,
        integration_parameters: &world.integration_parameters,
        islands: &world.islands,
        broad_phase: &world.broad_phase,
        bodies: &world.bodies,
        colliders: &world.colliders,
        impulse_joints: &world.impulse_joints,
        multibody_joints: &world.multibody_joints,
        soft_bodies: &world.soft_bodies,
    };
    let (plain, packed) = beside(
        || encode(&parts),
        || {
            let mut columns = Columns::new();
            world.narrow_phase.write_checkpoint(&mut columns);
            columns.packed()
        },
    );
    let plain = plain.expect("a checkpoint part encodes");
    let squeeze = squeeze && packed.dense;
    let (rest, (low, high)) = beside(
        move || section(plain, squeeze),
        move || {
            beside(
                move || section(packed.low, squeeze),
                move || section(packed.high, squeeze),
            )
        },
    );
    let sections = [
        rest.expect("a checkpoint part deflates"),
        high,
        low.expect("a checkpoint part deflates"),
    ];
    let mut out = Vec::with_capacity(RIGID.len() + sections.iter().map(Vec::len).sum::<usize>());
    out.extend_from_slice(RIGID);
    for section in sections {
        out.extend(section);
    }
    out
}

pub(crate) fn rigid_of(bytes: &[u8]) -> Result<(rapier3d::prelude::PhysicsWorld, &[u8]), String> {
    let rest = bytes
        .strip_prefix(RIGID)
        .ok_or_else(|| format!("it doesn't start with the frame mark {RIGID:?}"))?;
    let (parts, rest) = section_of_head(rest)?;
    let (high, rest) = section_of_head(rest)?;
    let (low, rest) = section_of_head(rest)?;
    let (owned, narrow_phase) = beside(
        || decode::<Owned>(&section_body(parts)?),
        || {
            let (low, high) = beside(|| section_body(low), || section_body(high));
            high.and_then(|high| {
                let low = low.unwrap_or_else(|_| Err("its contacts don't inflate".into()))?;
                rapier3d::geometry::NarrowPhase::read_checkpoint(&mut Reader::new(&high, &low)?)
            })
        },
    );
    let owned = owned.unwrap_or_else(|_| Err("its parts don't decode".into()));
    let (owned, narrow_phase) = (owned?, narrow_phase?);
    let world = rapier3d::prelude::PhysicsWorld {
        gravity: owned.gravity,
        integration_parameters: owned.integration_parameters,
        islands: owned.islands,
        broad_phase: owned.broad_phase,
        narrow_phase,
        bodies: owned.bodies,
        colliders: owned.colliders,
        impulse_joints: owned.impulse_joints,
        multibody_joints: owned.multibody_joints,
        soft_bodies: owned.soft_bodies,
        ..Default::default()
    };
    Ok((world, rest))
}

#[cfg(not(target_arch = "wasm32"))]
fn beside<A: Send, B>(
    a: impl FnOnce() -> A + Send,
    b: impl FnOnce() -> B,
) -> (std::thread::Result<A>, B) {
    std::thread::scope(|scope| {
        let a = scope.spawn(a);
        let b = b();
        (a.join(), b)
    })
}

#[cfg(target_arch = "wasm32")]
fn beside<A, B>(a: impl FnOnce() -> A, b: impl FnOnce() -> B) -> (std::thread::Result<A>, B) {
    let a = a();
    (Ok(a), b())
}
