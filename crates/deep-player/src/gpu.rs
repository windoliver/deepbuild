//! The player's GPU layer on WebGPU through wgpu (#172): the device it asks for is exactly the
//! bundle's `gpu_needs` (its features, and its limits laid over WebGPU's spec defaults), never the
//! adapter's own limits, so WebGPU's validation catches any use past them on every machine. Each
//! frame's pixels, sRGB-encoded RGBA, are uploaded and drawn onto the page's canvas, whose
//! format keeps them as they are: an sRGB canvas. Only the full set (#1490) carries the GPU layer
//! and scene3d's renderer, for its 3D frames.

#[cfg(feature = "full")]
use std::sync::Arc;

#[cfg(feature = "full")]
use deep_canvas_scene3d::look::Look3;
#[cfg(feature = "full")]
use deep_canvas_scene3d::scene::Scene;
#[cfg(feature = "full")]
use deep_gpu::counted::CountedView as _;
use serde_json::Value;
use wasm_bindgen::prelude::*;

const BLIT: &str = r#"
@group(0) @binding(0) var frame: texture_2d<f32>;
@group(0) @binding(1) var pick: sampler;
struct Out { @builtin(position) at: vec4<f32>, @location(0) uv: vec2<f32> };
@vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
  let uv = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
  var o: Out;
  o.at = vec4<f32>(uv * vec2<f32>(2.0, -2.0) + vec2<f32>(-1.0, 1.0), 0.0, 1.0);
  o.uv = uv;
  return o;
}
@fragment fn fs(o: Out) -> @location(0) vec4<f32> { return textureSample(frame, pick, o.uv); }
"#;

fn fail(what: impl std::fmt::Display) -> JsValue {
    JsValue::from_str(&what.to_string())
}

