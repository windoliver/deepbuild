//! Issue #423: a material's texture maps on the GPU (canvas primitives: Material: texture maps).
//! Each map is uploaded once per key (its source's hash, its chain and its format, as the decode
//! worker made it) with its whole mip chain; each material's maps are one
//! bind group, group 3 of the solids' draws, with one sampler per map: linear min and mip filters,
//! its `filter` on mag, its wrap, and anisotropy up to its `filter_taps`, one tap where its filter
//! is nearest. Samplers are bindings, so changing one never recompiles a pipeline.

use std::collections::{BTreeMap, HashMap};
use std::sync::Arc;

use bytemuck::{Pod, Zeroable};
use deep_canvas::gauge::{Gauge, Kept, Place};
use deep_canvas_scene3d::horizon::Horizon;
use deep_canvas_scene3d::light::{InsetMap, Maps, Texels, Wrap};
use deep_canvas_scene3d::terrain::Normals;
use deep_gpu::counted::CountedView as _;

use crate::MAPS_INDEX;

/// The maps in the order the shader numbers them: base color, metallic-roughness, normal,
/// occlusion, emission.
pub const SLOTS: usize = 5;

/// A terrain tile's plate's full-detail normals (#2017), bound after any input a material
/// operator adds.
pub const TERRAIN_NORMALS: u32 = 40;
/// A terrain plate's horizon table (#1381), bound after its normals: a read-only storage buffer,
/// since the fragment stage's sampled textures are at the device's 16.
pub const TERRAIN_HORIZON: u32 = 41;

/// A terrain plate's own tables a solid's pixels read: its full-detail normals (#2017) and its
/// horizon table (#1381).
#[derive(Clone, Copy, Default)]
pub struct Ground<'a> {
    pub normals: Option<&'a Normals>,
    pub horizon: Option<&'a Horizon>,
}

impl<'a> Ground<'a> {
    /// A built mesh's.
    pub fn of(m: Option<&'a deep_canvas_scene3d::geom::Mesh>) -> Ground<'a> {
        Ground {
            normals: m.and_then(|m| m.terrain.as_deref()),
            horizon: m.and_then(|m| m.horizon.as_deref()),
        }
    }

    pub fn is_none(&self) -> bool {
        self.normals.is_none() && self.horizon.is_none()
    }
}

deep_gpu::paired! { slot_uniform: "scene3d.wgsl", MapSlot;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct SlotUniform {
    u: [f32; 4],
    v: [f32; 4],
}
}

deep_gpu::paired! { maps_uniform: "scene3d.wgsl", Maps;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct MapsUniform {
    slots: [SlotUniform; SLOTS],
    has: [u32; 4],
    values: [f32; 4],
}
}

/// The wgpu format a map's texels name.
pub fn format(name: &str) -> Option<wgpu::TextureFormat> {
    use wgpu::TextureFormat as F;
    Some(match name {
        "bc7-rgba-unorm-srgb" => F::Bc7RgbaUnormSrgb,
        "bc7-rgba-unorm" => F::Bc7RgbaUnorm,
        "bc5-rg-unorm" => F::Bc5RgUnorm,
        "bc4-r-unorm" => F::Bc4RUnorm,
        "rgba8unorm-srgb" => F::Rgba8UnormSrgb,
        "rgba8unorm" => F::Rgba8Unorm,
        // #1040: the web player's maps where the adapter has ASTC but no BC.
        "astc-4x4-unorm-srgb" => F::Astc {
            block: wgpu::AstcBlock::B4x4,
            channel: wgpu::AstcChannel::UnormSrgb,
        },
        "astc-4x4-unorm" => F::Astc {
            block: wgpu::AstcBlock::B4x4,
            channel: wgpu::AstcChannel::Unorm,
        },
        _ => return None,
    })
}

/// The maps' bindings: the uniform at 0, the textures, then their samplers. A material
/// operator's pipeline (#429) adds its own after them.
pub fn layout_entries() -> Vec<wgpu::BindGroupLayoutEntry> {
    let mut entries = vec![crate::buffer_entry(
        0,
        wgpu::ShaderStages::FRAGMENT,
        wgpu::BufferBindingType::Uniform,
    )];
    for k in 0..SLOTS as u32 {
        entries.push(wgpu::BindGroupLayoutEntry {
            binding: 1 + k,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Texture {
                sample_type: wgpu::TextureSampleType::Float { filterable: true },
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: false,
            },
            count: None,
        });
    }
    for k in 0..SLOTS as u32 {
        entries.push(wgpu::BindGroupLayoutEntry {
            binding: 1 + SLOTS as u32 + k,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
            count: None,
        });
    }
    entries.push(wgpu::BindGroupLayoutEntry {
        binding: TERRAIN_NORMALS,
        visibility: wgpu::ShaderStages::FRAGMENT,
        ty: wgpu::BindingType::Texture {
            sample_type: wgpu::TextureSampleType::Float { filterable: false },
            view_dimension: wgpu::TextureViewDimension::D2,
            multisampled: false,
        },
        count: None,
    });
    entries.push(crate::buffer_entry(
        TERRAIN_HORIZON,
        wgpu::ShaderStages::FRAGMENT,
        wgpu::BufferBindingType::Storage { read_only: true },
    ));
    entries
}

pub fn layout(d: &deep_gpu::counted::Wgpu) -> wgpu::BindGroupLayout {
    d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("scene3d maps"),
        entries: &layout_entries(),
    })
}

