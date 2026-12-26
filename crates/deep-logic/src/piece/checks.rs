use super::*;

mod series_read;
use series_read::reading_max;
pub(crate) use series_read::series_read;

/// The fields each item declares, before its program is checked.
pub(super) struct Declared {
    program: String,
    debug: Option<String>,
    step: i64,
    turn: bool,
    due: Option<String>,
    reads: Vec<String>,
    writes: Vec<Write>,
    fuel: i64,
    memory: u64,
    stack: i32,
    every: i64,
    ring: u64,
    assets: Vec<String>,
    links: Vec<(String, String)>,
    saves: Option<Value>,
    pages: Option<Value>,
    parallel: Option<Value>,
    carry: Option<Value>,
    carry_in: Option<crate::carry::CarryIn>,
    profile: Option<Value>,
    settings: Vec<(String, f64)>,
    /// #276: the seats a profile's read entry has a block for: the piece's `players`, else 1.
    seats: u32,
    emits: Vec<Emit>,
    fires: Vec<fires::Fire>,
    services: Vec<(String, u32)>,
    mirrors: Vec<(String, String)>,
    preview: Option<(Vec<String>, Vec<Write>)>,
    /// `lanes`: its lane graph and vehicle kind, built at check (#981).
    lanes: Option<Value>,
    /// `process`: process@1's kind names (#980).
    process: Option<Vec<String>>,
    /// `separation`: its movers and minima, built into a table at check (#1255).
    separation: Option<Value>,
    /// `circuit`: its nodes and parts, built into a table at check (#1181).
    circuit: Option<Value>,
    tiles: Option<Value>,
    race: Option<Value>,
    roads: Option<Value>,
    /// The item's fields as given, for its bake key.
    given: String,
    live: Option<Value>,
}

