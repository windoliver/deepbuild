use deep_canvas::ops;
use h3o::{CellIndex, LatLng, Resolution};

use crate::line::unit_vector;
use crate::projection::RADIUS_KM;

pub const FINEST: u8 = 10;

pub fn resolution(n: u64) -> Option<Resolution> {
    let n = u8::try_from(n).ok().filter(|n| *n <= FINEST)?;
    Resolution::try_from(n).ok()
}

pub fn cell_at([lon, lat]: [f64; 2], resolution: Resolution) -> Option<u64> {
    let at = LatLng::new(lat, lon).ok()?;
    Some(at.to_cell(resolution).into())
}

pub fn written(cell: u64) -> String {
    format!("{cell:x}")
}

pub fn named(text: &str) -> Option<u64> {
    let cell = CellIndex::try_from(u64::from_str_radix(text, 16).ok()?).ok()?;
    Some(cell.into())
}

pub fn read(text: &str, resolution: Resolution) -> Option<u64> {
    let cell = CellIndex::try_from(named(text)?).ok()?;
    cell.parent(resolution).map(u64::from)
}

fn degrees(at: LatLng) -> [f64; 2] {
    [at.lng(), at.lat()]
}

pub fn center(cell: u64) -> Option<[f64; 2]> {
    CellIndex::try_from(cell)
        .ok()
        .map(|c| degrees(LatLng::from(c)))
}

pub fn ring(cell: u64) -> Option<Vec<[f64; 2]>> {
    let cell = CellIndex::try_from(cell).ok()?;
    Some(cell.boundary().iter().rev().copied().map(degrees).collect())
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn less(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

pub fn area_km2(ring: &[[f64; 2]]) -> f64 {
    let at: Vec<[f64; 3]> = ring.iter().map(|p| unit_vector(*p)).collect();
    let Some((first, rest)) = at.split_first() else {
        return 0.0;
    };
    let excess: f64 = rest
        .windows(2)
        .map(|w| {
            let (b, c) = (w[0], w[1]);
            let volume = dot(*first, cross(less(b, *first), less(c, *first)));
            let around = 1.0 + dot(*first, b) + dot(b, c) + dot(c, *first);
            2.0 * ops::atan2(volume, around)
        })
        .sum();
    excess.abs() * RADIUS_KM * RADIUS_KM
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_published_place_falls_in_its_published_cell_and_its_parents() {
        let at = [-122.055_323_8, 37.361_559_3];
        let five = resolution(5).unwrap();
        assert_eq!(written(cell_at(at, five).unwrap()), "85283473fffffff");
        let four = resolution(4).unwrap();
        assert_eq!(read("85283473fffffff", four), cell_at(at, four));
        assert_eq!(read("85283473fffffff", resolution(6).unwrap()), None);
        assert!(resolution(11).is_none());
    }

    #[test]
    fn an_octant_is_an_eighth_of_the_sphere() {
        let eighth = 4.0 * ops::PI * RADIUS_KM * RADIUS_KM / 8.0;
        let area = area_km2(&[[0.0, 0.0], [90.0, 0.0], [0.0, 90.0]]);
        assert!((area / eighth - 1.0).abs() < 1e-12, "{area}");
    }

    #[test]
    fn the_coarsest_cells_cover_the_sphere_once() {
        let whole = 4.0 * ops::PI * RADIUS_KM * RADIUS_KM;
        let sum: f64 = CellIndex::base_cells()
            .map(|c| area_km2(&ring(c.into()).unwrap()))
            .sum();
        assert!((sum / whole - 1.0).abs() < 1e-9, "{sum}");
    }
}