/// The features `needs` lists by their WebGPU names, as wgpu's.
fn features(needs: &Value) -> wgpu::Features {
    let mut out = wgpu::Features::empty();
    for name in needs["features"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
    {
        out |= match name {
            "depth-clip-control" => wgpu::Features::DEPTH_CLIP_CONTROL,
            "clip-distances" => wgpu::Features::CLIP_DISTANCES,
            "depth32float-stencil8" => wgpu::Features::DEPTH32FLOAT_STENCIL8,
            "texture-compression-bc" => wgpu::Features::TEXTURE_COMPRESSION_BC,
            "texture-compression-etc2" => wgpu::Features::TEXTURE_COMPRESSION_ETC2,
            "texture-compression-astc" => wgpu::Features::TEXTURE_COMPRESSION_ASTC,
            "timestamp-query" => wgpu::Features::TIMESTAMP_QUERY,
            "indirect-first-instance" => wgpu::Features::INDIRECT_FIRST_INSTANCE,
            "shader-f16" => wgpu::Features::SHADER_F16,
            "rg11b10ufloat-renderable" => wgpu::Features::RG11B10UFLOAT_RENDERABLE,
            "bgra8unorm-storage" => wgpu::Features::BGRA8UNORM_STORAGE,
            "float32-filterable" => wgpu::Features::FLOAT32_FILTERABLE,
            _ => wgpu::Features::empty(),
        };
    }
    out
}

/// WebGPU's spec-default limits with the ones `needs` lists laid on, by their WebGPU names.
fn limits(needs: &Value) -> wgpu::Limits {
    let mut l = wgpu::Limits::defaults();
    for (name, v) in needs["limits"].as_object().into_iter().flatten() {
        let Some(n) = v.as_u64() else { continue };
        let n32 = u32::try_from(n).unwrap_or(u32::MAX);
        match name.as_str() {
            "maxTextureDimension1D" => l.max_texture_dimension_1d = n32,
            "maxTextureDimension2D" => l.max_texture_dimension_2d = n32,
            "maxTextureDimension3D" => l.max_texture_dimension_3d = n32,
            "maxTextureArrayLayers" => l.max_texture_array_layers = n32,
            "maxBindGroups" => l.max_bind_groups = n32,
            "maxBindGroupsPlusVertexBuffers" => l.max_bind_groups_plus_vertex_buffers = n32,
            "maxBindingsPerBindGroup" => l.max_bindings_per_bind_group = n32,
            "maxDynamicUniformBuffersPerPipelineLayout" => {
                l.max_dynamic_uniform_buffers_per_pipeline_layout = n32
            }
            "maxDynamicStorageBuffersPerPipelineLayout" => {
                l.max_dynamic_storage_buffers_per_pipeline_layout = n32
            }
            "maxSampledTexturesPerShaderStage" => l.max_sampled_textures_per_shader_stage = n32,
            "maxSamplersPerShaderStage" => l.max_samplers_per_shader_stage = n32,
            "maxStorageBuffersPerShaderStage" => l.max_storage_buffers_per_shader_stage = n32,
            "maxStorageTexturesPerShaderStage" => l.max_storage_textures_per_shader_stage = n32,
            "maxUniformBuffersPerShaderStage" => l.max_uniform_buffers_per_shader_stage = n32,
            "maxUniformBufferBindingSize" => l.max_uniform_buffer_binding_size = n,
            "maxStorageBufferBindingSize" => l.max_storage_buffer_binding_size = n,
            "minUniformBufferOffsetAlignment" => l.min_uniform_buffer_offset_alignment = n32,
            "minStorageBufferOffsetAlignment" => l.min_storage_buffer_offset_alignment = n32,
            "maxVertexBuffers" => l.max_vertex_buffers = n32,
            "maxBufferSize" => l.max_buffer_size = n,
            "maxVertexAttributes" => l.max_vertex_attributes = n32,
            "maxVertexBufferArrayStride" => l.max_vertex_buffer_array_stride = n32,
            "maxInterStageShaderVariables" => l.max_inter_stage_shader_variables = n32,
            "maxColorAttachments" => l.max_color_attachments = n32,
            "maxColorAttachmentBytesPerSample" => l.max_color_attachment_bytes_per_sample = n32,
            "maxComputeWorkgroupStorageSize" => l.max_compute_workgroup_storage_size = n32,
            "maxComputeInvocationsPerWorkgroup" => l.max_compute_invocations_per_workgroup = n32,
            "maxComputeWorkgroupSizeX" => l.max_compute_workgroup_size_x = n32,
            "maxComputeWorkgroupSizeY" => l.max_compute_workgroup_size_y = n32,
            "maxComputeWorkgroupSizeZ" => l.max_compute_workgroup_size_z = n32,
            "maxComputeWorkgroupsPerDimension" => l.max_compute_workgroups_per_dimension = n32,
            _ => {}
        }
    }
    l
}

#[cfg(feature = "full")]
fn view(texture: &wgpu::Texture) -> wgpu::TextureView {
    texture.counted_view(&Default::default())
}

#[cfg(not(feature = "full"))]
fn view(texture: &wgpu::Texture) -> wgpu::TextureView {
    texture.create_view(&Default::default())
}

/// The page's canvas on a WebGPU device.
#[wasm_bindgen]
pub struct Gpu {
    #[cfg(feature = "full")]
    device: deep_gpu::counted::Wgpu,
    #[cfg(not(feature = "full"))]
    device: wgpu::Device,
    queue: wgpu::Queue,
    surface: wgpu::Surface<'static>,
    format: wgpu::TextureFormat,
    pipeline: wgpu::RenderPipeline,
    /// The same pipeline blending a straight-alpha picture over what the canvas holds: the 2D
    /// writer layers over a 3D frame.
    over: wgpu::RenderPipeline,
    #[cfg(feature = "full")]
    overlay: Option<(Arc<Vec<u8>>, wgpu::BindGroup)>,
    /// The device as the 3D renderer draws on it, and the renderer, made on the first 3D frame.
    #[cfg(feature = "full")]
    deep: Arc<deep_gpu::device::Device>,
    #[cfg(feature = "full")]
    scene: Option<deep_scene3d_render::Renderer>,
    #[cfg(feature = "full")]
    views: std::collections::BTreeMap<String, View>,
    /// #1042: the effects' post stage, made on the first frame whose light it draws.
    #[cfg(feature = "full")]
    fx: Option<deep_effects_render::frame::Effects>,
    layout: wgpu::BindGroupLayout,
    sampler: wgpu::Sampler,
    size: [u32; 2],
    backend: String,
    adapter: String,
    /// The features the device was asked for and given.
    #[cfg_attr(not(feature = "full"), allow(dead_code))]
    features: wgpu::Features,
    raised: Raised,
}

#[cfg(feature = "full")]
struct View {
    size: [u32; 2],
    target: wgpu::TextureView,
    picture: wgpu::BindGroup,
    border: wgpu::BindGroup,
    renderer: deep_scene3d_render::Renderer,
    fx: deep_effects_render::frame::Effects,
}

type Raised = std::sync::Arc<std::sync::Mutex<Vec<(String, String)>>>;

const RAISED_EVENT: &str = "deep-gpu-raised";

fn hear_errors(device: &wgpu::Device) -> Raised {
    let raised = Raised::default();
    let sink = raised.clone();
    device.on_uncaptured_error(std::sync::Arc::new(move |e: wgpu::Error| {
        let kind = match e {
            wgpu::Error::Validation { .. } => "validation",
            wgpu::Error::OutOfMemory { .. } => "out_of_memory",
            wgpu::Error::Internal { .. } => "internal",
        };
        let mut list = sink.lock().unwrap_or_else(|p| p.into_inner());
        list.push((kind.into(), e.to_string()));
        drop(list);
        if let (Some(w), Ok(event)) = (web_sys::window(), web_sys::Event::new(RAISED_EVENT)) {
            let _ = w.dispatch_event(&event);
        }
    }));
    raised
}

/// #1217: a read back of a frame's object-ID target under way.
#[cfg(feature = "full")]
pub struct IdsRead {
    staging: wgpu::Buffer,
    mapped: std::sync::mpsc::Receiver<bool>,
    row: usize,
    padded: usize,
}

#[cfg(feature = "full")]
impl IdsRead {
    /// The target's bytes, each pixel's pick as a u32 in little-endian, rows top-down, once the
    /// device has mapped them: `None` until then, empty when it couldn't.
    pub fn take(&self) -> Option<Vec<u8>> {
        let ok = self.mapped.try_recv().ok()?;
        let mut out = Vec::new();
        if let (true, Ok(view)) = (ok, self.staging.slice(..).get_mapped_range()) {
            for line in view.chunks_exact(self.padded) {
                out.extend_from_slice(&line[..self.row]);
            }
        }
        self.staging.unmap();
        Some(out)
    }
}

#[cfg(feature = "full")]
pub struct Disclosing {
    doc: Value,
    size: [u32; 2],
    picks: std::collections::BTreeMap<u32, String>,
    read: IdsRead,
}

#[cfg(feature = "full")]
impl Disclosing {
    pub fn line(&self) -> Option<Option<String>> {
        use deep_canvas_scene3d::disclosure::{cover, shown};
        let ids = self.read.take()?;
        Some(shown(&self.doc, &cover(self.size, &ids, &self.picks)).line)
    }
}

/// A WebGPU device for `canvas` asking exactly `needs` (the bundle's `gpu_needs`, as JSON).
#[wasm_bindgen]
pub async fn open_gpu(canvas: web_sys::HtmlCanvasElement, needs: String) -> Result<Gpu, JsValue> {
    let needs: Value = serde_json::from_str(&needs).map_err(fail)?;
    let size = [canvas.width().max(1), canvas.height().max(1)];
    let mut desc = wgpu::InstanceDescriptor::new_without_display_handle();
    desc.backends = wgpu::Backends::BROWSER_WEBGPU;
    let instance = wgpu::Instance::new(desc);
    let surface = instance
        .create_surface(wgpu::SurfaceTarget::Canvas(canvas))
        .map_err(fail)?;
    let adapter = instance
        .request_adapter(&wgpu::RequestAdapterOptions {
            compatible_surface: Some(&surface),
            ..Default::default()
        })
        .await
        .map_err(|e| fail(format!("no WebGPU adapter: {e}")))?;
    let (device, queue) = adapter
        .request_device(&wgpu::DeviceDescriptor {
            label: Some("deep-player"),
            required_features: features(&needs),
            required_limits: limits(&needs),
            ..Default::default()
        })
        .await
        .map_err(|e| fail(format!("the adapter refuses the bundle's gpu_needs: {e}")))?;
    #[cfg(feature = "full")]
    let device = deep_gpu::counted::Wgpu::new(device, Default::default());
    let caps = surface.get_capabilities(&adapter);
    let format = caps
        .formats
        .iter()
        .copied()
        .find(|f| {
            matches!(
                f,
                wgpu::TextureFormat::Bgra8Unorm | wgpu::TextureFormat::Rgba8Unorm
            )
        })
        .unwrap_or(wgpu::TextureFormat::Bgra8Unorm);
    surface.configure(
        &device,
        &wgpu::SurfaceConfiguration {
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            format,
            width: size[0],
            height: size[1],
            present_mode: wgpu::PresentMode::Fifo,
            alpha_mode: wgpu::CompositeAlphaMode::Opaque,
            view_formats: Vec::new(),
            desired_maximum_frame_latency: 2,
            color_space: wgpu::SurfaceColorSpace::Srgb,
        },
    );
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("blit"),
        source: wgpu::ShaderSource::Wgsl(BLIT.into()),
    });
    let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("blit"),
        entries: &[
            wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Texture {
                    sample_type: wgpu::TextureSampleType::Float { filterable: true },
                    view_dimension: wgpu::TextureViewDimension::D2,
                    multisampled: false,
                },
                count: None,
            },
            wgpu::BindGroupLayoutEntry {
                binding: 1,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                count: None,
            },
        ],
    });
    let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some("blit"),
        bind_group_layouts: &[Some(&layout)],
        immediate_size: 0,
    });
    let blit = |label: &'static str, blend: Option<wgpu::BlendState>| {
        device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some(label),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState {
                module: &module,
                entry_point: Some("vs"),
                compilation_options: Default::default(),
                buffers: &[],
            },
            fragment: Some(wgpu::FragmentState {
                module: &module,
                entry_point: Some("fs"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format,
                    blend,
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            primitive: Default::default(),
            depth_stencil: None,
            multisample: Default::default(),
            multiview_mask: None,
            cache: None,
        })
    };
    let over = blit("over", Some(wgpu::BlendState::ALPHA_BLENDING));
    let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some("blit"),
        layout: Some(&pipeline_layout),
        vertex: wgpu::VertexState {
            module: &module,
            entry_point: Some("vs"),
            compilation_options: Default::default(),
            buffers: &[],
        },
        fragment: Some(wgpu::FragmentState {
            module: &module,
            entry_point: Some("fs"),
            compilation_options: Default::default(),
            targets: &[Some(format.into())],
        }),
        primitive: Default::default(),
        depth_stencil: None,
        multisample: Default::default(),
        multiview_mask: None,
        cache: None,
    });
    let sampler = device.create_sampler(&wgpu::SamplerDescriptor {
        mag_filter: wgpu::FilterMode::Linear,
        min_filter: wgpu::FilterMode::Linear,
        ..Default::default()
    });
    let info = adapter.get_info();
    #[cfg(feature = "full")]
    let deep = deep_gpu::device::Device::from_parts(
        (*device).clone(),
        queue.clone(),
        features(&needs),
        info.clone(),
    );
    let raised = hear_errors(&device);
    let adapter_name = [
        info.name.clone(),
        info.driver.clone(),
        info.driver_info.clone(),
    ]
    .into_iter()
    .filter(|s| !s.is_empty())
    .collect::<Vec<_>>()
    .join(" ");
    Ok(Gpu {
        device,
        queue,
        surface,
        format,
        pipeline,
        over,
        #[cfg(feature = "full")]
        deep,
        #[cfg(feature = "full")]
        scene: None,
        #[cfg(feature = "full")]
        views: Default::default(),
        #[cfg(feature = "full")]
        overlay: None,
        #[cfg(feature = "full")]
        fx: None,
        layout,
        sampler,
        size,
        backend: format!("webgpu (wgpu {})", "30.0.1"),
        adapter: if adapter_name.is_empty() {
            "webgpu adapter".into()
        } else {
            adapter_name
        },
        features: features(&needs),
        raised,
    })
}