pub(super) fn declared(id: &str, params: &Map<String, Value>) -> Result<Declared, Refused> {
    let bad = |field: &str, what: String| {
        logic_refused(id, vec![refusal("field", what, json!({"field": field}))])
    };
    for k in params.keys() {
        if ![
            "program",
            "debug",
            "step_rate",
            "clock",
            "due",
            "open",
            "finish",
            "reads",
            "writes",
            "budget",
            "checkpoint",
            "assets",
            "links",
            "saves",
            "carry",
            "carry_in",
            "profile",
            "settings",
            "emits",
            "fires",
            "services",
            "mirrors",
            "preview",
            "pages",
            "parallel",
            "lanes",
            // #552: a fog grid, which gates its occurrences' readers on each copy.
            "fog",
            "process",
            "separation",
            "circuit",
            "tiles",
            "race",
            "roads",
            "behave",
            "life",
            "story",
            "team",
            "source",
            "live",
        ]
        .contains(&k.as_str())
        {
            return Err(bad(k, format!("logic@1 has no field {k}")));
        }
    }
    let program = params
        .get("program")
        .and_then(Value::as_str)
        .ok_or_else(|| {
            bad(
                "program",
                "a logic item names its program by asset ID".into(),
            )
        })?
        .to_string();
    let debug = params
        .get("debug")
        .and_then(Value::as_str)
        .map(str::to_string);
    let hz = params.get("step_rate").map_or(Some(60.0), Value::as_f64);
    let step = hz
        .ok_or_else(|| bad("step_rate", "step_rate is a number of hertz".into()))
        .and_then(|hz| deep_canvas::time::step_length(hz).map_err(|e| bad("step_rate", e)))?;
    let reads: Vec<String> = match params.get("reads") {
        None => Vec::new(),
        Some(Value::Array(a)) => a
            .iter()
            .map(|r| r.as_str().map(str::to_string))
            .collect::<Option<_>>()
            .ok_or_else(|| bad("reads", "reads is a list of IDs and array paths".into()))?,
        Some(_) => {
            return Err(bad(
                "reads",
                "reads is a list of IDs and array paths".into(),
            ))
        }
    };
    let mut writes = Vec::new();
    let mut refused = Vec::new();
    for (name, w) in params
        .get("writes")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        if !own_name(name) {
            refused.push(refusal(
                "write",
                format!("{name} isn't the item's own array: a logic item writes only its own arrays, never a status color, another module's array, a check or the record"),
                json!({"write": name}),
            ));
            continue;
        }
        let ty = w.get("type").and_then(Value::as_str).and_then(Ty::named);
        let count = w
            .get("count")
            .map_or(Some(1), Value::as_u64)
            .filter(|c| *c >= 1 && *c <= u32::MAX as u64);
        let interpolate = w.get("interpolate").map_or(Some("hold"), Value::as_str);
        match (ty, count, interpolate) {
            (Some(ty), Some(_), Some("linear")) if !ty.blends() => refused.push(refusal(
                "write",
                format!("{name} is a {}, which never blends: interpolate: linear is only for f64, vec2, vec3 and quat arrays", ty.name()),
                json!({"write": name}),
            )),
            (Some(ty), Some(count), Some(i @ ("hold" | "linear"))) => writes.push(Write {
                name: name.clone(),
                ty,
                count: count as u32,
                linear: i == "linear",
                cut: w.get("cut").map(|c| c.as_str().unwrap_or_default().to_string()),
            }),
            _ => refused.push(refusal(
                "write",
                format!("{name} declares a type, a count of at least 1 and hold or linear"),
                json!({"write": name}),
            )),
        }
    }
    // #2035: a linear write's cut names a bool write of its count in this item.
    for w in &writes {
        let Some(cut) = &w.cut else { continue };
        let fits = |c: &Write| &c.name == cut && c.ty == Ty::Bool && c.count == w.count;
        let what = match (w.linear, writes.iter().any(fits)) {
            (true, true) => continue,
            (false, _) => format!("{} holds, so it never blends: a cut is only for a linear write", w.name),
            (true, false) => format!(
                "{}'s cut {cut} isn't a bool write of {} elements in this item: a cut marks each element that jumps on a step, so it names a bool write with one element for each",
                w.name, w.count
            ),
        };
        refused.push(refusal("write", what, json!({"write": w.name})));
    }
    // Sized in u64 and held to the largest memory, so no region's size or offset passes a u32.
    let total: u64 = writes
        .iter()
        .map(|w: &Write| (u64::from(w.ty.size()) * u64::from(w.count)).div_ceil(8) * 8)
        .sum();
    if total > 64 * MIB {
        refused.push(refusal(
            "write",
            "the writes pass a logic item's largest memory, 64 MiB".into(),
            json!({}),
        ));
    }
    let emits = emits_of(params.get("emits")).unwrap_or_else(|r| {
        refused.extend(r);
        Vec::new()
    });
    let preview = match params.get("preview") {
        None => None,
        Some(p) => preview_of(p).map_or_else(
            |r| {
                refused.extend(r);
                None
            },
            Some,
        ),
    };
    if preview.is_some() && writes.iter().any(|w| w.name == "preview") {
        refused.push(refusal(
            "write",
            "an item with a preview can't write an array named preview: <logic ID>.preview.<name> are its preview arrays".into(),
            json!({"write": "preview"}),
        ));
    }
    if !emits.is_empty() && writes.iter().any(|w| w.name == "occurrences") {
        refused.push(refusal(
            "write",
            "an item that emits can't write an array named occurrences: <logic ID>.occurrences is its occurrence list".into(),
            json!({"write": "occurrences"}),
        ));
    }
    if !refused.is_empty() {
        return Err(logic_refused(id, refused));
    }
    let turn = match params.get("clock") {
        None => false,
        Some(c) => match c.as_str() {
            Some("fixed") => false,
            Some("on_input") => true,
            _ => return Err(bad("clock", "clock is fixed or on_input".into())),
        },
    };
    let due = match params.get("due") {
        None => None,
        Some(v) => {
            let name = v.as_str().unwrap_or_default();
            let own = writes
                .iter()
                .any(|w| w.name == name && w.ty == Ty::I32 && w.count == 1);
            if !turn || !own {
                return Err(bad("due", format!("due names one of the item's own i32 arrays of count 1, with clock: on_input; {v} isn't")));
            }
            Some(name.to_string())
        }
    };
    // #278: `open` names one of the item's own bool arrays of count 1 (joins after the start only
    // while it's true), and `finish` one of its i32 arrays of count 1 (nonzero ends the match).
    for (field, ty, word) in [("open", Ty::Bool, "bool"), ("finish", Ty::I32, "i32")] {
        let Some(v) = params.get(field) else { continue };
        let name = v.as_str().unwrap_or_default();
        if !writes
            .iter()
            .any(|w| w.name == name && w.ty == ty && w.count == 1)
        {
            return Err(bad(
                field,
                format!("{field} names one of the item's own {word} arrays of count 1; {v} isn't"),
            ));
        }
    }
    fn get<'a>(o: Option<&'a Value>, k: &str) -> Option<&'a Value> {
        o.and_then(|b| b.get(k))
    }
    let budget = params.get("budget");
    let num = |k: &str, d: u64, max: u64| -> Result<u64, Refused> {
        match get(budget, k) {
            None => Ok(d),
            Some(v) => v.as_u64().filter(|n| *n >= 1 && *n <= max).ok_or_else(|| {
                bad(
                    &format!("budget/{k}"),
                    format!("budget.{k} is at most {max}"),
                )
            }),
        }
    };
    let fuel = num("fuel", FUEL.0, FUEL.1)? as i64;
    let memory = num("memory", MEMORY_MIB.0, MEMORY_MIB.1)? * MIB;
    let stack = num("stack", STACK_KIB.0, STACK_KIB.1)? as i32 * 1024;
    let every = match get(params.get("checkpoint"), "every") {
        None => 60,
        Some(v) => v.as_i64().filter(|n| *n >= 1).ok_or_else(|| {
            bad(
                "checkpoint/every",
                "checkpoint.every is a number of steps".into(),
            )
        })?,
    };
    let ring = match get(params.get("checkpoint"), "budget") {
        None => 64 * MIB,
        Some(v) => v.as_u64().filter(|n| *n >= 1).ok_or_else(|| {
            bad(
                "checkpoint/budget",
                "checkpoint.budget is a number of bytes".into(),
            )
        })?,
    };
    let assets: Vec<String> = match params.get("assets") {
        None => Vec::new(),
        Some(Value::Array(a)) => a
            .iter()
            .map(|r| r.as_str().map(str::to_string))
            .collect::<Option<_>>()
            .ok_or_else(|| bad("assets", "assets is a list of asset IDs".into()))?,
        Some(_) => return Err(bad("assets", "assets is a list of asset IDs".into())),
    };
    let links = links::declared(params.get("links"))
        .ok_or_else(|| bad("links", "links is a list of {name, asset}".into()))?;
    let fires = super::fires::declared(params.get("fires")).map_err(|e| bad("fires", e))?;
    let services =
        crate::services::declared(params.get("services")).map_err(|e| bad("services", e))?;
    let mirrors = crate::mirrors::declared(params.get("mirrors")).map_err(|e| bad("mirrors", e))?;
    // #980: process@1's kinds, by name; a kind is its index here.
    let process = match params.get("process") {
        None => None,
        Some(p) => {
            let what = || {
                bad(
                    "process",
                    "process is {kinds: [name]}, 1 to 16 unique kind names".into(),
                )
            };
            let kinds: Vec<String> = p
                .get("kinds")
                .and_then(Value::as_array)
                .and_then(|a| a.iter().map(|k| k.as_str().map(str::to_string)).collect())
                .ok_or_else(what)?;
            let unique = kinds
                .iter()
                .collect::<std::collections::BTreeSet<_>>()
                .len()
                == kinds.len();
            if kinds.is_empty()
                || kinds.len() > 16
                || !unique
                || p.as_object().is_some_and(|o| o.len() != 1)
            {
                return Err(what());
            }
            Some(kinds)
        }
    };
    Ok(Declared {
        links,
        program,
        debug,
        step,
        turn,
        due,
        reads,
        writes,
        fuel,
        memory,
        stack,
        every,
        ring,
        assets,
        saves: params.get("saves").cloned(),
        pages: params.get("pages").cloned(),
        parallel: params.get("parallel").cloned(),
        carry: params.get("carry").cloned(),
        carry_in: match params.get("carry_in") {
            None => None,
            Some(v) => Some(crate::carry::carry_in_of(v).map_err(|r| logic_refused(id, vec![r]))?),
        },
        // #276: a profile past its cap is refused here, naming its size.
        profile: match params.get("profile") {
            None => None,
            Some(v) => crate::profile::shape_of(v)
                .map(|_| Some(v.clone()))
                .map_err(|r| logic_refused(id, vec![r]))?,
        },
        settings: settings_of(params.get("settings")).map_err(|r| logic_refused(id, vec![r]))?,
        seats: 1,
        emits,
        fires,
        services,
        mirrors,
        preview,
        lanes: params.get("lanes").cloned(),
        process,
        separation: params.get("separation").cloned(),
        circuit: params.get("circuit").cloned(),
        tiles: params.get("tiles").cloned(),
        race: params.get("race").cloned(),
        roads: params.get("roads").cloned(),
        given: Value::Object(params.clone()).to_string(),
        live: params.get("live").cloned(),
    })
}

