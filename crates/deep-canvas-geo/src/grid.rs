use std::sync::{Arc, Mutex};

use crate::map::Atlas;
use crate::projection::RADIUS_KM;

pub const ASSET: &str = "geo.grid@1";
pub const MARK: &str = "grid";
pub const LON_LAT: &str = "EPSG:4326";
const PLANE: &str = "geo.projection@1:";
const MAGIC: &[u8; 8] = b"GEOGRID1";
const WIDTHS: [usize; 7] = [1, 2, 2, 4, 4, 4, 8];
const KEPT: usize = 16;
const KEPT_BYTES: usize = 512 << 20;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Cell {
    Value(f64),
    Missing,
    Outside,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Crs {
    LonLat,
    Plane {
        name: String,
        center: [f64; 2],
        parallels: [f64; 2],
    },
    Other(String),
}

#[derive(Debug)]
pub struct Grid {
    pub width: usize,
    pub height: usize,
    pub origin: [f64; 2],
    pub cell: [f64; 2],
    pub crs: Crs,
    pub unit: String,
    dtype: usize,
    bytes: Vec<u8>,
    values_at: usize,
    mask_at: usize,
    outside_at: Option<usize>,
}

fn aligned(at: usize) -> usize {
    at.div_ceil(8) * 8
}

fn pair(text: &str) -> Option<[f64; 2]> {
    let (a, b) = text.split_once(',')?;
    Some([a.trim().parse().ok()?, b.trim().parse().ok()?])
}

fn crs_of(text: &str) -> Crs {
    if text == LON_LAT {
        return Crs::LonLat;
    }
    let plane = text.strip_prefix(PLANE).and_then(|rest| {
        let mut parts = rest.split(':');
        let name = parts.next()?.to_string();
        let center = pair(parts.next()?)?;
        let parallels = pair(parts.next()?)?;
        parts.next().is_none().then_some(Crs::Plane {
            name,
            center,
            parallels,
        })
    });
    plane.unwrap_or_else(|| Crs::Other(text.to_string()))
}

impl Grid {
    pub fn decode(bytes: &[u8]) -> Result<Grid, String> {
        let u32_at = |at: usize| -> Result<usize, String> {
            let b = bytes.get(at..at + 4).ok_or("its header is cut short")?;
            Ok(u32::from_le_bytes([b[0], b[1], b[2], b[3]]) as usize)
        };
        let f64_at = |at: usize| -> Result<f64, String> {
            let b = bytes.get(at..at + 8).ok_or("its header is cut short")?;
            Ok(f64::from_le_bytes(
                b.try_into().map_err(|_| "its header is cut short")?,
            ))
        };
        if bytes.get(..8) != Some(MAGIC.as_slice()) {
            return Err("it doesn't start GEOGRID1".into());
        }
        let version = u32_at(8)?;
        if !(1..=2).contains(&version) {
            return Err(format!("its version {version} is neither 1 nor 2"));
        }
        let (width, height, dtype) = (u32_at(12)?, u32_at(16)?, u32_at(20)?);
        let size = *WIDTHS
            .get(dtype)
            .ok_or_else(|| format!("its dtype {dtype} names no dtype"))?;
        let origin = [f64_at(24)?, f64_at(32)?];
        let cell = [f64_at(40)?, f64_at(48)?];
        if width == 0 || height == 0 || !origin.iter().all(|v| v.is_finite()) {
            return Err("it holds no cells, or its origin isn't finite".into());
        }
        if !cell.iter().all(|c| c.is_finite() && *c > 0.0) {
            return Err("its cells aren't above 0 wide and high".into());
        }
        let (crs_len, unit_len) = (u32_at(56)?, u32_at(60)?);
        let text = |from: usize, len: usize| {
            let b = bytes
                .get(from..from + len)
                .ok_or("its texts are cut short")?;
            std::str::from_utf8(b).map_err(|_| "its texts aren't UTF-8".to_string())
        };
        let crs = crs_of(text(64, crs_len)?);
        let unit = text(64 + crs_len, unit_len)?.to_string();
        let cells = width.checked_mul(height).ok_or("its cells overflow")?;
        let values_at = aligned(64 + crs_len + unit_len);
        let mask_at = aligned(values_at + cells * size);
        let plane = cells.div_ceil(8);
        let outside_at = (version == 2).then(|| aligned(mask_at + plane));
        let end = outside_at.unwrap_or(mask_at) + plane;
        if bytes.len() < end {
            return Err(format!(
                "it is {} bytes, short of the {end} its {width} × {height} cells take",
                bytes.len()
            ));
        }
        Ok(Grid {
            width,
            height,
            origin,
            cell,
            crs,
            unit,
            dtype,
            bytes: bytes.to_vec(),
            values_at,
            mask_at,
            outside_at,
        })
    }

    fn bit(&self, plane: usize, k: usize) -> bool {
        (self.bytes[plane + k / 8] >> (k % 8)) & 1 == 1
    }

    fn value(&self, k: usize) -> f64 {
        let at = self.values_at + k * WIDTHS[self.dtype];
        let b = |n: usize| &self.bytes[at..at + n];
        match self.dtype {
            0 => f64::from(self.bytes[at]),
            1 => f64::from(u16::from_le_bytes([b(2)[0], b(2)[1]])),
            2 => f64::from(i16::from_le_bytes([b(2)[0], b(2)[1]])),
            3 => f64::from(u32::from_le_bytes([b(4)[0], b(4)[1], b(4)[2], b(4)[3]])),
            4 => f64::from(i32::from_le_bytes([b(4)[0], b(4)[1], b(4)[2], b(4)[3]])),
            5 => f64::from(f32::from_le_bytes([b(4)[0], b(4)[1], b(4)[2], b(4)[3]])),
            _ => f64::from_le_bytes(b(8).try_into().unwrap_or([0; 8])),
        }
    }

    pub fn at(&self, col: usize, row: usize) -> Cell {
        if col >= self.width || row >= self.height {
            return Cell::Outside;
        }
        let k = row * self.width + col;
        if self.outside_at.is_some_and(|plane| self.bit(plane, k)) {
            Cell::Outside
        } else if self.bit(self.mask_at, k) {
            Cell::Missing
        } else {
            Cell::Value(self.value(k))
        }
    }

    pub fn center(&self, col: usize, row: usize) -> [f64; 2] {
        [
            self.origin[0] + (col as f64 + 0.5) * self.cell[0],
            self.origin[1] - (row as f64 + 0.5) * self.cell[1],
        ]
    }

    pub fn bounds_on(&self, map: &Atlas) -> Result<[f64; 4], String> {
        let p = &map.projection;
        let ends = [
            self.origin,
            [
                self.origin[0] + self.width as f64 * self.cell[0],
                self.origin[1] - self.height as f64 * self.cell[1],
            ],
        ];
        let placed = match &self.crs {
            Crs::LonLat if p.name == "equirectangular" => {
                let [a, b] = ends.map(|[lon, lat]| map.place(lon, lat));
                [a.ok_or("its corner is off the map")?, b.ok_or("its corner is off the map")?]
            }
            Crs::Plane {
                name,
                center,
                parallels,
            } if *name == p.name && *center == p.center && *parallels == p.parallels => {
                let k = p.unit / RADIUS_KM;
                ends.map(|[x, y]| [map.at[0] + x * k, map.at[1] - y * k])
            }
            crs => {
                return Err(format!(
                    "its cells, in {crs:?}, draw straight on no {} map: reproject it onto this map with the import's grid",
                    p.name
                ))
            }
        };
        let [a, b] = placed;
        if !(b[0] > a[0] && b[1] > a[1]) {
            return Err("its cells cross the map's edge".into());
        }
        Ok([a[0], a[1], b[0] - a[0], b[1] - a[1]])
    }

    pub fn lon_lat(&self, map: &Atlas, col: usize, row: usize) -> Option<[f64; 2]> {
        let c = self.center(col, row);
        match &self.crs {
            Crs::LonLat => Some(c),
            Crs::Plane { .. } => {
                let k = map.projection.unit / RADIUS_KM;
                map.back([map.at[0] + c[0] * k, map.at[1] - c[1] * k])
            }
            Crs::Other(_) => None,
        }
    }
}

// cache: entries 16 grid assets, bytes 512 MiB of their files
static DECODED: Mutex<Vec<(String, Arc<Grid>)>> = Mutex::new(Vec::new());

pub fn keep(sha: &str, bytes: &[u8]) -> Result<Arc<Grid>, String> {
    if let Ok(found) = read(sha) {
        return Ok(found);
    }
    if bytes.len() > KEPT_BYTES {
        return Err(format!("it is {} bytes, past {KEPT_BYTES}", bytes.len()));
    }
    let grid = Arc::new(Grid::decode(bytes)?);
    let mut decoded = DECODED.lock().unwrap_or_else(|e| e.into_inner());
    decoded.insert(0, (sha.to_string(), grid.clone()));
    let mut held = 0;
    decoded.retain(|(_, g)| {
        held += g.bytes.len();
        held <= KEPT_BYTES
    });
    decoded.truncate(KEPT);
    Ok(grid)
}

pub fn read(sha: &str) -> Result<Arc<Grid>, String> {
    let mut decoded = DECODED.lock().unwrap_or_else(|e| e.into_inner());
    let i = (decoded.iter().position(|(s, _)| s == sha))
        .ok_or_else(|| "its host hasn't loaded it".to_string())?;
    decoded[..=i].rotate_right(1);
    Ok(decoded[0].1.clone())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bytes(version: u32, crs: &str, masked: &[usize], outside: &[usize]) -> Vec<u8> {
        let (w, h) = (3usize, 2usize);
        let mut out = b"GEOGRID1".to_vec();
        for v in [version, w as u32, h as u32, 0] {
            out.extend(v.to_le_bytes());
        }
        for v in [-1.0f64, 2.0, 0.5, 0.25] {
            out.extend(v.to_le_bytes());
        }
        out.extend((crs.len() as u32).to_le_bytes());
        out.extend(5u32.to_le_bytes());
        out.extend(crs.bytes().chain("class".bytes()));
        out.resize(aligned(out.len()), 0);
        out.extend((1..=6u8).collect::<Vec<_>>());
        for plane in [masked, outside].iter().take(version as usize) {
            out.resize(aligned(out.len()), 0);
            out.push(plane.iter().fold(0u8, |b, k| b | 1 << k));
        }
        out
    }

    #[test]
    fn a_cell_is_a_value_missing_or_outside_the_data() {
        let g = Grid::decode(&bytes(2, LON_LAT, &[1], &[4])).unwrap();
        assert_eq!(
            (g.width, g.height, g.crs.clone(), g.unit.as_str()),
            (3, 2, Crs::LonLat, "class")
        );
        assert_eq!(g.at(0, 0), Cell::Value(1.0));
        assert_eq!(g.at(1, 0), Cell::Missing);
        assert_eq!(g.at(1, 1), Cell::Outside);
        assert_eq!(g.at(2, 1), Cell::Value(6.0));
        assert_eq!(g.at(3, 0), Cell::Outside);
        assert_eq!(g.center(2, 1), [0.25, 1.625]);
    }

    #[test]
    fn a_plane_grid_names_its_projection() {
        let g = Grid::decode(&bytes(1, "geo.projection@1:albers:110,34:25,47", &[], &[])).unwrap();
        let plane = Crs::Plane {
            name: "albers".into(),
            center: [110.0, 34.0],
            parallels: [25.0, 47.0],
        };
        assert_eq!(g.crs, plane);
        let short = &bytes(1, LON_LAT, &[], &[])[..70];
        assert!(Grid::decode(short).unwrap_err().contains("short"));
    }
}