#[wasm_bindgen]
impl Gpu {
    /// The backend it draws on, naming WebGPU.
    #[wasm_bindgen(getter)]
    pub fn backend(&self) -> String {
        self.backend.clone()
    }

    /// The adapter it draws on, as the browser names it.
    #[wasm_bindgen(getter)]
    pub fn adapter(&self) -> String {
        self.adapter.clone()
    }
}

impl Gpu {
    pub fn take_raised(&self) -> Vec<(String, String)> {
        std::mem::take(&mut *self.raised.lock().unwrap_or_else(|p| p.into_inner()))
    }

    /// The canvas's size in pixels.
    pub fn size(&self) -> [u32; 2] {
        self.size
    }

    /// The block formats the device samples (Material: texture maps): BC where it has
    /// texture-compression-bc, else ASTC 4 × 4 where it has texture-compression-astc, else none.
    #[cfg(feature = "full")]
    pub fn blocks(&self) -> deep_codecs::maps::Blocks {
        use deep_codecs::maps::Blocks;
        if self
            .features
            .contains(wgpu::Features::TEXTURE_COMPRESSION_BC)
        {
            Blocks::Bc
        } else if self
            .features
            .contains(wgpu::Features::TEXTURE_COMPRESSION_ASTC)
        {
            Blocks::Astc
        } else {
            Blocks::None
        }
    }