/// A preview's declared reads and writes (Logic: preview): control IDs or a control's `hover`,
/// and arrays of bool, i32, f64, vec2 or vec3, never quat or interpolated.
pub(super) fn preview_of(v: &Value) -> Result<(Vec<String>, Vec<Write>), Vec<Value>> {
    let what = |w: String| refusal("preview", w, json!({"field": "preview"}));
    let Some(o) = v.as_object() else {
        return Err(vec![what("preview is {reads, writes}".into())]);
    };
    if let Some(k) = o
        .keys()
        .find(|k| !["reads", "writes"].contains(&k.as_str()))
    {
        return Err(vec![what(format!("preview has no field {k}"))]);
    }
    let reads: Vec<String> = o
        .get("reads")
        .and_then(Value::as_array)
        .and_then(|a| a.iter().map(|r| r.as_str().map(str::to_string)).collect())
        .ok_or_else(|| vec![what("preview.reads is a list of control IDs".into())])?;
    let mut writes = Vec::new();
    let mut refused = Vec::new();
    for (name, w) in o
        .get("writes")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        let ty = w.get("type").and_then(Value::as_str).and_then(Ty::named);
        let count = w
            .get("count")
            .map_or(Some(1), Value::as_u64)
            .filter(|c| *c >= 1 && *c <= u32::MAX as u64);
        let extra = w
            .as_object()
            .into_iter()
            .flatten()
            .any(|(k, _)| k != "type" && k != "count");
        match (ty, count) {
            (Some(ty), Some(count)) if own_name(name) && ty != Ty::Quat && !extra => {
                writes.push(Write { name: name.clone(), ty, count: count as u32, linear: false, cut: None })
            }
            _ => refused.push(what(format!(
                "preview write {name} is an own name with a type of bool, i32, f64, vec2 or vec3 and a count of at least 1"
            ))),
        }
    }
    if refused.is_empty() {
        Ok((reads, writes))
    } else {
        Err(refused)
    }
}

