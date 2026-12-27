//! A frame's passes (moved from lib.rs, #2360): geometry with its ID resolve, per-pixel and glass.

use super::*;

const HALF_AWAY: &str =
    "return vec4<f32>(half_away(mean.r), half_away(mean.g), half_away(mean.b), half_away(mean.a));";

pub(super) fn resolve_pipelines(
    d: &deep_gpu::counted::Wgpu,
    samples: u32,
    linear: wgpu::TextureFormat,
    first_sample: bool,
    accumulates: bool,
) -> (
    wgpu::RenderPipeline,
    Option<wgpu::RenderPipeline>,
    Option<wgpu::RenderPipeline>,
) {
    let one_sample = RESOLVE.replace("SAMPLES: i32 = 4", "SAMPLES: i32 = 1");
    let source = match (samples, first_sample) {
        (1, _) => one_sample.replace("multisampled_2d", "2d"),
        (_, true) => one_sample,
        _ if linear != LINEAR => RESOLVE.replace(HALF_AWAY, "return mean;"),
        _ => RESOLVE.to_string(),
    };
    let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some(RESOLVE_PASS),
        source: wgpu::ShaderSource::Wgsl(source.into()),
    });
    let full_screen = |entry: &str,
                       color: Option<wgpu::ColorTargetState>,
                       depth: Option<wgpu::DepthStencilState>| {
        pipeline(
            d,
            RESOLVE_PASS,
            None,
            &module,
            ("resolve_vs", &[]),
            Some((entry, &[color])),
            depth,
        )
    };
    let half = wgpu::BlendComponent {
        src_factor: wgpu::BlendFactor::Constant,
        dst_factor: wgpu::BlendFactor::OneMinusConstant,
        operation: wgpu::BlendOperation::Add,
    };
    let blend = wgpu::BlendState {
        color: half,
        alpha: half,
    };
    let accumulate =
        accumulates.then(|| full_screen("previous_fs", target(linear, Some(blend)), None));
    let color_entry = if first_sample {
        "first_sample_fs"
    } else {
        "color_fs"
    };
    let color = (samples > 1).then(|| full_screen(color_entry, target(linear, None), None));
    let resolve = full_screen(
        "resolve_fs",
        target(IDS, None),
        Some(wgpu::DepthStencilState {
            format: DEPTH,
            depth_write_enabled: Some(true),
            depth_compare: Some(wgpu::CompareFunction::Always),
            stencil: Default::default(),
            bias: Default::default(),
        }),
    );
    (resolve, accumulate, color)
}

/// The geometry pass's object IDs and depth resolved into the targets everything after it reads
/// (#1173); #166's water runs it again once its parts are in.
pub(super) fn resolve_ids(
    encoder: &mut wgpu::CommandEncoder,
    drawn: &Drawn,
    clear_depth: f64,
    rect: Option<[u32; 4]>,
    timestamps: Option<wgpu::RenderPassTimestampWrites<'_>>,
) {
    let clear = rect.or(drawn.at).is_none().then_some(clear_depth);
    let mut pass = resolve_pass(encoder, [&drawn.ids, &drawn.depth], clear, timestamps);
    crate::rect::place(&mut pass, drawn.at);
    // Again inside a rectangle (#166's water): what lies outside it is as the first resolve left
    // it.
    if let Some([x, y, w, h]) = rect {
        pass.set_scissor_rect(x, y, w, h);
    }
    pass.uses(&drawn.resolve.0);
    pass.set_bind_group(0, &drawn.resolve.1, &[]);
    let centred = u32::from(drawn.resolve.2);
    pass.draw(0..3, centred..centred + 1);
    drop(pass);
    if let Some(alone) = &drawn.alone {
        let mut pass = resolve_pass(encoder, [&alone.ids, &alone.depth], Some(clear_depth), None);
        pass.uses(&drawn.resolve.0);
        pass.set_bind_group(0, &alone.resolve, &[]);
        pass.draw(0..3, centred..centred + 1);
    }
}

fn resolve_pass<'e>(
    encoder: &'e mut wgpu::CommandEncoder,
    [ids, depth]: [&wgpu::TextureView; 2],
    clear: Option<f64>,
    timestamps: Option<wgpu::RenderPassTimestampWrites<'_>>,
) -> wgpu::RenderPass<'e> {
    encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
        label: Some(RESOLVE_PASS),
        color_attachments: &[Some(wgpu::RenderPassColorAttachment {
            view: ids,
            resolve_target: None,
            depth_slice: None,
            ops: wgpu::Operations {
                load: clear.map_or(wgpu::LoadOp::Load, |_| {
                    wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT)
                }),
                store: wgpu::StoreOp::Store,
            },
        })],
        depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
            view: depth,
            depth_ops: Some(wgpu::Operations {
                load: clear.map_or(wgpu::LoadOp::Load, |d| wgpu::LoadOp::Clear(d as f32)),
                store: wgpu::StoreOp::Store,
            }),
            stencil_ops: None,
        }),
        timestamp_writes: timestamps,
        ..Default::default()
    })
}

