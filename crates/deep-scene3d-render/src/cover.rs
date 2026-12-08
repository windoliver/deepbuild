use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas_scene3d::cover::{texels, Cover, Kind, Projection, MAX_ENTRIES, MAX_MODIFY};
use deep_canvas_scene3d::light::Texels;
use deep_canvas_scene3d::scene::Scene;
use deep_gpu::counted::Written;
use deep_gpu::device::Device;

use crate::Planted;

const BINDING: u32 = 22;
const HEAD_WORDS: usize = 3;
const ENTRY_WORDS: usize = 21;
const PLATE_WORDS: usize = 8 + MAX_ENTRIES * ENTRY_WORDS;
const MAP_WORDS: usize = 4;
const NONE: u32 = u32::MAX;
const NO_SLOT: u32 = 255;
const PLANTED_PLANAR_UV: u32 = 1;
const PLANTED_SHADED_NORMAL: u32 = 2;
const UNTRANSFORMED: [[f64; 3]; 2] = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]];

pub(crate) fn entry() -> wgpu::BindGroupLayoutEntry {
    crate::buffer_entry(
        BINDING,
        wgpu::ShaderStages::FRAGMENT,
        wgpu::BufferBindingType::Storage { read_only: true },
    )
}

fn words_per_sample(c: &Cover) -> usize {
    c.stride.div_ceil(4)
}

fn texel_words(t: &Texels) -> usize {
    t.data.len() / 4
}

fn rgba8<'a>(held: &'a BTreeMap<String, Arc<Texels>>, sha: &str) -> Option<&'a Arc<Texels>> {
    held.get(&texels(sha))
        .filter(|t| t.format.starts_with("rgba8unorm"))
}

#[derive(Clone, Debug, Default, PartialEq)]
struct Shape {
    plates: Vec<(String, usize, usize, usize)>,
    maps: Vec<String>,
}

fn shape_of(covers: &[Cover]) -> Shape {
    let mut maps = Vec::new();
    for e in covers.iter().flat_map(|c| &c.entries) {
        if let Some(m) = &e.map {
            if !maps.contains(&m.sha) {
                maps.push(m.sha.clone());
            }
        }
    }
    Shape {
        plates: covers
            .iter()
            .map(|c| (c.plate.clone(), c.cols, c.rows, c.stride))
            .collect(),
        maps,
    }
}

pub struct Store {
    pub buffer: wgpu::Buffer,
    shape: Shape,
    distances: Vec<(usize, Vec<u8>)>,
    map_starts: Vec<usize>,
    table: Written,
    words: Vec<u32>,
}

fn buffer(d: &deep_gpu::counted::Wgpu, words: usize) -> wgpu::Buffer {
    d.create_buffer(&wgpu::BufferDescriptor {
        label: Some("scene3d cover"),
        size: (words.max(4) * 4) as u64,
        usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    })
}

fn write(device: &Device, buffer: &wgpu::Buffer, word: usize, bytes: &[u8]) {
    deep_gpu::alloc::outside(|| device.queue.write_buffer(buffer, (word * 4) as u64, bytes));
}

impl Store {
    pub fn new(d: &deep_gpu::counted::Wgpu) -> Store {
        Store {
            buffer: buffer(d, 4),
            shape: Shape::default(),
            distances: Vec::new(),
            map_starts: Vec::new(),
            table: Written::default(),
            words: Vec::new(),
        }
    }

