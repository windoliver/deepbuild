use std::thread;

use deep_scene3d_render::path::manifold::{
    path_hash, Body, Caustics, Event, Light, Walk, LONGEST_CHAIN, MOST_ITERATIONS,
};
use serde_json::{json, Value};

use super::{bad, planted, IGNORES_IOR_RATIO};
use crate::refusal::Refusal;
use crate::view3d_reply::write_named;
use crate::App;

const PIXELS_A_ROW: u32 = 256;
const MOST_THREADS: u64 = 64;

pub(super) fn caustics(path: &Value) -> Result<Option<Caustics>, Refusal> {
    let asked = &path["caustics"];
    if asked.is_null() {
        return Ok(None);
    }
    if !asked.is_object() {
        return Err(bad(
            "export.path.caustics is {enabled, max_iterations, max_chain}",
        ));
    }
    let most = |field: &str, default: u8, most: u8| match &asked[field] {
        Value::Null => Ok(default),
        v => (v.as_u64())
            .filter(|n| (1..=u64::from(most)).contains(n))
            .map(|n| n as u8)
            .ok_or_else(|| {
                bad(&format!(
                    "export.path.caustics.{field} is a whole number from 1 to {most}"
                ))
            }),
    };
    let caustics = Caustics {
        max_iterations: most("max_iterations", MOST_ITERATIONS, MOST_ITERATIONS)?,
        max_chain: most("max_chain", 2, LONGEST_CHAIN as u8)?,
    };
    match &asked["enabled"] {
        Value::Null | Value::Bool(false) => Ok(None),
        Value::Bool(true) => Ok(Some(caustics)),
        _ => Err(bad("export.path.caustics.enabled is true or false")),
    }
}

fn numbers<const N: usize>(from: &Value) -> Option<Vec<[f32; N]>> {
    let bytes = std::fs::read(from.as_str()?).ok()?;
    let (rows, rest) = bytes.as_chunks::<4>();
    let all: Vec<f32> = rows.iter().map(|b| f32::from_le_bytes(*b)).collect();
    let (rows, over) = all.as_chunks::<N>();
    (rest.is_empty() && over.is_empty() && all.iter().all(|x| x.is_finite())).then(|| rows.to_vec())
}

fn corners(of: &[[f32; 3]], indices: &[[u32; 3]]) -> Option<Vec<[[f64; 3]; 3]>> {
    let corner = |i: u32| Some(of.get(i as usize)?.map(f64::from));
    (indices.iter())
        .map(|t| Some([corner(t[0])?, corner(t[1])?, corner(t[2])?]))
        .collect()
}

fn body(call: &Value, ior: f64) -> Option<Body> {
    let mesh = &call["mesh"];
    let bytes = std::fs::read(mesh["indices"].as_str()?).ok()?;
    let (triangles, rest) = bytes.as_chunks::<12>();
    let indices: Vec<[u32; 3]> = (triangles.iter())
        .map(|t| std::array::from_fn(|k| u32::from_le_bytes(std::array::from_fn(|b| t[k * 4 + b]))))
        .collect();
    if !rest.is_empty() || indices.is_empty() {
        return None;
    }
    let positions = corners(&numbers::<3>(&mesh["positions"])?, &indices)?;
    let normals = corners(&numbers::<3>(&mesh["normals"])?, &indices)?;
    Some(Body::new(positions, normals, ior))
}

fn chain(call: &Value) -> Option<Vec<Event>> {
    (call["chain"].as_array()?.iter())
        .map(|e| match e.as_str()? {
            "refract" => Some(Event::Refract),
            "reflect" => Some(Event::Reflect),
            _ => None,
        })
        .collect()
}

pub(crate) fn call(app: &mut App, out: &str, call: &Value) -> Value {
    let caustics = match caustics(call) {
        Ok(Some(caustics)) => caustics,
        Ok(None) => return bad("final_manifold takes caustics with enabled true").0,
        Err(refusal) => return refusal.0,
    };
    let ior = (call["ior"].as_f64()).filter(|n| *n > 0.0 && n.is_finite());
    let ior = match planted(app.planted, IGNORES_IOR_RATIO) {
        true => ior.map(|_| 1.0),
        false => ior,
    };
    let (Some(body), Some(chain), Some(jobs), Some(seed), Some(frame), Some(threads)) = (
        ior.and_then(|ior| body(call, ior)),
        chain(call).filter(|c| (1..=usize::from(caustics.max_chain)).contains(&c.len())),
        numbers::<9>(&call["jobs"]),
        call["seed"].as_u64(),
        call["frame"].as_u64().and_then(|f| u32::try_from(f).ok()),
        (call["threads"].as_u64()).filter(|n| (1..=MOST_THREADS).contains(n)),
    ) else {
        return bad("final_manifold takes {mesh: {positions, normals, indices}, ior, chain: at most max_chain of refract and reflect, caustics, jobs, seed, frame, threads: 1 to 64}").0;
    };
    let walked = |i: usize, job: &[f32; 9]| {
        let at = |k: usize| std::array::from_fn(|c| f64::from(job[k + c]));
        let light = Light {
            at: at(3),
            normal: at(6),
        };
        let pixel = [i as u32 % PIXELS_A_ROW, i as u32 / PIXELS_A_ROW];
        body.walk(
            at(0),
            light,
            &chain,
            caustics,
            path_hash(seed, frame, pixel, 0),
        )
    };
    let mut walks = vec![Walk::default(); jobs.len()];
    let share = jobs.len().div_ceil(threads as usize).max(1);
    let walked = &walked;
    thread::scope(|s| {
        for (k, (jobs, walks)) in jobs.chunks(share).zip(walks.chunks_mut(share)).enumerate() {
            s.spawn(move || {
                for (i, (job, walk)) in jobs.iter().zip(walks).enumerate() {
                    *walk = walked(k * share + i, job);
                }
            });
        }
    });
    let solved: Vec<f32> = (walks.iter())
        .flat_map(|w| {
            let head = [
                f64::from(u8::from(w.converged)),
                f64::from(w.iterations),
                w.weight,
            ];
            let vertices = w.vertices[..chain.len()].iter().flatten().copied();
            head.into_iter().chain(vertices).map(|x| x as f32)
        })
        .collect();
    match write_named(out, bytemuck::cast_slice(&solved), "f32") {
        Ok(sha) => json!({"solved": sha, "threads": jobs.len().div_ceil(share)}),
        Err(e) => e,
    }
}