#[allow(clippy::too_many_arguments)]
pub(super) fn geometry_pass<'a>(
    encoder: &mut wgpu::CommandEncoder,
    drawn: &Drawn,
    [r, g, b, a]: [f64; 4],
    clear_depth: f64,
    behind: [Option<SkyDraw>; 2],
    bundles: impl Iterator<Item = &'a deep_gpu::degradations::Bundle>,
    puffs: Option<&PuffDraw>,
    timestamps: Option<wgpu::RenderPassTimestampWrites<'_>>,
    crop: Option<[u32; 4]>,
) {
    let color = &drawn.color.0;
    deep_gpu::alloc::outside(|| {
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some(GEOMETRY_PASS),
            color_attachments: &[
                Some(wgpu::RenderPassColorAttachment {
                    view: color,
                    resolve_target: drawn.color.1.as_ref().filter(|_| drawn.in_tile),
                    depth_slice: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color { r, g, b, a }),
                        store: match drawn.in_tile {
                            true => wgpu::StoreOp::Discard,
                            false => wgpu::StoreOp::Store,
                        },
                    },
                }),
                Some(wgpu::RenderPassColorAttachment {
                    view: &drawn.ids_ms,
                    resolve_target: None,
                    depth_slice: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                        store: wgpu::StoreOp::Store,
                    },
                }),
            ],
            depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                view: &drawn.depth_ms,
                depth_ops: Some(wgpu::Operations {
                    load: wgpu::LoadOp::Clear(clear_depth as f32),
                    store: wgpu::StoreOp::Store,
                }),
                stencil_ops: None,
            }),
            timestamp_writes: timestamps,
            ..Default::default()
        });
        if let Some([x, y, w, h]) = crop {
            pass.set_scissor_rect(x, y, w, h);
        }
        // The sky first, behind everything (#422).
        for (pipeline, binds) in behind.iter().flatten() {
            pass.uses(pipeline);
            for (i, b) in binds.iter().enumerate() {
                pass.set_bind_group(i as u32, b, &[]);
            }
            pass.draw(0..3, 0..1);
        }
        deep_gpu::degradations::Replays::replays(&mut pass, bundles);
        // The puffs last, back to front over everything they're in front of (#422).
        if let Some((pipeline, binds, buffer, count)) = puffs {
            pass.uses(pipeline);
            for (i, b) in binds.iter().enumerate() {
                pass.set_bind_group(i as u32, b, &[]);
            }
            pass.set_vertex_buffer(0, buffer.slice(..));
            pass.draw(0..6, 0..*count);
        }
    });
}

pub(super) fn resolve_samples(
    encoder: &mut wgpu::CommandEncoder,
    drawn: &Drawn,
    clear_depth: f64,
    profiler: &Option<Profiler>,
) {
    deep_gpu::alloc::outside(|| {
        if let (Some((pipeline, bind)), Some(linear)) = (&drawn.color_resolve, &drawn.color.1) {
            timed(profiler, GEOMETRY_PASS, encoder, |encoder, timestamps| {
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some(RESOLVE_PASS),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: linear,
                        resolve_target: None,
                        depth_slice: None,
                        ops: wgpu::Operations {
                            load: crate::rect::cleared(drawn.at),
                            store: wgpu::StoreOp::Store,
                        },
                    })],
                    timestamp_writes: timestamps,
                    ..Default::default()
                });
                crate::rect::place(&mut pass, drawn.at);
                pass.uses(pipeline);
                pass.set_bind_group(0, bind, &[]);
                pass.draw(0..3, 0..1);
            });
        }
        timed(profiler, GEOMETRY_PASS, encoder, |encoder, timestamps| {
            resolve_ids(encoder, drawn, clear_depth, None, timestamps)
        });
        if let Some((pipeline, bind, previous, drew)) = &drawn.accumulates {
            let linear = drawn.color.1.as_ref().unwrap_or(&drawn.color.0);
            if drew.swap(true, Ordering::SeqCst) {
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some(RESOLVE_PASS),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: linear,
                        resolve_target: None,
                        depth_slice: None,
                        ops: wgpu::Operations {
                            load: wgpu::LoadOp::Load,
                            store: wgpu::StoreOp::Store,
                        },
                    })],
                    ..Default::default()
                });
                pass.uses(pipeline);
                pass.set_bind_group(0, bind, &[]);
                pass.set_blend_constant(wgpu::Color {
                    r: 0.5,
                    g: 0.5,
                    b: 0.5,
                    a: 0.5,
                });
                pass.draw(0..3, 0..1);
            }
            encoder.copy_texture_to_texture(
                linear.texture().as_image_copy(),
                previous.as_image_copy(),
                previous.size(),
            );
        }
    });
}