/// #1431: the maps' textures on the GPU (`Store::textures`), by their key and format.
pub static TEXTURES: Gauge = Gauge::new("Store::textures", Place::Device, 256, 256_000_000);
/// #1431: the materials' bind groups (`Store::groups`), each with its uniform buffer; a group
/// that binds a freed texture goes with it.
pub static GROUPS: Gauge = Gauge::new("Store::groups", Place::Device, 1_024, 4_000_000);
const GROUP_BYTES: u64 = std::mem::size_of::<MapsUniform>() as u64;

/// A material's bind group's index in draw keys and the store's textures it binds; the group
/// itself is the store's `indexed` entry under that index.
struct Group {
    n: u32,
    textures: Vec<String>,
}

/// What the maps put on the GPU: each texture once by key, each material's bind group once by
/// its maps, and the stand-in group a solid without maps binds. Both are held to their gauges'
/// bounds: past one, what no frame has drawn for longest goes first (#1431).
pub struct Store {
    pub layout: wgpu::BindGroupLayout,
    // cache: entries 256, bytes 256_000_000
    textures: Kept<String, (wgpu::Texture, wgpu::TextureView)>,
    /// #1381: terrain plates' horizon tables by key, and the stand-in a solid without one binds.
    horizons: BTreeMap<String, wgpu::Buffer>,
    samplers: BTreeMap<([Wrap; 2], u8, bool), wgpu::Sampler>,
    /// This frame's texels by map key (the scene's).
    pub texels: BTreeMap<String, Arc<Texels>>,
    /// #506: each view inset's picture by its key, with a count of the store's that is new for
    /// each target made, so a bind group made on an old one is never reused; and the last count.
    views: BTreeMap<String, (wgpu::TextureView, u64)>,
    view_count: u64,
    // cache: entries 1_024, bytes 4_000_000
    groups: Kept<String, Group>,
    /// #2657: each of `groups`' bind groups by its index, so a draw reads its own directly;
    /// an entry leaves with its group.
    indexed: HashMap<u32, wgpu::BindGroup>,
    /// The textures the last bind group made binds.
    bound: Vec<String>,
    pub none: wgpu::BindGroup,
    white: wgpu::TextureView,
    white_layers: wgpu::TextureView,
    /// Textures uploaded, for a check that a second load makes none.
    pub uploads: u32,
    /// The bytes the device holds for the maps' textures.
    pub bytes: u64,
    next: u32,
}

pub(crate) fn sampler(
    d: &deep_gpu::counted::Wgpu,
    wrap: [Wrap; 2],
    taps: u8,
    nearest: bool,
) -> wgpu::Sampler {
    let mode = |w: Wrap| match w {
        Wrap::Repeat => wgpu::AddressMode::Repeat,
        Wrap::Clamp => wgpu::AddressMode::ClampToEdge,
        Wrap::Mirror => wgpu::AddressMode::MirrorRepeat,
    };
    d.create_sampler(&wgpu::SamplerDescriptor {
        label: Some("scene3d map"),
        address_mode_u: mode(wrap[0]),
        address_mode_v: mode(wrap[1]),
        address_mode_w: wgpu::AddressMode::ClampToEdge,
        mag_filter: if nearest {
            wgpu::FilterMode::Nearest
        } else {
            wgpu::FilterMode::Linear
        },
        min_filter: wgpu::FilterMode::Linear,
        mipmap_filter: wgpu::MipmapFilterMode::Linear,
        anisotropy_clamp: u16::from(taps.max(1)),
        ..Default::default()
    })
}