/// Item `idx`'s region map (Logic `logic@1`: Region map) from the declarations alone, before
/// its program is read: reads, each mirror's range list, the step's seed, writes, then the kinds
/// it emits, each in declaration order; the refusals of reads and mirrors that name nothing it
/// may read; and its mirrors, resolved (Logic: mirror reads).
pub(super) fn region_map(
    idx: usize,
    decls: &[(String, Declared)],
    controls: &Controls,
    sources: &Sources,
    planted: &Planted,
) -> (Layout, Vec<Value>, Vec<crate::mirrors::Mirror>) {
    let d = &decls[idx].1;
    let mut entries = Vec::new();
    let mut at = 0u32;
    let mut refused = Vec::new();
    let writers: Vec<(&str, &[Write])> = decls
        .iter()
        .map(|(id, d)| (id.as_str(), d.writes.as_slice()))
        .collect();
    let mirrors = crate::mirrors::resolved(&d.mirrors, idx, &writers, &mut refused);
    if planted.mirror_lists_first {
        at = crate::mirrors::listed(&mirrors, at, &mut entries);
    }
    // The planted map lays the reads out by name rather than in declaration order.
    let mut reads = d.reads.clone();
    if planted.map_reads_by_name {
        reads.sort();
    }
    for r in &reads {
        // #552: this copy's player is a view value, like the camera: logic never reads it, so
        // every copy's state and hashes stay the same while each draws its own side.
        if r == "match.me" {
            refused.push(refusal(
                "read",
                "match.me is this copy's player, a view value no logic step reads: every copy's state must stay the same".into(),
                json!({"read": r}),
            ));
            continue;
        }
        if controls.get(r).is_some_and(|(_, ty)| *ty == "viewer") {
            refused.push(refusal(
                "read",
                format!("{r} is a viewer-class device control: session state drivers read and a logic step never does"),
                json!({"read": r, "control": r}),
            ));
            continue;
        }
        let (size, ty, read) = if r == crate::draws::READ {
            (crate::draws::SIZE, "draws".to_string(), Read::Draws)
        } else if r == crate::world::seats::READ {
            (crate::world::seats::SIZE, "seats".to_string(), Read::Seats)
        } else if r == crate::world::seats::LOCAL {
            (
                crate::world::seats::LOCAL_SIZE,
                "u8".to_string(),
                Read::LocalSeats,
            )
        } else if let Some((size, ty)) = controls.get(r) {
            (*size, ty.to_string(), Read::Control)
        } else if let Some(read) = series_read(r, sources) {
            // One series of a series source, read as a scalar (Logic: readings).
            (8 + 16 * reading_max(&read), "reading".to_string(), read)
        } else if let Some(read) = sources.get(r) {
            match read {
                Read::Reading {
                    shape: Shape::Series(_),
                    ..
                } => {
                    refused.push(refusal(
                        "read",
                        format!("{r} is a whole series: a piece reads one series as {r}#<series>, never the whole"),
                        json!({"read": r, "source": r.trim_start_matches("reading:")}),
                    ));
                    continue;
                }
                Read::Reading { max, shape, .. } => (
                    8 + max * (shape.size() + 8),
                    "reading".to_string(),
                    read.clone(),
                ),
                Read::Centre => (24, "vec3".to_string(), Read::Centre),
                Read::Number => (8, "f64".to_string(), Read::Number),
                Read::Rows => {
                    let size = 8 + super::PER_STEP * crate::track::ROW_BYTES;
                    (size as u32, "rows".to_string(), Read::Rows)
                }
                other => (4, "i32".to_string(), other.clone()),
            }
        } else if let Some((other, "hover")) =
            r.split_once('.').filter(|(c, _)| controls.contains_key(*c))
        {
            // Control: point: hover is viewer state, never a step's read.
            refused.push(refusal(
                "read",
                format!("{r} is the pointer's hover over {other}, viewer state a logic step never reads"),
                json!({"read": r}),
            ));
            continue;
        } else if let Some((other, name)) = r.split_once('.') {
            match decls.iter().position(|(o, _)| o == other) {
                Some(_) if name.starts_with("preview.") => {
                    refused.push(refusal(
                        "read",
                        format!("{r} is a preview array: session state no step reads"),
                        json!({"read": r}),
                    ));
                    continue;
                }
                Some(i) if i == idx => {
                    refused.push(refusal(
                        "read",
                        format!("{r} is this item's own array: a cycle"),
                        json!({"read": r}),
                    ));
                    continue;
                }
                Some(i) => {
                    let ws = &decls[i].1.writes;
                    let mut off = 0;
                    let mut found = None;
                    for w in ws {
                        if w.name == name {
                            found = Some((
                                w.ty.size() * w.count,
                                w.ty.name().to_string(),
                                Read::Array {
                                    item: i,
                                    offset: off,
                                },
                            ));
                        }
                        off = align8(off + w.ty.size() * w.count);
                    }
                    match found {
                        Some(f) => f,
                        None => {
                            refused.push(refusal(
                                "read",
                                format!("{other} declares no array {name}"),
                                json!({"read": r}),
                            ));
                            continue;
                        }
                    }
                }
                None => {
                    refused.push(refusal(
                        "read",
                        format!("{r} names no control or logic item of this piece"),
                        json!({"read": r}),
                    ));
                    continue;
                }
            }
        } else {
            refused.push(refusal(
                "read",
                format!("{r} names no control or logic item of this piece"),
                json!({"read": r}),
            ));
            continue;
        };
        // A read region past what a u32 addresses fits no memory, and leaves the seed 8 bytes.
        let Some(end) = at.checked_add(size).filter(|n| *n <= u32::MAX - 15) else {
            refused.push(refusal(
                "read",
                format!("{r} takes the read region past 4 GiB"),
                json!({"read": r}),
            ));
            continue;
        };
        entries.push(Region {
            region: "reads",
            name: r.clone(),
            offset: at,
            size,
            ty,
            read,
        });
        at = align8(end);
    }
    if !planted.mirror_lists_first {
        at = crate::mirrors::listed(&mirrors, at, &mut entries);
    }
    entries.push(Region {
        region: "reads",
        name: "seed".into(),
        offset: at,
        size: 8,
        ty: "i64".into(),
        read: Read::Seed,
    });
    // #189: the carry record's entry, after the item's other reads.
    if let Some(ci) = &d.carry_in {
        entries.push(Region {
            region: "reads",
            name: "carry_in".into(),
            offset: at + 8,
            size: ci.size(),
            ty: "carry".into(),
            read: Read::Carry,
        });
    }
    // #276: the profile record's entry, after those, a block for each seat.
    if let Some(shape) = d
        .profile
        .as_ref()
        .and_then(|v| crate::profile::shape_of(v).ok())
    {
        let at = entries.last().map_or(at, |e| align8(e.offset + e.size));
        let size = d.seats * crate::profile::block(&shape);
        entries.push(Region {
            region: "reads",
            name: "profile".into(),
            offset: at,
            size,
            ty: "profile".into(),
            read: Read::Profile,
        });
    }
    for (name, _) in &d.settings {
        let at = entries.last().map_or(at, |e| align8(e.offset + e.size));
        entries.push(Region {
            region: "reads",
            name: setting_read(name),
            offset: at,
            size: crate::piece::SLOT,
            ty: "control".into(),
            read: Read::Control,
        });
    }
    let mut at = 0u32;
    for w in &d.writes {
        entries.push(Region {
            region: "writes",
            name: w.name.clone(),
            offset: at,
            size: w.ty.size() * w.count,
            ty: w.ty.name().into(),
            read: Read::None,
        });
        at = align8(at + w.ty.size() * w.count);
    }
    // Then each kind it emits: its u32 count and max_per_step rows, end to end from emits_at.
    let mut at = 0u32;
    for e in &d.emits {
        entries.push(Region {
            region: "emits",
            name: e.kind.clone(),
            offset: at,
            size: e.size(),
            ty: "rows".into(),
            read: Read::None,
        });
        at += e.size();
    }
    // Then each input it fires: its i32 count and its number fields, end to end from fires_at.
    let mut at = 0u32;
    for f in d.fires.iter().filter(|f| f.on_emit.is_none()) {
        entries.push(Region {
            region: "fires",
            name: format!("{}.{}", f.world, f.input),
            offset: at,
            size: f.size(),
            ty: "fire".into(),
            read: Read::None,
        });
        at += f.size();
    }
    let text: String = entries
        .iter()
        .map(|e| format!("{}|{}|{}|{}|{}\n", e.region, e.name, e.offset, e.size, e.ty))
        .collect();
    let layout = Layout {
        digest: h64(text.as_bytes()),
        entries,
    };
    (layout, refused, mirrors)
}

/// A piece's controls, its logic items' declared fields by ID, and the IDs of its same-machine
/// fixture items.
pub(super) type Declarations = (Controls, Vec<(String, Declared)>, Vec<String>);

/// A piece's controls, each with its slot's size and type in a read region, and every item's
/// declared fields, so a read can name a later item's array.
pub(super) fn declarations(piece: &Value) -> Result<Declarations, Refused> {
    let controls: Controls = piece
        .get("controls")
        .and_then(Value::as_object)
        .map(|c| c.iter().map(|(k, v)| (k.clone(), form(v))).collect())
        .unwrap_or_default();
    let items_in = piece
        .get("items")
        .and_then(Value::as_object)
        .ok_or_else(|| Refused(json!({"ok": false, "code": "bad_input"})))?;
    let mut decls = Vec::new();
    let mut machine = Vec::new();
    for (id, item) in items_in {
        // The fixture module whose carried state is same-machine: a counter of the steps it's seen.
        if item.get("kind").and_then(Value::as_str) == Some(MACHINE)
            && item
                .get("params")
                .is_none_or(|p| p.as_object().is_some_and(Map::is_empty))
        {
            machine.push(id.clone());
            continue;
        }
        // A floor path steps nothing: a lane graph is built from it (#981).
        let kind = item["kind"].as_str();
        if matches!(kind, Some("path@1" | "curve@1" | "projection@1")) {
            continue;
        }
        if item.get("kind").and_then(Value::as_str) == Some(crate::pages::cells::KIND) {
            continue;
        }
        if item.get("kind").and_then(Value::as_str) != Some("logic@1") {
            return Err(logic_refused(
                id,
                vec![refusal(
                    "kind",
                    "only logic@1 items are stepped here".into(),
                    json!({}),
                )],
            ));
        }
        let params = item
            .get("params")
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();
        let mut d = declared(id, &params)?;
        // #276: a match's seats, which the logic piece of a document with a net item names.
        d.seats = piece
            .get("players")
            .and_then(Value::as_u64)
            .map_or(1, |n| n.clamp(1, 8) as u32);
        decls.push((id.clone(), d));
    }
    Ok((controls, decls, machine))
}