    /// Draws `rgba` (sRGB-encoded, straight, rows top-down, `size` pixels) onto the canvas.
    pub fn show(&self, rgba: &[u8], size: [u32; 2]) -> bool {
        let Some(frame) = self.frame() else {
            return false;
        };
        let target = view(&frame.texture);
        let mut encoder = self.device.create_command_encoder(&Default::default());
        let group = self.upload(rgba, size);
        self.picture(&mut encoder, &target, &group, false);
        self.queue.submit([encoder.finish()]);
        self.queue.present(frame);
        true
    }

    /// Draws `scene` in `look` onto the canvas with scene3d's renderer, as the app's 3D frames are
    /// drawn, through the effects' post stage where `light` holds a shadow (#1042) or particles
    /// (#6229), and `over` (the 2D writer layers, straight RGBA with no ground) over it.
    #[cfg(feature = "full")]
    pub fn show3d(
        &mut self,
        scene: &Scene,
        look: &Look3,
        light: &crate::draw::Light,
        over: &Arc<Vec<u8>>,
        laid: &[crate::draw::Laid],
        size: [u32; 2],
    ) -> bool {
        let Some(frame) = self.frame() else {
            return false;
        };
        let target = frame.texture.counted_view(&Default::default());
        let deep = self.deep.clone();
        let renderer = self.scene.get_or_insert_with(|| {
            deep_scene3d_render::Renderer::new(&deep, deep_scene3d_render::Planted::default())
        });
        renderer.prepare(&deep, scene, look);
        let post = (light.shadow.is_some() || !light.sparks.is_empty()).then(|| {
            let fx = self.fx.get_or_insert_with(|| {
                deep_effects_render::frame::Effects::new(Default::default(), Default::default())
            });
            fx.settings = light.clone();
            fx as &mut dyn deep_scene3d_render::Post
        });
        let mut encoder = self.device.create_command_encoder(&Default::default());
        for (_, job) in renderer.jobs(&deep, &target, post, None) {
            job(&mut encoder);
        }
        if self
            .overlay
            .as_ref()
            .is_none_or(|(old, _)| !Arc::ptr_eq(old, over))
        {
            self.overlay = Some((over.clone(), self.upload(over, size)));
        }
        if let Some((_, group)) = &self.overlay {
            self.picture(&mut encoder, &target, group, true);
        }
        self.views
            .retain(|id, _| laid.iter().any(|view| view.at.id == *id));
        for view in laid {
            self.lay(&mut encoder, &target, view, size);
        }
        self.queue.submit([encoder.finish()]);
        self.queue.present(frame);
        true
    }