impl Store {
    pub fn new(d: &deep_gpu::counted::Wgpu, queue: &deep_gpu::counted::Queue) -> Store {
        let layout = layout(d);
        let white = d.create_texture(&wgpu::TextureDescriptor {
            label: Some("scene3d map stand-in"),
            size: wgpu::Extent3d {
                width: 1,
                height: 1,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        crate::write_texture(queue, &white, 0, &[255; 4], 4, [1, 1]);
        let white_layers = white.counted_view(&wgpu::TextureViewDescriptor {
            dimension: Some(wgpu::TextureViewDimension::D2Array),
            ..Default::default()
        });
        let white = white.counted_view(&Default::default());
        // A placeholder until the stand-in below is bound, in an empty layout so it's valid (#1285).
        let empty = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: None,
            entries: &[],
        });
        let mut store = Store {
            none: d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: None,
                layout: &empty,
                entries: &[],
            }),
            layout,
            textures: Kept::new(&TEXTURES),
            horizons: BTreeMap::new(),
            samplers: BTreeMap::new(),
            texels: BTreeMap::new(),
            views: BTreeMap::new(),
            view_count: 0,
            groups: Kept::new(&GROUPS),
            indexed: HashMap::new(),
            bound: Vec::new(),
            white,
            white_layers,
            uploads: 0,
            bytes: 0,
            next: 1,
        };
        store.none = store.bind(d, queue, &Maps::default(), 1);
        store
    }

    /// The maps' index in draw keys (0 when none of their texels is here and no terrain's
    /// normals, so the solid draws without them), made the first time a frame draws them;
    /// `taps` is the look's (or the planted one's) default.
    pub fn group(
        &mut self,
        d: &deep_gpu::counted::Wgpu,
        queue: &deep_gpu::counted::Queue,
        maps: &Maps,
        taps: u8,
        terrain: Ground<'_>,
    ) -> u32 {
        let present: String = maps
            .slots()
            .iter()
            .map(|(_, s)| match s {
                Some(s) if self.texels.contains_key(s.key()) => '1',
                Some(s) if self.views.contains_key(&s.sha) => '1',
                _ => '0',
            })
            .collect();
        if !present.contains('1') && terrain.is_none() {
            return 0;
        }
        let normals = terrain
            .normals
            .map_or(String::new(), |n| format!("|{:016x}", n.key))
            + &terrain
                .horizon
                .map_or(String::new(), |h| format!("|h{:016x}", h.key));
        let made = maps
            .base_color
            .as_ref()
            .and_then(|s| self.views.get(&s.sha))
            .map_or(String::new(), |(_, n)| format!("|view {n}"));
        let key = format!("{}|{present}|{taps}{normals}{made}", maps.key);
        if let Some(g) = self.groups.get(&key) {
            // Its textures are this turn's too, so none is freed under it.
            let (n, textures) = (g.n, g.textures.clone());
            textures.iter().for_each(|t| _ = self.textures.touch(t));
            return n;
        }
        let layout = self.layout.clone();
        let group = self.bind_with(d, queue, maps, taps, terrain, &layout, Vec::new());
        let n = self.next;
        self.next += 1;
        let textures = std::mem::take(&mut self.bound);
        self.groups.insert(key, Group { n, textures }, GROUP_BYTES);
        self.indexed.insert(n, group);
        n
    }

    /// #1431: starts a frame's turn: what earlier frames drew may now be freed.
    pub fn turn(&mut self) {
        self.textures.turn();
        self.groups.turn();
    }

    /// #1431: frees the groups and textures no frame has drawn for longest while either is past
    /// a bound, and each group that binds a freed texture: the freed groups' indices.
    pub fn free(&mut self) -> Vec<u32> {
        let mut gone: Vec<u32> = self.groups.evict().into_iter().map(|(_, g)| g.n).collect();
        for (key, _) in self.textures.evict() {
            self.groups.retain(|_, g| {
                let keep = !g.textures.contains(&key);
                if !keep {
                    gone.push(g.n);
                }
                keep
            });
        }
        for n in &gone {
            self.indexed.remove(n);
        }
        gone
    }

    /// #506: this frame's view pictures by key; one whose target was made again counts anew.
    /// A picture that left, or whose target was made again, takes its bind groups with it.
    pub fn set_views(&mut self, views: BTreeMap<String, wgpu::TextureView>) {
        let mut old = std::mem::take(&mut self.views);
        for (key, view) in views {
            let n = match old.remove(&key) {
                Some((v, n)) if v == view => n,
                gone => {
                    if let Some((_, n)) = gone {
                        old.insert(key.clone(), (view.clone(), n));
                    }
                    self.view_count += 1;
                    self.view_count
                }
            };
            self.views.insert(key, (view, n));
        }
        for (_, (_, n)) in old {
            let stale = format!("|view {n}");
            let indexed = &mut self.indexed;
            self.groups.retain(|k, g| {
                let keep = !k.ends_with(&stale);
                if !keep {
                    indexed.remove(&g.n);
                }
                keep
            });
        }
    }

    /// The bind group of maps with key `n`, or the stand-in.
    pub fn by_index(&self, n: u32) -> &wgpu::BindGroup {
        self.indexed.get(&(n & MAPS_INDEX)).unwrap_or(&self.none)
    }

    fn texture(
        &mut self,
        d: &deep_gpu::counted::Wgpu,
        queue: &deep_gpu::counted::Queue,
        map: &str,
    ) -> Option<String> {
        self.layered(d, queue, std::slice::from_ref(&map.to_string()), false)
    }

    fn layered(
        &mut self,
        d: &deep_gpu::counted::Wgpu,
        queue: &deep_gpu::counted::Queue,
        maps: &[String],
        array: bool,
    ) -> Option<String> {
        let layers: Vec<_> = (maps.iter())
            .map(|m| self.texels.get(m).cloned())
            .collect::<Option<_>>()?;
        let t = layers.first()?.clone();
        if layers
            .iter()
            .any(|l| l.size != t.size || l.format != t.format)
        {
            return None;
        }
        // Kept by the map's key and its format.
        let key = match array {
            true => format!("layers:{}:{}", maps.join("+"), t.format),
            false => format!("{}:{}", maps.join("+"), t.format),
        };
        if self.textures.touch(&key) {
            return Some(key);
        }
        let format = format(&t.format)?;
        let size = wgpu::Extent3d {
            width: t.size[0],
            height: t.size[1],
            depth_or_array_layers: layers.len() as u32,
        };
        let texture = d.create_texture(&wgpu::TextureDescriptor {
            label: Some("scene3d map"),
            size,
            mip_level_count: t.mips,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        let (bw, bh) = format.block_dimensions();
        let block = u64::from(format.block_copy_size(None).unwrap_or(4));
        let mut total = 0u64;
        for (z, t) in layers.iter().enumerate() {
            let mut at = 0usize;
            for level in 0..t.mips {
                let w = (t.size[0] >> level).max(1);
                let h = (t.size[1] >> level).max(1);
                let (cols, rows) = (w.div_ceil(bw), h.div_ceil(bh));
                let len = (u64::from(cols) * u64::from(rows) * block) as usize;
                let bytes = t.data.get(at..at + len)?;
                deep_gpu::alloc::outside(|| {
                    queue.write_texture(
                        wgpu::TexelCopyTextureInfo {
                            texture: &texture,
                            mip_level: level,
                            origin: wgpu::Origin3d {
                                x: 0,
                                y: 0,
                                z: z as u32,
                            },
                            aspect: wgpu::TextureAspect::All,
                        },
                        bytes,
                        wgpu::TexelCopyBufferLayout {
                            offset: 0,
                            bytes_per_row: Some(cols * block as u32),
                            rows_per_image: Some(rows),
                        },
                        wgpu::Extent3d {
                            width: cols * bw,
                            height: rows * bh,
                            depth_or_array_layers: 1,
                        },
                    )
                });
                at += len;
            }
            total += at as u64;
        }
        let at = total;
        self.uploads += 1;
        self.bytes += at;
        let view = texture.counted_view(&wgpu::TextureViewDescriptor {
            dimension: array.then_some(wgpu::TextureViewDimension::D2Array),
            ..Default::default()
        });
        self.textures.insert(key.clone(), (texture, view), at);
        Some(key)
    }

    /// An image's view by its hash, uploaded the first time it's asked for, or the white
    /// stand-in when this frame holds no texels for it (#431: a material operator's texture
    /// input).
    pub fn view_of(
        &mut self,
        d: &deep_gpu::counted::Wgpu,
        queue: &deep_gpu::counted::Queue,
        sha: &str,
    ) -> wgpu::TextureView {
        match self.texture(d, queue, sha) {
            Some(key) => self.textures.peek(&key).expect("uploaded above").1.clone(),
            None => self.white.clone(),
        }
    }

    pub fn layers_view(
        &mut self,
        d: &deep_gpu::counted::Wgpu,
        queue: &deep_gpu::counted::Queue,
        shas: &[String],
    ) -> wgpu::TextureView {
        match self.layered(d, queue, shas, true) {
            Some(key) => self.textures.peek(&key).expect("uploaded above").1.clone(),
            None => self.white_layers.clone(),
        }
    }

    /// A terrain's full-detail normals as an Rg32Float texture of a texel per sample (#2017),
    /// uploaded once by its key.
    fn normals(
        &mut self,
        d: &deep_gpu::counted::Wgpu,
        queue: &deep_gpu::counted::Queue,
        n: &Normals,
    ) -> String {
        let key = format!("terrain:{:016x}", n.key);
        if !self.textures.touch(&key) {
            let texture = d.create_texture(&wgpu::TextureDescriptor {
                label: Some("scene3d terrain normals"),
                size: wgpu::Extent3d {
                    width: n.cols,
                    height: n.rows,
                    depth_or_array_layers: 1,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: wgpu::TextureFormat::Rg32Float,
                usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
                view_formats: &[],
            });
            let bytes: &[u8] = bytemuck::cast_slice(&n.xz);
            crate::write_texture(queue, &texture, 0, bytes, 8 * n.cols, [n.cols, n.rows]);
            self.uploads += 1;
            self.bytes += bytes.len() as u64;
            let view = texture.counted_view(&Default::default());
            self.textures
                .insert(key.clone(), (texture, view), bytes.len() as u64);
        }
        key
    }

    /// #1381: a terrain plate's horizon table as a storage buffer: its texels a side in the first
    /// 16 bytes, then each texel's 16 bytes row by row; uploaded once by its key, and a stand-in
    /// of one empty table for a solid without one.
    fn horizon(&mut self, d: &deep_gpu::counted::Wgpu, h: Option<&Horizon>) -> String {
        let key = h.map_or("horizon:none".to_string(), |h| {
            format!("horizon:{:016x}", h.key)
        });
        if !self.horizons.contains_key(&key) {
            let mut words: Vec<[u32; 4]> = vec![h.map_or([0; 4], |h| [h.cols, h.rows, 0, 0])];
            words.extend(h.map_or(&[][..], |h| &h.texels[..]));
            let bytes: &[u8] = bytemuck::cast_slice(&words);
            let buffer = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some("scene3d terrain horizon"),
                contents: bytes,
                usage: wgpu::BufferUsages::STORAGE,
            });
            if h.is_some() {
                self.uploads += 1;
                self.bytes += bytes.len() as u64;
            }
            self.horizons.insert(key.clone(), buffer);
        }
        key
    }

    fn bind(
        &mut self,
        d: &deep_gpu::counted::Wgpu,
        queue: &deep_gpu::counted::Queue,
        maps: &Maps,
        taps: u8,
    ) -> wgpu::BindGroup {
        let layout = self.layout.clone();
        self.bind_with(d, queue, maps, taps, Ground::default(), &layout, Vec::new())
    }

    /// `maps`' bind group in `layout`, with a terrain tile's plate's normals (#2017) and `extra`
    /// bound after the maps' own: a material operator's inputs (#429).
    #[allow(clippy::too_many_arguments)]
    pub fn bind_with(
        &mut self,
        d: &deep_gpu::counted::Wgpu,
        queue: &deep_gpu::counted::Queue,
        maps: &Maps,
        taps: u8,
        terrain: Ground<'_>,
        layout: &wgpu::BindGroupLayout,
        extra: Vec<wgpu::BindGroupEntry<'_>>,
    ) -> wgpu::BindGroup {
        let normals = terrain.normals.map(|n| self.normals(d, queue, n));
        let horizon = self.horizon(d, terrain.horizon);
        let mut u = MapsUniform::zeroed();
        u.has[3] = u32::from(normals.is_some()) | (u32::from(terrain.horizon.is_some()) << 1);
        let slots = maps.slots().map(|(_, s)| s);
        let mut keys: [Option<String>; SLOTS] = Default::default();
        let mut wraps = [([Wrap::Repeat; 2], 1u8, false); SLOTS];
        for (k, slot) in slots.iter().enumerate() {
            u.slots[k] = SlotUniform {
                u: [1.0, 0.0, 0.0, 0.0],
                v: [0.0, 1.0, 0.0, 0.0],
            };
            let Some(s) = slot else { continue };
            let (key, format) = match self.views.get(&s.sha) {
                Some(_) => (s.sha.clone(), String::new()),
                None => {
                    let Some(key) = self.texture(d, queue, s.key()) else {
                        continue;
                    };
                    (key, self.texels[s.key()].format.clone())
                }
            };
            let [r0, r1] = s.transform;
            u.slots[k] = SlotUniform {
                u: [r0[0] as f32, r0[1] as f32, r0[2] as f32, 0.0],
                v: [r1[0] as f32, r1[1] as f32, r1[2] as f32, 0.0],
            };
            u.has[0] |= 1 << k;
            if s.uv == 1 {
                u.has[1] |= 1 << k;
            }
            if k == 2 && format.starts_with("bc5") {
                u.has[2] = 1;
            }
            keys[k] = Some(key);
            // A map's own taps, else the look's; a planted look of 1 holds every map to 1.
            let one = taps == 1 || s.nearest;
            wraps[k] = (
                s.wrap,
                if one { 1 } else { s.taps.unwrap_or(taps) },
                s.nearest,
            );
        }
        u.has[0] |= match maps.inset {
            InsetMap::Map => 0,
            InsetMap::Over => 256,
            InsetMap::AtPixel => 512,
        };
        u.values = [
            maps.normal_scale as f32,
            maps.occlusion_strength as f32,
            maps.alpha_cutoff as f32,
            f32::from(wraps[0].1),
        ];
        let buffer = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("scene3d maps"),
            contents: bytemuck::bytes_of(&u),
            usage: wgpu::BufferUsages::UNIFORM,
        });
        for w in wraps {
            self.samplers
                .entry(w)
                .or_insert_with(|| sampler(d, w.0, w.1, w.2));
        }
        // #1431: the store's textures this group binds, which go with it.
        self.bound = keys
            .iter()
            .flatten()
            .chain(&normals)
            .filter(|k| self.textures.contains_key(k))
            .cloned()
            .collect();
        let texture = |k: &String| &self.textures.peek(k).expect("uploaded above").1;
        let views: Vec<&wgpu::TextureView> = keys
            .iter()
            .map(|k| match k {
                Some(k) => self.views.get(k).map_or_else(|| texture(k), |v| &v.0),
                None => &self.white,
            })
            .collect();
        let mut entries = vec![wgpu::BindGroupEntry {
            binding: 0,
            resource: buffer.as_entire_binding(),
        }];
        for (k, v) in views.iter().enumerate() {
            entries.push(wgpu::BindGroupEntry {
                binding: 1 + k as u32,
                resource: wgpu::BindingResource::TextureView(v),
            });
        }
        for (k, w) in wraps.iter().enumerate() {
            entries.push(wgpu::BindGroupEntry {
                binding: 1 + (SLOTS + k) as u32,
                resource: wgpu::BindingResource::Sampler(&self.samplers[w]),
            });
        }
        entries.push(wgpu::BindGroupEntry {
            binding: TERRAIN_NORMALS,
            resource: wgpu::BindingResource::TextureView(
                normals.as_ref().map_or(&self.white, texture),
            ),
        });
        entries.push(wgpu::BindGroupEntry {
            binding: TERRAIN_HORIZON,
            resource: self.horizons[&horizon].as_entire_binding(),
        });
        entries.extend(extra);
        d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("scene3d maps"),
            layout,
            entries: &entries,
        })
    }
}