    pub fn upload(&mut self, device: &Device, scene: &Scene) -> bool {
        let (covers, held) = (&scene.covers, &scene.texels);
        let shape = shape_of(covers);
        let remade = shape != self.shape;
        if remade {
            let mut at = HEAD_WORDS + covers.len() * PLATE_WORDS + shape.maps.len() * MAP_WORDS;
            self.distances = covers
                .iter()
                .map(|c| {
                    let start = at;
                    at += words_per_sample(c) * c.cols * c.rows;
                    (start, Vec::new())
                })
                .collect();
            self.map_starts = shape
                .maps
                .iter()
                .map(|sha| {
                    let start = at;
                    at += rgba8(held, sha).map_or(1, |t| texel_words(t));
                    start
                })
                .collect();
            self.buffer = buffer(&device.device, at);
            for (sha, &start) in shape.maps.iter().zip(&self.map_starts) {
                match rgba8(held, sha) {
                    Some(t) => write(device, &self.buffer, start, &t.data),
                    None => write(device, &self.buffer, start, &[255; 4]),
                }
            }
            self.table = Written::default();
            self.shape = shape;
        }
        for (c, (start, last)) in covers.iter().zip(&mut self.distances) {
            if *last == c.bytes {
                continue;
            }
            let wps = words_per_sample(c);
            let mut bytes = vec![0u8; wps * 4 * c.cols * c.rows];
            for (s, run) in c.bytes.chunks(c.stride).enumerate() {
                bytes[s * wps * 4..s * wps * 4 + c.stride].copy_from_slice(run);
            }
            write(device, &self.buffer, *start, &bytes);
            last.clone_from(&c.bytes);
        }
        remade
    }

    pub fn table(
        &mut self,
        device: &Device,
        scene: &Scene,
        picks: &BTreeMap<String, u32>,
        planted: Planted,
    ) {
        let (covers, held) = (&scene.covers, &scene.texels);
        let f = |x: f64| (x as f32).to_bits();
        let mut words = std::mem::take(&mut self.words);
        words.clear();
        words.extend([
            covers.len() as u32,
            self.shape.maps.len() as u32,
            if planted.cover_keeps_planar_uv {
                PLANTED_PLANAR_UV
            } else if planted.triplanar_by_shaded_normal {
                PLANTED_SHADED_NORMAL
            } else {
                0
            },
        ]);
        for (c, (start, _)) in covers.iter().zip(&self.distances) {
            let mut plate = vec![
                picks.get(&c.plate).copied().unwrap_or(NONE),
                c.cols as u32,
                c.rows as u32,
                c.stride as u32,
                *start as u32,
                f(c.size[0]),
                f(c.size[1]),
                c.entries.len() as u32,
            ];
            for e in &c.entries {
                let s = e.shading;
                plate.extend([
                    f(s.base[0]),
                    f(s.base[1]),
                    f(s.base[2]),
                    f(s.roughness),
                    f(s.metallic),
                ]);
                plate.push(match e.projection {
                    Projection::Uv => 0,
                    Projection::Triplanar => 1,
                    Projection::Auto => 2,
                });
                let (index, transform) = match &e.map {
                    Some(m) => (
                        self.shape
                            .maps
                            .iter()
                            .position(|s| *s == m.sha)
                            .map_or(NONE, |i| i as u32),
                        m.transform,
                    ),
                    None => (NONE, UNTRANSFORMED),
                };
                plate.push(index);
                plate.extend(transform.iter().flatten().map(|&x| f(x)));
                for j in 0..MAX_MODIFY {
                    match e.modify.get(j) {
                        Some(m) => plate.extend([
                            match m.kind {
                                Kind::Wet => 1,
                                Kind::Dust => 2,
                            },
                            f(m.amount),
                            m.slot.map_or(NO_SLOT, |b| b as u32),
                        ]),
                        None => plate.extend([0, 0, NO_SLOT]),
                    }
                }
                plate.extend([f(e.blend), f(e.span)]);
            }
            plate.resize(PLATE_WORDS, 0);
            words.extend(plate);
        }
        for (sha, &start) in self.shape.maps.iter().zip(&self.map_starts) {
            match rgba8(held, sha) {
                Some(t) => words.extend([t.size[0], t.size[1], t.mips.max(1), start as u32]),
                None => words.extend([1, 1, 1, start as u32]),
            }
        }
        deep_gpu::alloc::outside(|| {
            device
                .queue
                .write_changed(&self.buffer, &self.table, bytemuck::cast_slice(&words))
        });
        self.words = words;
    }
}
