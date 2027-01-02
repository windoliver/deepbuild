//! What the renderers drawing a scene hold on the device (#2189), for the check's memory
//! estimate: each part from the formats and sizes the renderer makes it in, so a view's estimate
//! counts what the view allocates, and what a scene's views share once (#3016).

use std::collections::BTreeSet;

use deep_canvas_scene3d::label::PAGE;
use deep_canvas_scene3d::scene::Scene;
use deep_gpu::device::Device;

use crate::mesh::FLOATS;
use crate::skins::strands;
use crate::{
    air, ao, atlas, env, local, oit, rays, shadow, spreads, sss, volumes, PassSet, Planted,
    Renderer, SolidRecord, CULLED_ITEMS, DEPTH, IDS, IDS_MS, LINEAR, MSAA,
};

/// wgpu's two buffers that validate indirect draws, made at a device's first: 1 MiB each.
const INDIRECT_VALIDATION: u64 = 2 << 20;
const TRACED_TRIANGLE: u64 = 150;

/// A renderer's bytes: `per_px` for each pixel of its internal size, `fixed` whatever that size.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Held {
    pub per_px: f64,
    pub fixed: u64,
}

impl Renderer {
    pub fn free_targets(&mut self, device: &Device) {
        self.targets = None;
        self.lens.rest();
        self.pre_tone = None;
        self.post_bind = None;
        self.output_written = None;
        self.oit = oit::Oit::new(&device.device);
        (self.resolved, self.toned_bind, self.print_source) = (None, None, None);
        self.glass = None;
        self.in_hand.rest();
        self.op_binds.clear();
        self.outlines.binds = None;
        self.subsurface = None;
        self.pyramid = None;
        self.ao.free_targets();
        self.rays.frame = None;
        self.sdf.frame = None;
        self.hidden.iter_mut().for_each(|h| h.rest());
        self.flarer.iter_mut().for_each(|f| f.rest());
        self.shafter.iter_mut().for_each(|s| s.rest());
        self.volumer.iter_mut().for_each(|v| v.rest());
        self.data_volumer.iter_mut().for_each(|v| v.rest());
        self.doffer.iter_mut().for_each(|d| d.rest());
        self.toner.iter_mut().for_each(|t| t.rest());
        if let Some(printer) = &self.printer {
            printer.lock().unwrap_or_else(|e| e.into_inner()).rest();
        }
        self.maps.set_views(Default::default());
        let sets = self.batches.values_mut().flat_map(|b| &mut b.solids);
        for cull in sets.filter_map(|(_, s)| s.cull.as_mut()) {
            cull.ao_shaded = None;
        }
        (self.emission_frame, self.normal_frame) = (None, None);
        let core = &mut self.core;
        (core.velocity, core.emission, core.normal) = (None, None, None);
        if let Some(hdr) = &mut self.hdr_pass {
            hdr.binds.clear();
        }
        self.shadow.view = None;
        (self.cascaded.texture, self.cascaded.keys) = (None, [None; 4]);
        self.locals.rest();
        self.colored.ensure(device, false, 0, 0);
        self.forget_encodings();
        self.rebind_lights(device);
        if let Some(mirror) = &mut self.mirrorer {
            mirror.free_targets(device);
        }
        if let Some(water) = &mut self.waterer {
            water.free_targets();
        }
        for view in self.views.values_mut() {
            view.free_targets(device);
        }
        self.reflections.free_targets(device);
    }
}

fn texel(f: wgpu::TextureFormat) -> u64 {
    u64::from(f.block_copy_size(None).expect("a one-aspect format"))
}

/// What the renderers drawing `scene` hold beside the view's slots and upscale:
/// - each internal pixel: the linear, ID and depth targets, the geometry pass's stored samples
///   of the color, IDs and depth, and, while a list is culled on the GPU,
///   the cull's pyramid, a third more for its mips; and
///   a quarter of the same for a mirror's own view, which draws at half the internal size
///   (#2691);
/// - whatever that size: each view's own (each solid's record, the glyph atlas where a label
///   draws, the key sun's cascades or its single map, counted whether or not a post reads it,
///   and the local lights' maps), for the view, its mirror's view, and each view inset's view
///   and its mirror's at the inset's own size (#3016); and, once for every view of the scene,
///   what they share: the meshes and material maps they draw, the environment's cubes, and
///   wgpu's buffers that validate a culled list's indirect draws.
pub fn of(scene: &Scene) -> Held {
    of_planted(scene, &Planted::default())
}