    #[cfg(feature = "full")]
    fn lay(
        &mut self,
        encoder: &mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
        laid: &crate::draw::Laid,
        size: [u32; 2],
    ) {
        let [x, y, w, h] = laid.at.rect;
        let held = self.views.get(&laid.at.id).map(|view| view.size);
        if held != Some([w, h]) {
            let made = self.view([w, h], laid.at.border);
            self.views.insert(laid.at.id.clone(), made);
        }
        let Some(view) = self.views.get_mut(&laid.at.id) else {
            return;
        };
        view.renderer.prepare(&self.deep, &laid.scene, &laid.look);
        view.fx.settings = laid.light.clone();
        let fx = &mut view.fx as &mut dyn deep_scene3d_render::Post;
        let post = laid.light.shadow.is_some().then_some(fx);
        for (_, job) in view.renderer.jobs(&self.deep, &view.target, post, None) {
            job(encoder);
        }
        let view = &self.views[&laid.at.id];
        let edge = [x.saturating_sub(1), y.saturating_sub(1)];
        let edge = [edge[0], edge[1], x + w + 1 - edge[0], y + h + 1 - edge[1]];
        self.patch(encoder, target, &view.border, edge, size);
        self.patch(encoder, target, &view.picture, laid.at.rect, size);
    }

