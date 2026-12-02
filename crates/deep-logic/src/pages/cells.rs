use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::rc::Rc;

use deep_canvas::kinds::{Entry, Param, ParamType, Version};
use deep_canvas::registry::{Raised, Registrar};
use serde_json::{json, Map, Value};

use super::{hex, sha};
use crate::piece::{logic_refused, refusal, Item, Refused};
use crate::planted::Planted;
use crate::track::{Entry as Move, Given, Track, PROP};
use crate::world::{Live, Record};

pub const KIND: &str = "world.cells@1";
pub const CAMERA_ANCHOR: &str = "world.cells_camera_anchor";
pub const HYSTERESIS: &str = "world.cells_hysteresis";
pub const CAP: &str = "world.cells_cap";
pub const SHAPE: &str = "out_of_range";
pub const CELLS_MOST: usize = 65_535;
const VIEW_WORDS: [&str; 3] = ["camera", "view", "viewer"];

#[derive(Clone, Debug, PartialEq)]
pub struct Fault {
    pub code: &'static str,
    pub field: String,
    pub what: String,
}

fn fault(code: &'static str, field: &str, what: String) -> Fault {
    Fault {
        code,
        field: field.into(),
        what,
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Cell {
    pub at: [i32; 2],
    pub doc: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Grid {
    pub cell_size: f64,
    pub anchor: (String, String),
    pub load_radius: u16,
    pub unload_radius: u16,
    pub max_resident_cells: u16,
    pub cells: Vec<Cell>,
}

fn sha256_named(v: Option<&Value>) -> Option<&str> {
    v.and_then(Value::as_str)
        .filter(|s| s.len() == 64 && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')))
}

fn boxed(v: Option<&Value>) -> bool {
    let corner = |c: &Value| {
        c.as_array()
            .filter(|c| c.len() == 3)
            .and_then(|c| c.iter().map(Value::as_f64).collect::<Option<Vec<f64>>>())
            .filter(|c| c.iter().all(|x| x.is_finite()))
    };
    let corners = v
        .and_then(Value::as_array)
        .filter(|b| b.len() == 2)
        .and_then(|b| Some((corner(&b[0])?, corner(&b[1])?)));
    corners.is_some_and(|(low, high)| low.iter().zip(&high).all(|(l, h)| l <= h))
}

impl Grid {
    pub fn read(params: &Value) -> Result<Grid, Fault> {
        let shape = |field: &str, what: &str| fault(SHAPE, field, what.into());
        let whole = |field: &str, least: u64| {
            let n = params.get(field).and_then(Value::as_u64);
            let n = n.filter(|n| (least..=u64::from(u16::MAX)).contains(n));
            let what = format!("{field} is a whole number from {least} to {}", u16::MAX);
            n.map(|n| n as u16).ok_or_else(|| shape(field, &what))
        };
        let cell_size = params.get("cell_size").and_then(Value::as_f64);
        let cell_size = cell_size
            .filter(|s| s.is_finite() && *s > 0.0)
            .ok_or_else(|| shape("cell_size", "cell_size is a cell's side in meters, above 0"))?;
        let anchor = params.get("anchor").and_then(Value::as_str);
        let (item, array) = anchor
            .and_then(|a| a.split_once('.'))
            .filter(|(item, array)| !item.is_empty() && !array.is_empty())
            .ok_or_else(|| {
                shape(
                    "anchor",
                    "anchor is a logic item's vec3 array, <logic ID>.<name>",
                )
            })?;
        let listed = params.get("cells").and_then(Value::as_object);
        let listed = listed
            .filter(|c| !c.is_empty() && c.len() <= CELLS_MOST)
            .ok_or_else(|| {
                shape(
                    "cells",
                    "cells maps 1 to 65,535 cells, each \"[cx,cz]\", to its document",
                )
            })?;
        let mut cells = Vec::new();
        for (key, cell) in listed {
            let field = format!("cells/{key}");
            let at = serde_json::from_str::<[i32; 2]>(key).ok();
            let at =
                at.ok_or_else(|| shape(&field, "a cell's key is \"[cx,cz]\", two whole numbers"))?;
            let doc = sha256_named(cell.get("doc"));
            let doc =
                doc.ok_or_else(|| shape(&field, "a cell's doc is its document's sha256, in hex"))?;
            if !boxed(cell.get("bounds")) {
                let what =
                    "a cell's bounds are its least and greatest corners, [[x, y, z], [x, y, z]]";
                return Err(shape(&field, what));
            }
            cells.push(Cell {
                at,
                doc: doc.to_string(),
            });
        }
        cells.sort_by_key(|c| c.at);
        if let Some(twice) = cells.windows(2).find(|pair| pair[0].at == pair[1].at) {
            let [cx, cz] = twice[0].at;
            return Err(shape(
                &format!("cells/[{cx},{cz}]"),
                "a cell is listed once",
            ));
        }
        Ok(Grid {
            cell_size,
            anchor: (item.to_string(), array.to_string()),
            load_radius: whole("load_radius", 0)?,
            unload_radius: whole("unload_radius", 0)?,
            max_resident_cells: whole("max_resident_cells", 1)?,
            cells,
        })
    }

    pub fn most_resident(&self) -> u64 {
        let side = 2 * u64::from(self.unload_radius) + 1;
        (side * side).min(self.cells.len() as u64)
    }

    fn radii_faults(&self) -> Vec<Fault> {
        let mut faults = Vec::new();
        if self.unload_radius <= self.load_radius {
            faults.push(fault(
                HYSTERESIS,
                "unload_radius",
                format!(
                    "unload_radius {} isn't above load_radius {}: a cell on the border would unload and load again at every crossing",
                    self.unload_radius, self.load_radius
                ),
            ));
        }
        let most = self.most_resident();
        if most > u64::from(self.max_resident_cells) {
            faults.push(fault(
                CAP,
                "max_resident_cells",
                format!(
                    "max_resident_cells {} is under the {most} cells unload_radius {} can keep resident at once",
                    self.max_resident_cells, self.unload_radius
                ),
            ));
        }
        faults
    }

    pub fn anchor_fault(&self, items: &Map<String, Value>) -> Option<Fault> {
        let (item, array) = (&self.anchor.0, &self.anchor.1);
        let named = format!("{item}.{array}");
        let kind = items
            .get(item)
            .and_then(|i| i.get("kind"))
            .and_then(Value::as_str);
        let viewed = match kind {
            Some(kind) => kind.starts_with("camera@"),
            None => VIEW_WORDS.contains(&item.as_str()),
        };
        if viewed {
            return Some(fault(
                CAMERA_ANCHOR,
                "anchor",
                format!("anchor {named} is the camera's, a view value: the active cells follow a logic item's array, so every copy and every seek keeps the same cells whatever the viewer looks at"),
            ));
        }
        let write = items
            .get(item)
            .filter(|_| kind == Some("logic@1"))
            .and_then(|i| i.pointer("/params/writes"))
            .and_then(|w| w.get(array));
        let vec3 = write.is_some_and(|w| {
            w.get("type").and_then(Value::as_str) == Some("vec3")
                && w.get("count").is_none_or(|c| c.as_u64() == Some(1))
        });
        (!vec3).then(|| {
            fault(
                SHAPE,
                "anchor",
                format!("anchor {named} names no vec3 array of count 1 that a logic item writes"),
            )
        })
    }

    pub fn checked(params: &Value, items: &Map<String, Value>) -> Result<Grid, Vec<Fault>> {
        let grid = Grid::read(params).map_err(|shape| vec![shape])?;
        let mut faults = grid.radii_faults();
        faults.extend(grid.anchor_fault(items));
        match faults.is_empty() {
            true => Ok(grid),
            false => Err(faults),
        }
    }

    fn stands(&self, anchor: &[u8], stood: &BTreeSet<usize>) -> BTreeSet<usize> {
        let along = |at: usize| {
            let meters = f64::from_le_bytes(anchor[at..at + 8].try_into().expect("8 bytes"));
            (meters / self.cell_size).floor()
        };
        let (ax, az) = (along(0), along(16));
        let apart = |c: &Cell| {
            (f64::from(c.at[0]) - ax)
                .abs()
                .max((f64::from(c.at[1]) - az).abs())
        };
        (self.cells.iter().enumerate())
            .filter(|(cell, c)| {
                let d = apart(c);
                d <= f64::from(self.load_radius)
                    || d <= f64::from(self.unload_radius) && stood.contains(cell)
            })
            .map(|(cell, _)| cell)
            .collect()
    }
}

const LISTS: [&str; 4] = ["colliders", "probes", "emitters", "props"];
const COLLIDERS: usize = 0;
const PROBES: usize = 1;
const PROPS: usize = 3;
type Lists = [Vec<Value>; 4];

fn lists(at: [i32; 2], bytes: &[u8]) -> Lists {
    let doc: Value = serde_json::from_slice(bytes).unwrap_or(Value::Null);
    LISTS.map(|name| {
        let entries = doc
            .get(name)
            .and_then(Value::as_array)
            .into_iter()
            .flatten();
        let mut list: Vec<Value> = (entries.filter_map(Value::as_object))
            .map(|fields| {
                let mut entry = Map::from_iter([("cell".to_string(), json!(at))]);
                entry.extend(fields.clone().into_iter().filter(|(k, _)| k != "cell"));
                Value::Object(entry)
            })
            .collect();
        list.sort_by(|a, b| id_of(a).cmp(id_of(b)));
        list
    })
}

fn id_of(entry: &Value) -> &str {
    entry.get("id").and_then(Value::as_str).unwrap_or("")
}

#[derive(Clone, Debug)]
struct Held {
    lists: Rc<Lists>,
    props: Vec<Value>,
}

#[derive(Clone, Debug, Default)]
pub struct Standing {
    cells: BTreeSet<usize>,
    held: BTreeMap<usize, Held>,
    pages: BTreeMap<usize, Vec<Value>>,
    leaked: BTreeMap<usize, Vec<Value>>,
    counts: [usize; 3],
}

impl Standing {
    fn settle(&mut self, resident: &[(usize, Option<Document>)], planted: &Planted) {
        let here: BTreeSet<usize> = resident.iter().map(|(cell, _)| *cell).collect();
        let gone: Vec<usize> = (self.held.keys())
            .filter(|c| !here.contains(c))
            .copied()
            .collect();
        for cell in gone {
            let held = self.held.remove(&cell).expect("a held cell");
            match planted.cells_unload_discards_props || held.props == held.lists[PROPS] {
                true => self.pages.remove(&cell),
                false => self.pages.insert(cell, held.props),
            };
            if planted.cells_unload_keeps_colliders {
                self.leaked.insert(cell, held.lists[COLLIDERS].clone());
            }
        }
        for (cell, doc) in resident {
            self.leaked.remove(cell);
            self.held.entry(*cell).or_insert_with(|| {
                let lists = doc.as_ref().map_or_else(Rc::default, |d| d.lists.clone());
                let props = self.pages.get(cell).unwrap_or(&lists[PROPS]).clone();
                Held { lists, props }
            });
        }
        let colliders = self.listed(COLLIDERS).len();
        self.counts = [self.held.len(), colliders, self.listed(PROBES).len()];
    }

    fn moved(&mut self, grid: &Grid, entry: &Move) {
        let Given::Prop(to) = &entry.value else {
            return;
        };
        let at = to
            .get("cell")
            .cloned()
            .map(serde_json::from_value::<[i32; 2]>);
        let cell = at
            .and_then(Result::ok)
            .and_then(|at| (grid.cells.binary_search_by_key(&at, |c| c.at)).ok());
        let (Some(held), Some(id)) = (cell.and_then(|c| self.held.get_mut(&c)), to.get("id"))
        else {
            return;
        };
        let fields = to.as_object().into_iter().flatten();
        let fields: Vec<_> = fields.filter(|(k, _)| *k != "cell" && *k != "id").collect();
        for prop in held.props.iter_mut().filter(|p| p.get("id") == Some(id)) {
            for (k, v) in &fields {
                if let Some(slot) = prop.get_mut(k.as_str()) {
                    *slot = (*v).clone();
                }
            }
        }
    }

    fn listed(&self, list: usize) -> Vec<&Value> {
        let mut by_cell: BTreeMap<usize, &[Value]> = BTreeMap::new();
        if list == COLLIDERS {
            by_cell.extend(self.leaked.iter().map(|(cell, v)| (*cell, &v[..])));
        }
        for (cell, held) in &self.held {
            let entries = if list == PROPS {
                &held.props
            } else {
                &held.lists[list]
            };
            by_cell.insert(*cell, entries);
        }
        by_cell.into_values().flatten().collect()
    }

    fn row(&self, active: Value) -> Value {
        let mut row = Map::from_iter([("active".to_string(), active)]);
        for (list, name) in LISTS.iter().enumerate() {
            row.insert(name.to_string(), json!(self.listed(list)));
        }
        let deep_hash =
            hex(&sha(Value::Object(row.clone()).to_string().as_bytes()))[..16].to_string();
        row.insert("deep_hash".into(), json!(deep_hash));
        Value::Object(row)
    }
}

#[derive(Clone, Debug)]
#[cfg_attr(target_arch = "wasm32", allow(dead_code))]
struct Disk {
    dir: PathBuf,
    jitter_ms: u64,
    seed: u64,
}

thread_local! {
    static DISK: RefCell<Option<Disk>> = const { RefCell::new(None) };
}

pub fn configure(disk: Option<&Value>) {
    let disk = disk.and_then(|d| {
        Some(Disk {
            dir: PathBuf::from(d.get("dir")?.as_str()?),
            jitter_ms: d.get("jitter_ms").and_then(Value::as_u64).unwrap_or(0),
            seed: d.get("seed").and_then(Value::as_u64).unwrap_or(0),
        })
    });
    DISK.with(|d| *d.borrow_mut() = disk);
}

#[derive(Clone, Debug)]
struct Document {
    doc: String,
    bytes: Rc<[u8]>,
    lists: Rc<Lists>,
}

fn document(at: [i32; 2], bytes: Option<Vec<u8>>) -> Option<Document> {
    bytes.map(|b| Document {
        doc: hex(&sha(&b)),
        lists: Rc::new(lists(at, &b)),
        bytes: Rc::from(b),
    })
}

#[cfg(not(target_arch = "wasm32"))]
type Reading = std::sync::mpsc::Receiver<Option<Vec<u8>>>;
#[cfg(target_arch = "wasm32")]
type Reading = ();

#[derive(Debug, Default)]
struct Loads {
    resident: BTreeMap<usize, Option<Document>>,
    reading: BTreeMap<usize, Reading>,
    started: u64,
    late: u64,
}

#[derive(Debug)]
pub struct Streamed {
    pub id: String,
    pub grid: Grid,
    anchor_at: usize,
    #[cfg_attr(target_arch = "wasm32", allow(dead_code))]
    disk: Option<Disk>,
    carried: Vec<Option<Document>>,
    loads: RefCell<Loads>,
}

impl Streamed {
    pub fn late(&self) -> u64 {
        self.loads.borrow().late
    }

    #[cfg(not(target_arch = "wasm32"))]
    fn start(&self, loads: &mut Loads, cell: usize) {
        let Some(disk) = &self.disk else {
            loads.resident.insert(cell, self.carried[cell].clone());
            return;
        };
        let path = disk.dir.join(&self.grid.cells[cell].doc);
        if disk.jitter_ms == 0 {
            loads.resident.insert(
                cell,
                document(self.grid.cells[cell].at, std::fs::read(path).ok()),
            );
            return;
        }
        let mut drawn = disk.seed.to_le_bytes().to_vec();
        drawn.extend(loads.started.to_le_bytes());
        loads.started += 1;
        let wait = 1 + crate::piece::h64(&drawn) % disk.jitter_ms;
        let (done, reading) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(wait));
            let _ = done.send(std::fs::read(path).ok());
        });
        loads.reading.insert(cell, reading);
    }

    #[cfg(target_arch = "wasm32")]
    fn start(&self, loads: &mut Loads, cell: usize) {
        loads.resident.insert(cell, self.carried[cell].clone());
    }

    #[cfg(not(target_arch = "wasm32"))]
    fn finish(&self, loads: &mut Loads, cell: usize, holds: bool) {
        let Some(reading) = loads.reading.get(&cell) else {
            return;
        };
        let read = match reading.try_recv() {
            Ok(read) => read,
            Err(std::sync::mpsc::TryRecvError::Empty) if !holds => return,
            Err(std::sync::mpsc::TryRecvError::Empty) => {
                loads.late += 1;
                reading.recv().ok().flatten()
            }
            Err(std::sync::mpsc::TryRecvError::Disconnected) => None,
        };
        loads.reading.remove(&cell);
        loads
            .resident
            .insert(cell, document(self.grid.cells[cell].at, read));
    }

    #[cfg(target_arch = "wasm32")]
    fn finish(&self, _: &mut Loads, _: usize, _: bool) {}

    fn enter(&self, standing: &BTreeSet<usize>, commits_on_read_completion: bool) -> Resident {
        let loads = &mut *self.loads.borrow_mut();
        loads.resident.retain(|cell, _| standing.contains(cell));
        loads.reading.retain(|cell, _| standing.contains(cell));
        if commits_on_read_completion {
            for &cell in standing {
                self.finish(loads, cell, false);
            }
        }
        for &cell in standing {
            if !loads.resident.contains_key(&cell) && !loads.reading.contains_key(&cell) {
                self.start(loads, cell);
            }
        }
        if !commits_on_read_completion {
            for &cell in standing {
                self.finish(loads, cell, true);
            }
        }
        loads
            .resident
            .iter()
            .map(|(c, d)| (*c, d.clone()))
            .collect()
    }

    fn active(&self, resident: &Resident) -> Value {
        let active = resident.iter().map(|(cell, held)| {
            let (doc, bytes) = (held.as_ref())
                .map(|d| (d.doc.as_str(), d.bytes.len()))
                .unzip();
            json!({"cell": self.grid.cells[*cell].at, "doc": doc, "bytes": bytes})
        });
        Value::Array(active.collect())
    }
}

type Resident = Vec<(usize, Option<Document>)>;

pub(crate) fn before_step(
    item: &Item,
    l: &mut Live,
    anchor: &[u8],
    rec: &mut Record,
    (track, planted): (&Track, &Planted),
) {
    if item.cells.is_empty() {
        return;
    }
    l.standing.resize(item.cells.len(), Standing::default());
    let moves = track.get(PROP).map_or(&[][..], Vec::as_slice);
    let cursor = l.cursor.entry(PROP.into()).or_insert(0);
    let start = *cursor;
    while *cursor < moves.len() && moves[*cursor].t <= l.next * item.step {
        *cursor += 1;
    }
    for (cells, standing) in item.cells.iter().zip(&mut l.standing) {
        standing.cells = cells
            .grid
            .stands(&anchor[cells.anchor_at..], &standing.cells);
        let resident = cells.enter(&standing.cells, planted.cells_commit_on_read_completion);
        standing.settle(&resident, planted);
        for entry in &moves[start..*cursor] {
            standing.moved(&cells.grid, entry);
        }
        if rec.none {
            continue;
        }
        if rec.frozen.remove(&l.next) {
            rec.steps.remove(&l.next);
        }
        let row = standing.row(cells.active(&resident));
        let (items, _) = rec.steps.entry(l.next).or_default();
        items.insert(cells.id.clone(), row);
    }
}

pub fn resident(piece: &crate::piece::Piece, rec: &Record, at: i64) -> Value {
    let row = rec.rows().get(&at).map(|(items, _)| items);
    let ids = piece.items.iter().flat_map(|i| &i.cells).map(|c| &c.id);
    let rows = ids.map(|id| (id.clone(), json!(row.and_then(|r| r.get(id)))));
    Value::Object(rows.collect())
}

pub fn attach(
    piece: &Value,
    items: &mut [Item],
    stored: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<(), Refused> {
    let none = Map::new();
    let listed = piece
        .get("items")
        .and_then(Value::as_object)
        .unwrap_or(&none);
    let disk = DISK.with(|d| d.borrow().clone());
    let saves = items.iter().any(|i| i.saves.is_some());
    for (id, item) in listed {
        if item.get("kind").and_then(Value::as_str) != Some(KIND) {
            continue;
        }
        let refused = |faults: Vec<Fault>| {
            let refusals = (faults.into_iter())
                .map(|f| {
                    let rule = if f.code == SHAPE { "field" } else { f.code };
                    refusal(rule, f.what, json!({"field": f.field}))
                })
                .collect();
            logic_refused(id, refusals)
        };
        let params = item.get("params").cloned().unwrap_or(json!({}));
        let grid = Grid::checked(&params, listed).map_err(refused)?;
        let anchor = (items.iter_mut()).find(|i| i.id == grid.anchor.0);
        let written = anchor.and_then(|a| Some((a.write(&grid.anchor.1)?.offset, a)));
        let Some((anchor_at, anchor)) = written else {
            let what = format!(
                "anchor {}.{} names no array this piece's logic items write",
                grid.anchor.0, grid.anchor.1
            );
            return Err(refused(vec![fault(SHAPE, "anchor", what)]));
        };
        if saves {
            let what = "a piece that keeps saves holds no world.cells@1 item yet: a save doesn't hold the active cells";
            return Err(refused(vec![fault(SHAPE, "anchor", what.into())]));
        }
        let carried = match disk {
            Some(_) => vec![None; grid.cells.len()],
            None => (grid.cells.iter())
                .map(|c| document(c.at, stored(&c.doc)))
                .collect(),
        };
        anchor.cells.push(Rc::new(Streamed {
            id: id.clone(),
            grid,
            anchor_at: anchor_at as usize,
            disk: disk.clone(),
            carried,
            loads: RefCell::default(),
        }));
    }
    Ok(())
}

impl crate::world::World {
    pub fn meters(&self) -> Map<String, Value> {
        let mut out = Map::new();
        for (item, l) in self.piece.items.iter().zip(&self.lives) {
            if let Some(st) = &l.paged {
                out.insert(item.id.clone(), json!({"pages.late": st.late}));
            }
            for (cells, standing) in item.cells.iter().zip(&l.standing) {
                let [resident, colliders, probes] = standing.counts;
                out.insert(
                    cells.id.clone(),
                    json!({"cells.late": cells.late(), "cells.resident": resident,
                    "cells.colliders_resident": colliders, "cells.probes_resident": probes}),
                );
            }
        }
        out
    }
}

fn raised(id: &str, f: Fault) -> Raised {
    Raised {
        code: f.code,
        severity: "error",
        path: format!("items/{id}/params/{}", f.field),
        what: f.what,
        fix_ops: None,
    }
}

fn rule(doc: &Value, id: &str, item: &Value) -> Vec<Raised> {
    let none = Map::new();
    let items = doc.get("items").and_then(Value::as_object).unwrap_or(&none);
    let params = item.get("params").cloned().unwrap_or(json!({}));
    match Grid::checked(&params, items) {
        Ok(_) => Vec::new(),
        Err(faults) => faults.into_iter().map(|f| raised(id, f)).collect(),
    }
}

const PARAMS: [(&str, &str); 6] = [
    ("cell_size", "m"),
    ("anchor", "<logic ID>.<vec3>"),
    ("load_radius", "u16"),
    ("unload_radius", "u16"),
    ("max_resident_cells", "u16"),
    (
        "cells",
        "{\"[cx,cz]\" → {doc: sha256, bounds: [[x, y, z], [x, y, z]]}}",
    ),
];

pub fn register(r: &mut Registrar) {
    let param = |(name, form)| Param {
        name,
        ty: ParamType::Json(form),
        unit: "",
        default: Value::Null,
        min: None,
        max: None,
        minor: 0,
        module: "",
        operator: "",
    };
    r.kind(
        Entry {
            family: "world",
            name: "cells",
            versions: vec![Version {
                major: 1,
                minor: 0,
                params: PARAMS.into_iter().map(param).collect(),
            }],
            migrations: Vec::new(),
        },
        &[],
        "",
    )
    .described("streams a large world in cells around a logic item's anchor, loading and unloading by radius");
    r.rule("world.cells", rule);
    r.code(
        CAMERA_ANCHOR,
        "A world.cells@1 item's anchor names the camera or another view value, so the active cells would follow what a viewer looks at.",
        "Name a vec3 array a logic item writes, as <logic ID>.<name>.",
        false,
    );
    r.code(
        HYSTERESIS,
        "A world.cells@1 item's unload_radius isn't above its load_radius, so a cell on a border would unload and load again at every crossing.",
        "Set unload_radius above load_radius.",
        false,
    );
    r.code(
        CAP,
        "A world.cells@1 item's max_resident_cells is under the cells its unload_radius can keep resident at once.",
        "Raise max_resident_cells, or lower unload_radius.",
        false,
    );
    planted(r, CAMERA_ANCHOR, "cam.position", [1, 2, 2]);
    planted(r, HYSTERESIS, "walker.pos", [2, 2, 2]);
    planted(r, CAP, "walker.pos", [1, 2, 1]);
}

const WALKER: &str = r#"(module (memory (export "memory") 1 1) (global (export "reads_at") i32 (i32.const 0))
    (global (export "writes_at") i32 (i32.const 1024)) (func (export "init") (param i64)) (func (export "step") (param i64)))"#;

fn planted(r: &mut Registrar, code: &str, anchor: &str, [load, unload, most]: [u16; 3]) {
    let walker = wat::parse_str(WALKER).expect("the walker assembles");
    let cell = |at: [i32; 2]| json!({"doc": hex(&sha(format!("{at:?}").as_bytes())), "bounds": [[at[0], 0, at[1]], [at[0] + 1, 1, at[1] + 1]]});
    let cells = json!({"cell_size": 1, "anchor": anchor, "load_radius": load, "unload_radius": unload, "max_resident_cells": most,
        "cells": {"[0,0]": cell([0, 0]), "[1,0]": cell([1, 0])}});
    let document = json!({
        "format": 1, "profile": "figure", "title": code, "description": format!("The logic module's planted {code}."), "size": [320, 180],
        "camera": "cam", "seed": 1, "transport": {"span": "1s", "frame_rate": [60, 1]}, "requires": {"modules": {"logic": "^1"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                "params": {"projection": "orthographic", "target": [160, 90, 0], "position": [160, 90, 100], "view_width": 320}},
            "walker": {"id": "walker", "kind": "logic@1", "name": "Walker", "order": "a1",
                "params": {"program": deep_canvas_sandbox::rewrite::hash(&walker), "writes": {"pos": {"type": "vec3"}}}},
            "cells": {"id": "cells", "kind": KIND, "name": "Cells", "order": "a2", "params": cells},
        },
    });
    r.fixture(&code.replace('.', "-"), document, None)
        .planted()
        .sidecar(json!({"codes": [code]}))
        .fixture_assets(vec![walker]);
}