/// Each item's region map and the kinds it emits, from the piece's declarations alone: what a
/// program is built against before it exists (#548's bindings).
pub fn region_maps(
    piece: &Value,
    planted: &Planted,
) -> Result<Vec<(String, Layout, Vec<Emit>)>, Refused> {
    let (controls, decls, _) = declarations(piece)?;
    let sources = sources_of(piece)?;
    let mut out = Vec::new();
    for (idx, (id, d)) in decls.iter().enumerate() {
        let (layout, refused, _) = region_map(idx, &decls, &controls, &sources, planted);
        if !refused.is_empty() {
            return Err(logic_refused(id, refused));
        }
        out.push((id.clone(), layout, d.emits.clone()));
    }
    Ok(out)
}

pub fn setting_read(name: &str) -> String {
    format!("settings.{name}")
}

fn settings_of(v: Option<&Value>) -> Result<Vec<(String, f64)>, Value> {
    let Some(v) = v else { return Ok(Vec::new()) };
    let o = v.as_object().ok_or_else(|| {
        refusal(
            "field",
            "settings is {name → default number}".into(),
            json!({"field": "settings"}),
        )
    })?;
    o.iter()
        .map(|(n, d)| {
            d.as_f64().map(|d| (n.clone(), d)).ok_or_else(|| {
                refusal(
                    "field",
                    format!("settings.{n}'s default is a number"),
                    json!({"field": "settings", "setting": n}),
                )
            })
        })
        .collect()
}

pub(super) type Controls = BTreeMap<String, (u32, &'static str)>;
/// A piece's sources by the reading each delivers, `reading:<source>` (#533), and (#182) the
/// readings its worlds declare that a logic item may read, `world_reads`.
pub(super) type Sources = BTreeMap<String, Read>;

pub(super) fn sources_of(piece: &Value) -> Result<Sources, Refused> {
    let mut sources = BTreeMap::new();
    for name in piece
        .get("world_reads")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
    {
        let read = match name.rsplit('.').next() {
            Some("pos") => Read::Centre,
            Some(
                "yaw" | "speed" | "engine_speed" | "gear" | "dent" | "lift" | "drag" | "alpha",
            ) => Read::Number,
            _ => Read::World,
        };
        sources.insert(name.to_string(), read);
    }
    let published = [
        ("count_reads", Read::Count),
        ("centre_reads", Read::Centre),
        ("occurrence_reads", Read::Rows),
    ];
    for (field, read) in published {
        let names = piece.get(field).and_then(Value::as_array);
        for name in names.into_iter().flatten().filter_map(Value::as_str) {
            sources.insert(name.to_string(), read.clone());
        }
    }
    for (name, src) in piece
        .get("sources")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        sources.insert(format!("reading:{name}"), source(name, src)?);
    }
    Ok(sources)
}

static PIECE_CHECKS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// #3612: how many pieces this process has checked, a refused one counted too.
pub fn piece_checks() -> u64 {
    PIECE_CHECKS.load(std::sync::atomic::Ordering::Relaxed)
}

/// Checks every item of a piece in order: the first refusal answers.
pub fn check(piece: &Value, planted: &Planted, history: &mut History) -> Result<Piece, Refused> {
    check_bound(piece, planted, history, &[])
}

/// [`check`], with the between-step services this build binds (Logic: between-step services).
pub fn check_bound(
    piece: &Value,
    planted: &Planted,
    history: &mut History,
    services: &[crate::services::Service],
) -> Result<Piece, Refused> {
    check_in(piece, planted, history, &carried(piece), services)
}

pub(crate) fn carried(piece: &Value) -> impl Fn(&str) -> Option<Vec<u8>> + '_ {
    // The build's first-party packs' assets come with them (#416).
    let first_party = crate::first_party::assets();
    move |sha| {
        let held = piece["assets"].get(sha).or(first_party.get(sha))?;
        B64.decode(held.as_str()?).ok()
    }
}