    #[cfg(feature = "full")]
    fn view(&self, size: [u32; 2], [r, g, b]: [u8; 3]) -> View {
        let texture = self.device.create_texture(&wgpu::TextureDescriptor {
            label: Some("view"),
            size: wgpu::Extent3d {
                width: size[0],
                height: size[1],
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: self.format,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::RENDER_ATTACHMENT,
            view_formats: &[],
        });
        let planted = deep_scene3d_render::Planted::default();
        View {
            size,
            target: view(&texture),
            picture: self.bound(&view(&texture)),
            border: self.upload(&[r, g, b, 255], [1, 1]),
            renderer: deep_scene3d_render::Renderer::new(&self.deep, planted),
            fx: deep_effects_render::frame::Effects::new(Default::default(), Default::default()),
        }
    }

    #[cfg(feature = "full")]
    fn patch(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
        group: &wgpu::BindGroup,
        [x, y, w, h]: [u32; 4],
        size: [u32; 2],
    ) {
        let (w, h) = (
            w.min(size[0].saturating_sub(x)),
            h.min(size[1].saturating_sub(y)),
        );
        if w == 0 || h == 0 {
            return;
        }
        let mut pass = self.shown(encoder, target, wgpu::LoadOp::Load);
        pass.set_viewport(x as f32, y as f32, w as f32, h as f32, 0.0, 1.0);
        pass.set_scissor_rect(x, y, w, h);
        pass.set_pipeline(&self.pipeline);
        pass.set_bind_group(0, group, &[]);
        pass.draw(0..3, 0..1);
    }

    /// #1217: the last 3D frame's object-ID target, read back for a measure's click. The device
    /// maps it only once the page's thread yields, so the read is taken later ([`IdsRead::take`]).
    #[cfg(feature = "full")]
    pub fn read_ids(&self) -> Option<IdsRead> {
        let (_, ids, size) = self.scene.as_ref()?.light_source()?;
        let row = size[0] * 4;
        let align = wgpu::COPY_BYTES_PER_ROW_ALIGNMENT;
        let padded = row.div_ceil(align) * align;
        let staging = self.device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("measure ids"),
            size: u64::from(padded) * u64::from(size[1]),
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        let mut encoder = self.device.create_command_encoder(&Default::default());
        encoder.copy_texture_to_buffer(
            ids.texture().as_image_copy(),
            wgpu::TexelCopyBufferInfo {
                buffer: &staging,
                layout: wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(padded),
                    rows_per_image: Some(size[1]),
                },
            },
            wgpu::Extent3d {
                width: size[0],
                height: size[1],
                depth_or_array_layers: 1,
            },
        );
        self.queue.submit(
            [encoder.finish()]
                .into_iter()
                .chain(deep_gpu::readback::to_host(&self.device)),
        );
        let (tx, mapped) = std::sync::mpsc::channel();
        staging.slice(..).map_async(wgpu::MapMode::Read, move |r| {
            let _ = tx.send(r.is_ok());
        });
        Some(IdsRead {
            staging,
            mapped,
            row: row as usize,
            padded: padded as usize,
        })
    }