pub(crate) fn reads_samples(scene: &Scene, recorded: PassSet) -> bool {
    scene.water.is_some() && recorded.has(PassSet::WATER)
        || scene.mirror.is_some() && recorded.has(PassSet::MIRROR)
}

pub fn live(scene: &Scene, recorded: PassSet, scale: f64, rays: bool, history: bool) -> Held {
    let mut held = held(scene, &Planted::default(), recorded);
    let below = scale < 1.0 && !recorded.has(PassSet::READ_BACK);
    if below && scene.held.is_empty() && !reads_samples(scene, recorded) {
        held.per_px -= (u64::from(MSAA) * texel(LINEAR)) as f64;
    }
    let solids = || scene.layers.iter().flat_map(|l| &l.solids);
    let shares = recorded.has(PassSet::SUBSURFACE) && solids().any(spreads);
    if shares {
        held.per_px += (sss::PER_PX) as f64;
    }
    let asked = scene.shadowing.rays;
    let traces = rays && asked.asked();
    if traces {
        let lent = shares && !recorded.has(PassSet::READ_BACK);
        let normal = u64::from(!lent) * texel(ao::NORMAL);
        let lit = u64::from(asked.reflections || asked.gi)
            * (2 + u64::from(history && !lent))
            * texel(rays::light::FORMAT);
        let targets = texel(DEPTH) + texel(ao::VISIBILITY) + texel(rays::shadows_format(scene));
        held.per_px += (normal + lit + targets) as f64;
    }
    if let Some(grid) = scene.fog_grid() {
        held.fixed += volumes::grid_bytes(grid.froxels);
        held.fixed += air::bytes(volumes::layout(grid.froxels).0);
    }
    let alone = !(scene.mirror.is_some() && recorded.has(PassSet::MIRROR))
        && !(!scene.views.is_empty() && recorded.has(PassSet::VIEWS));
    for s in solids() {
        let (mut vertices, mut triangles) =
            (s.mesh.as_ref()).map_or((0, 0), |m| (m.positions.len(), m.indices.len() / 3));
        if let Some(st) = &s.strands {
            let for_each = match below && alone {
                true => strands::strands_a_ribbon_stands_for(&scene.camera, s, st, scale),
                false => 1,
            };
            let drawn = strands::Size::of(st, for_each);
            held.fixed += drawn.bytes();
            let traced = match strands::traced_apart(st, for_each) {
                Some(fewer) if traces => {
                    let fewer = strands::Size::of(st, fewer);
                    held.fixed += fewer.bytes();
                    fewer
                }
                _ => drawn,
            };
            (vertices, triangles) = (traced.vertices(), traced.triangles());
        }
        if traces {
            held.fixed += (vertices * FLOATS * 4) as u64 + triangles as u64 * TRACED_TRIANGLE;
        }
    }
    held
}

pub fn draws_after_resolve(scene: &Scene) -> bool {
    let layers = || scene.layers.iter();
    layers().any(|l| {
        !l.lines.is_empty()
            || l.labels.iter().any(|t| !(t.world || t.fog))
            || l.solids.iter().any(|s| s.stroke.is_some())
    }) || scene
        .held
        .iter()
        .any(|h| h.layer.solids.iter().any(|s| s.stroke.is_some()))
}

/// [`of`] under `planted`'s wrong estimate, if any.
pub fn of_planted(scene: &Scene, planted: &Planted) -> Held {
    held(scene, planted, PassSet::ALL)
}

fn held(scene: &Scene, planted: &Planted, recorded: PassSet) -> Held {
    let own = view(scene, planted, recorded);
    // The device makes them once, whichever renderer draws indirectly first.
    let indirect = if culls(scene) { INDIRECT_VALIDATION } else { 0 };
    let cubes = scene.sky.as_ref().map_or(0, env::bytes);
    let (meshes, maps) = assets(scene);
    Held {
        fixed: own.fixed + indirect + cubes + meshes + maps,
        ..own
    }
}

