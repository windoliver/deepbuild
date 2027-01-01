use deep_scene3d_render::path::Reading;
use serde_json::{json, Value};

use super::bad;
use crate::refusal::Refusal;
use crate::view3d_reply::write_named;

const LARGEST_GRID: u64 = 4096;

fn reading(r: &Value) -> Option<Reading> {
    let (axis, outward) = match r["face"].as_str()? {
        "+x" => (0, true),
        "-x" => (0, false),
        "+y" => (1, true),
        "-y" => (1, false),
        "+z" => (2, true),
        "-z" => (2, false),
        _ => return None,
    };
    let grid = r["grid"].as_array().filter(|g| g.len() == 2)?;
    let side = |v: &Value| v.as_u64().filter(|n| (1..=LARGEST_GRID).contains(n));
    Some(Reading {
        item: r["item"].as_str()?.to_string(),
        axis,
        outward,
        grid: [side(&grid[0])? as u32, side(&grid[1])? as u32],
    })
}

pub(super) fn readings(path: &Value) -> Result<Vec<Reading>, Refusal> {
    let wrong = || {
        bad("export.path.irradiance is a list of {item, face: +x | -x | +y | -y | +z | -z, grid: [1 to 4096, 1 to 4096]}")
    };
    match &path["irradiance"] {
        Value::Null => Ok(Vec::new()),
        Value::Array(list) => list
            .iter()
            .map(reading)
            .collect::<Option<_>>()
            .ok_or_else(wrong),
        _ => Err(wrong()),
    }
}

pub(super) fn face(r: &Reading) -> String {
    format!(
        "{}{}",
        if r.outward { "+" } else { "-" },
        ["x", "y", "z"][r.axis]
    )
}

pub(super) fn key(readings: &[Reading]) -> Value {
    json!(readings
        .iter()
        .map(|r| json!({"item": r.item, "face": face(r), "grid": r.grid}))
        .collect::<Vec<_>>())
}

pub(super) fn written(
    out: &str,
    readings: &[Reading],
    cells: &[Vec<[f32; 3]>],
) -> Result<Vec<Value>, Refusal> {
    readings
        .iter()
        .zip(cells)
        .map(|(r, cells)| {
            let sha = write_named(out, bytemuck::cast_slice(cells), "f32").map_err(Refusal)?;
            Ok(json!({"item": r.item, "face": face(r), "grid": r.grid, "cells": sha}))
        })
        .collect()
}