    #[cfg(feature = "full")]
    pub fn disclosing(&self, doc: &Value) -> Option<Disclosing> {
        if !deep_canvas::certainty::real(doc) {
            return None;
        }
        let (size, picks) = self.picks()?;
        let read = self.read_ids()?;
        Some(Disclosing {
            doc: doc.clone(),
            size,
            picks,
            read,
        })
    }

    /// #1217: that target's size, and the item each pick in it stands for.
    #[cfg(feature = "full")]
    pub fn picks(&self) -> Option<([u32; 2], std::collections::BTreeMap<u32, String>)> {
        let renderer = self.scene.as_ref()?;
        let (_, _, size) = renderer.light_source()?;
        let picks = renderer.picks().iter().map(|(id, p)| (*p, id.clone()));
        Some((size, picks.collect()))
    }

    fn frame(&self) -> Option<wgpu::SurfaceTexture> {
        match self.surface.get_current_texture() {
            wgpu::CurrentSurfaceTexture::Success(f)
            | wgpu::CurrentSurfaceTexture::Suboptimal(f) => Some(f),
            _ => None,
        }
    }

    fn upload(&self, rgba: &[u8], size: [u32; 2]) -> wgpu::BindGroup {
        let extent = wgpu::Extent3d {
            width: size[0],
            height: size[1],
            depth_or_array_layers: 1,
        };
        let texture = self.device.create_texture(&wgpu::TextureDescriptor {
            label: Some("frame"),
            size: extent,
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        self.queue.write_texture(
            texture.as_image_copy(),
            rgba,
            wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(4 * size[0]),
                rows_per_image: Some(size[1]),
            },
            extent,
        );
        self.bound(&view(&texture))
    }

    fn bound(&self, view: &wgpu::TextureView) -> wgpu::BindGroup {
        self.device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("frame"),
            layout: &self.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: wgpu::BindingResource::TextureView(view),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::Sampler(&self.sampler),
                },
            ],
        })
    }

    fn picture(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
        group: &wgpu::BindGroup,
        blend: bool,
    ) {
        let load = if blend {
            wgpu::LoadOp::Load
        } else {
            wgpu::LoadOp::Clear(wgpu::Color::BLACK)
        };
        let mut pass = self.shown(encoder, target, load);
        pass.set_pipeline(if blend { &self.over } else { &self.pipeline });
        pass.set_bind_group(0, group, &[]);
        pass.draw(0..3, 0..1);
        let _ = self.format;
    }

    fn shown<'e>(
        &self,
        encoder: &'e mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
        load: wgpu::LoadOp<wgpu::Color>,
    ) -> wgpu::RenderPass<'e> {
        encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("show"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: target,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations {
                    load,
                    store: wgpu::StoreOp::Store,
                },
            })],
            depth_stencil_attachment: None,
            timestamp_writes: None,
            occlusion_query_set: None,
            multiview_mask: None,
        })
    }
}