/// The per-pixel items' fragments into their lists (#424), after the resolve (#1173).
#[allow(clippy::type_complexity)]
pub(super) fn per_pixel_pass(
    encoder: &mut wgpu::CommandEncoder,
    [linear, ids, depth]: [&wgpu::TextureView; 3],
    pipeline: &wgpu::RenderPipeline,
    binds: &[wgpu::BindGroup; 4],
    draws: &[ClearDraw],
) {
    let load = wgpu::Operations {
        load: wgpu::LoadOp::Load,
        store: wgpu::StoreOp::Store,
    };
    let attach = |view| {
        Some(wgpu::RenderPassColorAttachment {
            view,
            resolve_target: None,
            depth_slice: None,
            ops: load,
        })
    };
    let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
        label: Some("scene3d.per_pixel"),
        color_attachments: &[attach(linear), attach(ids)],
        depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
            view: depth,
            depth_ops: Some(wgpu::Operations {
                load: wgpu::LoadOp::Load,
                store: wgpu::StoreOp::Store,
            }),
            stencil_ops: None,
        }),
        ..Default::default()
    });
    for (i, b) in binds.iter().take(3).enumerate() {
        pass.set_bind_group(i as u32, b, &[]);
    }
    pass.uses(pipeline);
    for (vertices, indices, count, instances, k, maps, _) in draws {
        pass.set_bind_group(3, maps, &[]);
        pass.set_vertex_buffer(0, vertices.slice(..));
        pass.set_vertex_buffer(1, instances.slice(..));
        pass.set_index_buffer(indices.slice(..), wgpu::IndexFormat::Uint32);
        pass.draw_indexed(0..*count, 0, *k..*k + 1);
    }
}

pub(super) fn glass_pass(
    encoder: &mut wgpu::CommandEncoder,
    [linear, ids, depth]: [&wgpu::TextureView; 3],
    pipeline: Option<&wgpu::RenderPipeline>,
    binds: &[wgpu::BindGroup; 3],
    draws: &[ClearDraw],
    late: &[LateDraw],
    timestamps: Option<wgpu::RenderPassTimestampWrites<'_>>,
) {
    let load = wgpu::Operations {
        load: wgpu::LoadOp::Load,
        store: wgpu::StoreOp::Store,
    };
    let color = |view| {
        Some(wgpu::RenderPassColorAttachment {
            view,
            resolve_target: None,
            depth_slice: None,
            ops: load,
        })
    };
    let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
        label: Some(glass::PASS),
        color_attachments: &[color(linear), color(ids)],
        depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
            view: depth,
            depth_ops: Some(wgpu::Operations {
                load: wgpu::LoadOp::Load,
                store: wgpu::StoreOp::Store,
            }),
            stencil_ops: None,
        }),
        timestamp_writes: timestamps,
        ..Default::default()
    });
    for (i, b) in binds.iter().enumerate() {
        pass.set_bind_group(i as u32, b, &[]);
    }
    for (vertices, indices, count, instances, k, maps, own) in draws {
        // A part with a material operator draws through its own glass pipeline (#486).
        let Some(p) = own.as_ref().or(pipeline) else {
            continue;
        };
        pass.uses(p);
        pass.set_bind_group(3, maps, &[]);
        pass.set_vertex_buffer(0, vertices.slice(..));
        pass.set_vertex_buffer(1, instances.slice(..));
        pass.set_index_buffer(indices.slice(..), wgpu::IndexFormat::Uint32);
        pass.draw_indexed(0..*count, 0, *k..*k + 1);
    }
    // Blend and add parts, back to front, over the glass (#428).
    for (pipeline, (vertices, indices, count, instances, k, maps)) in late {
        pass.uses(pipeline);
        pass.set_bind_group(3, maps, &[]);
        pass.set_vertex_buffer(0, vertices.slice(..));
        pass.set_vertex_buffer(1, instances.slice(..));
        pass.set_index_buffer(indices.slice(..), wgpu::IndexFormat::Uint32);
        pass.draw_indexed(0..*count, 0, *k..*k + 1);
    }
}