/// [`check`], each asset's bytes read by `stored` (a document's from the evidence store, #544)
/// rather than from the piece's `assets`; bytes that don't hash to their ID are none. `services`:
/// the between-step services this build binds (Logic: between-step services).
pub fn check_in(
    piece: &Value,
    planted: &Planted,
    history: &mut History,
    stored: &dyn Fn(&str) -> Option<Vec<u8>>,
    services: &[crate::services::Service],
) -> Result<Piece, Refused> {
    PIECE_CHECKS.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let bad = || Refused(json!({"ok": false, "code": "bad_input"}));
    let seed = piece.get("seed").and_then(Value::as_i64).ok_or_else(bad)?;
    let class = match piece.get("class") {
        None => Class::Figure,
        Some(c) => c.as_str().and_then(Class::parse).ok_or_else(bad)?,
    };
    let sources = sources_of(piece)?;
    let asset = |sha: &str| -> Option<Vec<u8>> {
        let bytes = stored(sha)?;
        (hash(&bytes) == sha).then_some(bytes)
    };
    let (controls, decls, machine) = declarations(piece)?;
    let mut items = Vec::new();
    let (asks, mut templates) = (crate::pictures::Asks::default(), Vec::new());
    for (idx, (id, d)) in decls.iter().enumerate() {
        let missing = |what: &str, sha: &str| {
            logic_refused(
                id,
                vec![refusal(
                    "asset",
                    format!("the piece carries no {what} asset {sha}"),
                    json!({"asset": sha}),
                )],
            )
        };
        let given = asset(&d.program).ok_or_else(|| missing("program", &d.program))?;
        let imported = crate::interfaces::imported(&given);
        // The linker first, before the subset check and the rewrite (#190), for any relocatable.
        let (mut given, mut libraries, mut functions, mut lib_data, mut link_ns) =
            (given, Vec::new(), Functions::new(), None, 0);
        let relocatable = !d.links.is_empty() || links::imports_linker_memory(&given);
        if relocatable {
            let packs = links::packs(piece).ok_or_else(bad)?;
            let link_refused = |refusals| {
                Refused(
                    json!({"ok": false, "code": "link_refused", "item": id, "refusals": refusals}),
                )
            };
            let started = web_time::Instant::now();
            libraries = links::resolve(&d.links, &packs, stored, planted).map_err(link_refused)?;
            let (bytes, f, data) =
                links::merge(&given, &libraries, planted).map_err(link_refused)?;
            link_ns = started.elapsed().as_nanos() as u64;
            given = bytes;
            functions = f;
            lib_data = data;
            if d.debug.is_some() {
                // A sidecar's DWARF stands for the program object, not the merged module.
                return Err(logic_refused(id, vec![refusal("debug", "a debug sidecar isn't read for an item with links yet: its offsets stand for the program before the link".into(), json!({"field": "debug"}))]));
            }
        }
        if planted.linker_adds_linking_section {
            given = links::empty_linking(given);
        }
        let linked = relocatable || planted.linker_adds_linking_section;
        let exports_circuit2 = libraries.iter().any(|l| {
            l.exports
                .iter()
                .any(|e| ["breaker", "rcd", "changeover", "transformer"].contains(&e.as_str()))
        });
        let circuit_major: u32 = imported
            .iter()
            .chain(libraries.iter().flat_map(|l| &l.implements))
            .filter_map(|n| n.strip_prefix("circuit@")?.parse().ok())
            .chain(exports_circuit2.then_some(2))
            .max()
            .unwrap_or(1);
        let lines = match &d.debug {
            None => None,
            Some(sha) => {
                let side = asset(sha).ok_or_else(|| missing("debug", sha))?;
                Some(Lines::new(&given, &side).map_err(|e| {
                    logic_refused(id, vec![refusal("debug", e, json!({"field": "debug"}))])
                })?)
            }
        };
        let checking = crate::pictures::Checking {
            holds: &|sha| asset(sha).is_some(),
            text: &|c| controls.get(c).is_some_and(|(_, ty)| *ty == "text"),
            sources: &sources,
            typed_unchecked: planted.typed_slot_unchecked,
        };
        let live = crate::pictures::templates(d.live.as_ref(), &checking)
            .map_err(|r| logic_refused(id, r))?;
        if let Some(r) = crate::pictures::refused_in(id, &live, d.seats, &d.services, planted) {
            return Err(logic_refused(id, vec![r]));
        }
        let services =
            &crate::pictures::bound(id, services, &d.services, &live, d.step, &asks, planted);
        templates.extend(live);
        let (synced, between, sync_refused) = crate::services::synced(&d.services, services);
        let admitted: Vec<&str> = synced.iter().map(|s| s.service.name.as_str()).collect();
        // sandbox@1's check and rewrite in the role logic (#238): the only bytes that reach the engine.
        let budget = Budget {
            fuel: d.fuel,
            stack: d.stack,
            memory: d.memory,
        };
        let (bytes, hash) = if planted.runs_unchecked {
            (given.clone(), hash(&given))
        } else {
            let sandbox = Sandbox {
                planted: deep_sandbox_wasmtime::service::Planted {
                    rewrite: planted.rewrite,
                    ..Default::default()
                },
            };
            match sandbox.rewrite_importing(&given, "logic", &budget, &admitted) {
                Ok((out, _)) => (out.bytes, out.hash),
                Err(Ok(r)) => {
                    return Err(Refused(
                        json!({"ok": false, "code": "subset_refused", "item": id, "refusals": refusals_json(&r)}),
                    ))
                }
                Err(Err(e)) => {
                    return Err(Refused(
                        json!({"ok": false, "code": "rewrite_failed", "item": id, "what": e}),
                    ))
                }
            }
        };
        let (layout, mut refused, mut mirrors) =
            region_map(idx, &decls, &controls, &sources, planted);
        let past = history.entry(id.clone()).or_default();
        if !past.iter().any(|l| l.digest == layout.digest) {
            past.push(layout.clone());
        }
        // The write region inside memory, checked here; the read region traps with kind bounds.
        let memory = memory_bytes(&given);
        let reads_at = global_at(&given, "reads_at");
        let writes_at = global_at(&given, "writes_at");
        let (Some(reads_at), Some(writes_at)) = (reads_at, writes_at) else {
            return Err(logic_refused(
                id,
                vec![refusal(
                    "region",
                    "reads_at and writes_at are immutable i32 globals holding an address".into(),
                    json!({}),
                )],
            ));
        };
        if u64::from(writes_at) + u64::from(layout.size("writes")) > memory {
            refused.push(refusal(
                "region",
                format!("the write region, {} bytes at {writes_at}, passes the end of memory at {memory}", layout.size("writes")),
                json!({"region": "writes"}),
            ));
        }
        let mut regions = vec![
            ("the read region", reads_at, layout.size("reads")),
            ("the write region", writes_at, layout.size("writes")),
        ];
        // The emit region: each kind's count and max_per_step rows, in declaration order.
        let emits_at = global_at(&given, "emits_at");
        if !d.emits.is_empty() {
            let size: u64 = d.emits.iter().map(|e| u64::from(e.size())).sum();
            match emits_at {
                None => refused.push(refusal(
                    "region",
                    "an item that emits exports emits_at, an immutable i32 global holding an address".into(),
                    json!({"field": "emits"}),
                )),
                Some(at) => {
                    let (start, end) = (u64::from(at), u64::from(at) + size);
                    if let Some(why) = clash(start, end, memory, &regions, &[]) {
                        refused.push(refusal(
                            "region",
                            format!("the emit region, {size} bytes at {at}, {why}"),
                            json!({"region": "emits"}),
                        ));
                    }
                    regions.push(("the emit region", at, size as u32));
                }
            }
        }
        // #194: the fire region, each input's count and fields, in declaration order.
        let fires_at = global_at(&given, "fires_at");
        let size = u64::from(super::fires::size(&d.fires));
        if size > 0 {
            match fires_at {
                None => refused.push(refusal(
                    "region",
                    "an item that fires exports fires_at, an immutable i32 global holding an address".into(),
                    json!({"field": "fires"}),
                )),
                Some(at) => {
                    if let Some(why) = clash(u64::from(at), u64::from(at) + size, memory, &regions, &[]) {
                        refused.push(refusal(
                            "region",
                            format!("the fire region, {size} bytes at {at}, {why}"),
                            json!({"region": "fires"}),
                        ));
                    }
                    regions.push(("the fire region", at, size as u32));
                }
            }
        }
        let services_at = global_at(&given, "services_at");
        let asked = crate::services::asked(&between, services, services_at, memory, &mut regions)
            .unwrap_or_else(|r| {
                refused.extend(r);
                Vec::new()
            });
        refused.extend(sync_refused);
        if !synced.is_empty() && d.parallel.is_some() {
            refused.push(refusal(
                "services",
                "an item whose step runs in blocks can't call an in-step service: its blocks' instances import nothing".into(),
                json!({"field": "parallel"}),
            ));
        }
        // The libraries' data, placed after the program's, must keep clear of its regions and its services' (#190).
        if let Some((start, end)) = lib_data {
            for (name, at, n) in &regions {
                if *at < end && u64::from(start) < u64::from(*at) + u64::from(*n) {
                    refused.push(refusal(
                        "links",
                        format!("the libraries' data, bytes {start} to {end}, overlaps {name}, {n} bytes at {at}"),
                        json!({"region": name}),
                    ));
                }
            }
        }
        let assets_at = global_at(&given, "assets_at");
        let mut assets = Vec::new();
        // #981: the lane graph `lanes` names, built from the piece's floor paths, is asset 0.
        let lanes = match &d.lanes {
            None => None,
            Some(l) => {
                let items = piece
                    .get("items")
                    .and_then(Value::as_object)
                    .ok_or_else(bad)?;
                let g = crate::lanes::build(l, items).map_err(|r| logic_refused(id, r))?;
                assets.push((rewrite::hash(&g.bytes), g.bytes.clone()));
                Some(std::sync::Arc::new(g))
            }
        };
        // #1255: the table `separation` declares, its movers and minima, is asset 0.
        let separation = match &d.separation {
            None => None,
            Some(v) => {
                let t = crate::separation::build(v).map_err(|r| logic_refused(id, r))?;
                assets.push((rewrite::hash(&t.bytes), t.bytes.clone()));
                Some(std::sync::Arc::new(t))
            }
        };
        let circuit = match &d.circuit {
            None => None,
            Some(v) => {
                let slot = |name: &str| {
                    layout
                        .entries
                        .iter()
                        .find(|e| e.region == "reads" && e.name == name && e.ty == "control")
                        .map(|e| e.offset)
                };
                let write = |name: &str| {
                    layout
                        .entries
                        .iter()
                        .find(|e| e.region == "writes" && e.name == name)
                        .map(|e| {
                            let size = if e.ty == "f64" { 8 } else { 4 };
                            (e.offset, writes_at + e.offset, e.ty.clone(), e.size / size)
                        })
                };
                let look = crate::circuit::Lookup {
                    slot: &slot,
                    write: &write,
                };
                let c = crate::circuit::build(v, circuit_major, &look)
                    .map_err(|r| logic_refused(id, r))?;
                assets.push((rewrite::hash(&c.bytes), c.bytes.clone()));
                Some(std::sync::Arc::new(c))
            }
        };
        let tiles = match &d.tiles {
            None => None,
            Some(v) => {
                let t = crate::tiles::build(v).map_err(|r| logic_refused(id, r))?;
                assets.push((rewrite::hash(&t.bytes), t.bytes.clone()));
                Some(std::sync::Arc::new(t))
            }
        };
        if let Some(v) = &d.race {
            let race = crate::race::build(v, piece, d.step).map_err(|r| logic_refused(id, r))?;
            assets.push((rewrite::hash(&race.bytes), race.bytes));
        }
        let roads = match &d.roads {
            None => None,
            Some(v) => {
                let r = crate::roads::of(v, piece, d.step, &asset, &layout)
                    .map_err(|r| logic_refused(id, r))?;
                assets.push((rewrite::hash(&r.bytes), r.bytes.clone()));
                Some(std::sync::Arc::new(r))
            }
        };
        for sha in &d.assets {
            assets.push((sha.clone(), asset(sha).ok_or_else(|| missing("data", sha))?));
        }
        if !assets.is_empty() {
            match assets_at {
                None => refused.push(refusal(
                    "region",
                    "an item with assets exports assets_at, an immutable i32 global holding an address".into(),
                    json!({"field": "assets"}),
                )),
                Some(at) => {
                    refused.extend(placed(&assets, at, memory, &regions, &data_segments(&given)));
                    let len: usize = assets.iter().map(|(_, b)| 4 + b.len()).sum();
                    regions.push(("the assets", at, len as u32));
                }
            }
        }
        let preview = d.preview.as_ref().map(|(reads, writes)| {
            let p = Preview::of(reads, writes, &controls, global_at(&given, "preview_at"));
            refused.extend(p.check(&given, memory, &regions));
            p
        });
        let segments = data_segments(&given);
        refused.extend(crate::mirrors::placed(
            &mut mirrors,
            &given,
            memory,
            &mut regions,
            &segments,
        ));
        match regions_digest(&given) {
            Err(e) => refused.push(refusal("regions_digest", e, json!({}))),
            Ok(Some(v)) if v != layout.digest => {
                refused.extend(stale(&layout, v, &history[id], planted))
            }
            Ok(_) => {}
        }
        let saves = match d
            .saves
            .as_ref()
            .map(|v| saves_of(v, &layout, memory, &asset, planted))
        {
            None => None,
            Some(Ok(s)) => Some(s),
            Some(Err(r)) => {
                refused.push(r);
                None
            }
        };
        // #211: the page region, after every other region, and init's pages.
        let pages = match &d.pages {
            None => None,
            Some(v) => match crate::pages::of(v, &given, memory, &regions, &segments, &asset) {
                Ok(p) => Some(p),
                Err(r) => {
                    refused.push(r);
                    None
                }
            },
        };
        let parallel =
            match d.parallel.as_ref().map(|v| {
                crate::world::step_blocks::of(v, &given, memory, d.fuel, planted.step_blocks)
            }) {
                None => None,
                Some(Ok(p)) => Some(p),
                Some(Err(r)) => {
                    refused.push(r);
                    None
                }
            };
        let carry = match d
            .carry
            .as_ref()
            .map(|v| crate::carry::carry_of(v, &layout, &d.writes))
        {
            None => None,
            Some(Ok(c)) => Some(c),
            Some(Err(r)) => {
                refused.push(r);
                None
            }
        };
        let profile = match d
            .profile
            .as_ref()
            .map(|v| crate::profile::profile_of(v, &layout, &d.writes, d.seats))
        {
            None => None,
            Some(Ok(p)) => Some(p),
            Some(Err(r)) => {
                refused.push(r);
                None
            }
        };
        if !refused.is_empty() {
            return Err(logic_refused(id, refused));
        }
        let content = {
            let mut b = hash.clone().into_bytes();
            b.push(0);
            b.extend(d.given.as_bytes());
            for (sha, _) in &assets {
                b.push(0);
                b.extend(sha.as_bytes());
            }
            format!("{:016x}", h64(&b))
        };
        items.push(Item {
            id: id.clone(),
            program: d.program.clone(),
            bytes,
            #[cfg(not(target_arch = "wasm32"))]
            compiled: Default::default(),
            check_only: false,
            hash,
            given,
            step: d.step,
            turn: d.turn,
            due: d.due.as_ref().map(|n| {
                layout
                    .entries
                    .iter()
                    .find(|e| e.region == "writes" && &e.name == n)
                    .expect("due names a write")
                    .offset
            }),
            reads: d
                .reads
                .iter()
                .cloned()
                .chain(d.settings.iter().map(|(n, _)| setting_read(n)))
                .collect(),
            settings: d.settings.clone(),
            writes: d.writes.clone(),
            layout,
            reads_at,
            writes_at,
            fuel: d.fuel,
            stack: d.stack,
            every: d.every,
            ring: d.ring,
            lines,
            content,
            assets,
            assets_at: assets_at.unwrap_or(0),
            libraries: std::mem::take(&mut libraries),
            functions: std::mem::take(&mut functions),
            linked,
            link_ns,
            fixtures: BTreeMap::new(),
            interfaces: BTreeMap::new(),
            saves,
            carry,
            carry_in: d.carry_in.clone(),
            profile,
            emits: d.emits.clone(),
            emits_at: emits_at.unwrap_or(0),
            fires: d.fires.clone(),
            fires_at: fires_at.unwrap_or(0),
            services: asked,
            synced,
            services_at: services_at.unwrap_or(0),
            mirrors,
            preview,
            pages,
            parallel,
            lanes,
            process: d.process.clone(),
            separation,
            circuit,
            tiles,
            roads,
            cells: Vec::new(),
        });
    }
    crate::pages::cells::attach(piece, &mut items, &asset)?;
    // A save holds every item at one instant, so a piece with saves steps at one rate.
    if items.iter().any(|i| i.saves.is_some()) && !items.windows(2).all(|w| w[0].step == w[1].step)
    {
        let id = items
            .iter()
            .find(|i| i.saves.is_some())
            .map_or("", |i| i.id.as_str());
        return Err(logic_refused(
            id,
            vec![refusal(
                "saves",
                "a piece with saves has every logic item at one step rate".into(),
                json!({"field": "saves"}),
            )],
        ));
    }
    let limits = piece
        .get("controls")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter_map(|(id, c)| {
            let choice = c.get("kind").and_then(Value::as_str) == Some("choice");
            let options = || deep_canvas::document::variants::option_names(piece, c);
            let limit = if choice {
                Limit::Choice(options())
            } else {
                Limit::of(c)?
            };
            Some((id.clone(), limit))
        })
        .collect();
    let rewind = match piece.get("rewind") {
        None | Some(Value::Null) => None,
        Some(r) => Some(rewind_of(r, &items)?),
    };
    let pictures = crate::pictures::pictures(piece, &templates, &items, asks).map_err(Refused)?;
    Ok(Piece {
        seed,
        class,
        controls,
        limits,
        sources,
        tour: piece.get("tour").cloned(),
        items,
        machine,
        document: hash(piece.to_string().as_bytes()),
        rewind,
        pictures,
    })
}