/// What one view of `scene` holds of its own, with its mirror's view and its view insets'; the
/// planted estimate_maps_per_view counts the maps again in each other view.
fn view(scene: &Scene, planted: &Planted, recorded: PassSet) -> Held {
    let samples = u64::from(MSAA);
    let mut per_px = (texel(LINEAR)
        + texel(IDS)
        + texel(DEPTH)
        + samples * (texel(LINEAR) + texel(IDS_MS) + texel(DEPTH))) as f64;
    if culls(scene) {
        per_px += texel(wgpu::TextureFormat::R32Float) as f64 * 4.0 / 3.0;
        if planted.estimate_counts_occluders_depth {
            per_px += (samples * texel(DEPTH)) as f64;
        }
    }
    per_px *= scene.camera.flat_px();
    if scene.camera.mapping.bends() {
        per_px += (texel(LINEAR) + texel(IDS) + texel(DEPTH)) as f64;
    }
    let solids = scene.every_solid().count() as u64;
    let records = solids * std::mem::size_of::<SolidRecord>() as u64;
    let map = u64::from(shadow::SIZE).pow(2) * texel(shadow::FORMAT);
    let shadows = if scene.cascaded() {
        u64::from(shadow::cascade_layers(scene, &mut Default::default())) * map
    } else if scene.sun.as_ref().is_some_and(|s| s.shadow) {
        map
    } else {
        0
    };
    let labelled = scene.every_layer().any(|l| !l.labels.is_empty());
    let atlas = u64::from(labelled)
        * (u64::from(PAGE).pow(2)
            * atlas::pages(scene, recorded) as u64
            * texel(wgpu::TextureFormat::R8Unorm));
    let mut fixed = records + atlas + shadows + local::bytes(scene);
    let again = |s: &Scene| u64::from(planted.estimate_maps_per_view) * assets(s).1;
    if let Some(m) = scene
        .mirror
        .as_ref()
        .filter(|_| recorded.has(PassSet::MIRROR))
    {
        let seen = deep_canvas_scene3d::mirror::view(scene, m, scene.size);
        let own = view(&seen, planted, PassSet::ALL);
        per_px += own.per_px / 4.0;
        fixed += own.fixed + again(&seen);
    }
    // A view inset draws at its own size (an eye inset at the frame's), whatever the view's
    // internal scale, with its own mirror at half that.
    for v in scene.views.iter().filter(|_| recorded.has(PassSet::VIEWS)) {
        let seen = deep_canvas_scene3d::views::seen(scene, v);
        let own = view(&seen, planted, PassSet::ALL);
        let px = f64::from(seen.size[0]) * f64::from(seen.size[1]);
        fixed += (own.per_px * px) as u64 + own.fixed + again(&seen);
    }
    Held { per_px, fixed }
}

/// The bytes the device holds for the meshes and for the material maps `scene` draws, each once
/// however many solids and views draw it (#3016; Material: texture maps, Cost).
fn assets(scene: &Scene) -> (u64, u64) {
    let (mut meshes, mut maps) = (BTreeSet::new(), BTreeSet::new());
    let (mut mesh_bytes, mut map_bytes) = (0, 0);
    let layers = scene.sources.as_deref().into_iter().flatten();
    for s in scene.every_layer().chain(layers).flat_map(|l| &l.solids) {
        if meshes.insert(s.shape) {
            mesh_bytes += match &s.mesh {
                Some(m) => (m.positions.len() * FLOATS * 4 + m.indices.len() * 4) as u64,
                None => {
                    let (v, i) = crate::mesh::geometry(s.shape);
                    ((v.len() + i.len()) * 4) as u64
                }
            };
        }
        for (_, slot) in s.maps.iter().flat_map(|m| m.slots()) {
            let Some(t) = slot.as_ref().and_then(|x| scene.texels.get(x.key())) else {
                continue;
            };
            if maps.insert((slot.as_ref().map(|x| x.key()), &t.format)) {
                map_bytes += t.data.len() as u64;
            }
        }
    }
    (mesh_bytes, map_bytes)
}

/// Whether a list is culled on the GPU: a layer of more items than the line, or an instancer's
/// batch.
fn culls(scene: &Scene) -> bool {
    scene
        .layers
        .iter()
        .any(|l| l.solids.len() > CULLED_ITEMS || l.solids.iter().any(|s| s.batch != 0))
}