/// #860: a piece's rewind, checked: `stops` names an `i32` or `bool` array of
/// count 1 a logic item writes, `depth` is 1 to 512 stops, `seen` names an array a logic item
/// writes, and every logic item steps at one rate, since a rewind returns them all to one step.
fn rewind_of(r: &Value, items: &[Item]) -> Result<Rewind, Refused> {
    let bad = |what: String| {
        Refused(json!({"ok": false, "code": "bad_input", "what": format!("rewind: {what}")}))
    };
    let array = |field: &str| -> Result<(usize, &Write, u32, u32), Refused> {
        let path = r.get(field).and_then(Value::as_str).unwrap_or_default();
        let found = path.split_once('.').and_then(|(id, name)| {
            let i = items.iter().position(|x| x.id == id)?;
            let w = items[i].writes.iter().find(|w| w.name == name)?;
            let e = items[i].write(name)?;
            Some((i, w, e.offset, e.size))
        });
        found.ok_or_else(|| bad(format!("{field} names no array a logic item writes")))
    };
    let (item, w, at, size) = array("stops")?;
    if w.count != 1 || !matches!(w.ty, Ty::I32 | Ty::Bool) {
        return Err(bad("stops names an i32 or bool array of count 1".into()));
    }
    let depth = r
        .get("depth")
        .and_then(Value::as_u64)
        .filter(|d| (1..=512).contains(d))
        .ok_or_else(|| bad("depth is 1 to 512 stops".into()))?;
    let seen = match r.get("seen") {
        None | Some(Value::Null) => None,
        Some(_) => array("seen").map(|(i, _, at, size)| Some((i, at, size)))?,
    };
    if !items.windows(2).all(|w| w[0].step == w[1].step) {
        return Err(bad(
            "a piece with rewind has every logic item at one step rate".into(),
        ));
    }
    Ok(Rewind {
        item,
        stops: (at, size),
        depth: depth as u16,
        seen,
    })
}

pub(super) fn device_form(control: &Value) -> (u32, &'static str) {
    match control.get("class").and_then(Value::as_str) {
        Some("viewer") => (0, "viewer"),
        _ => (super::slot(256), "device"),
    }
}
