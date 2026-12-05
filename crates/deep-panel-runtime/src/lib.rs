pub mod rules;

use std::fmt;

#[repr(C)]
struct Guest {
    _private: [u8; 0],
}

extern "C" {
    fn guest_new() -> *mut Guest;
    fn guest_free(g: *mut Guest);
    fn guest_memory(g: *mut Guest, size: *mut u64) -> *mut u8;
    fn guest_in_at(g: *mut Guest) -> u32;
    fn guest_in_cap(g: *mut Guest) -> u32;
    fn guest_out_at(g: *mut Guest) -> u32;
    fn guest_set_fuel(g: *mut Guest, ticks: i64);
    fn guest_fuel_left(g: *mut Guest) -> i64;
    fn guest_load(g: *mut Guest, len: u32, heap: u32, out: *mut i32) -> i32;
    fn guest_render(g: *mut Guest, out: *mut i32) -> i32;
    fn guest_ask(g: *mut Guest, len: u32, out: *mut i32) -> i32;
}

pub const MAGIC: u32 = u32::from_le_bytes(*b"PTT1");

pub const KINDS: [&str; 13] = [
    "text",
    "div",
    "h_flex",
    "v_flex",
    "svg",
    "Button",
    "Input",
    "Label",
    "Badge",
    "Canvas",
    "Menu",
    "List",
    "DataTable",
];

pub const OPS: [&str; 88] = [
    "id",
    "size_full",
    "w",
    "h",
    "w_full",
    "h_full",
    "min_w",
    "min_h",
    "max_w",
    "max_h",
    "size",
    "p",
    "px",
    "py",
    "pt",
    "pb",
    "pl",
    "pr",
    "m",
    "mx",
    "my",
    "gap",
    "flex",
    "flex_1",
    "flex_col",
    "flex_row",
    "flex_wrap",
    "items_center",
    "items_start",
    "items_end",
    "justify_center",
    "justify_between",
    "justify_start",
    "justify_end",
    "absolute",
    "relative",
    "left",
    "top",
    "right",
    "bottom",
    "inset",
    "bg",
    "text_color",
    "border",
    "border_color",
    "rounded",
    "opacity",
    "text_sm",
    "text_xs",
    "text_lg",
    "text_size",
    "text_right",
    "text_center",
    "font_semibold",
    "font_bold",
    "overflow_hidden",
    "overflow_y_scroll",
    "accessibility_label",
    "role",
    "tab_stop",
    "tab_index",
    "track_focus",
    "on_click",
    "on_mouse_down",
    "on_mouse_up",
    "on_mouse_move",
    "on_key_down",
    "hover",
    "path",
    "secondary",
    "masked",
    "disabled",
    "count",
    "max",
    "dot",
    "color",
    "placeholder",
    "label",
    "selected",
    "rows",
    "column",
    "row_height",
    "flex_shrink_0",
    "input",
    "value",
    "items",
    "transition",
    "spring",
];

#[derive(Clone, Copy, Debug)]
pub struct Limits {
    pub fuel: i64,
    pub heap: u32,
}

impl Default for Limits {
    fn default() -> Self {
        Limits {
            fuel: 1_000,
            heap: 256 << 20,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Fault {
    Fuel,
    Heap(u32),
    Trap(&'static str),
    Threw(String),
    Tree(String),
    Start,
}

impl Fault {
    pub fn crashed(&self) -> bool {
        matches!(self, Fault::Fuel | Fault::Heap(_) | Fault::Trap(_))
    }
}

impl fmt::Display for Fault {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Fault::Fuel => write!(f, "the panel ran past its fuel and was stopped"),
            Fault::Heap(bytes) => write!(
                f,
                "the panel ran past its {} MiB heap and was stopped",
                bytes >> 20
            ),
            Fault::Trap(kind) => write!(f, "the panel's guest trapped: {kind}"),
            Fault::Threw(text) => write!(f, "the panel threw: {text}"),
            Fault::Tree(text) => write!(f, "the panel's tree is refused: {text}"),
            Fault::Start => write!(f, "the panel's guest could not start"),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Value {
    Number(f64),
    Text(String),
    Flag(bool),
    Handler(u32),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Node {
    pub kind: &'static str,
    pub ops: Vec<(&'static str, Value)>,
    pub children: Vec<Node>,
    pub text: Option<String>,
}

impl Node {
    pub fn count(&self) -> usize {
        1 + self.children.iter().map(Node::count).sum::<usize>()
    }

    pub fn op(&self, name: &str) -> Option<&Value> {
        self.ops
            .iter()
            .rev()
            .find(|(n, _)| *n == name)
            .map(|(_, v)| v)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Serial(pub u64);

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Move {
    Granted { handle: u32, serial: Serial },
    Refused { handle: u32 },
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Answer {
    pub value: serde_json::Value,
    pub effects: Vec<serde_json::Value>,
    pub notified: bool,
    pub moves: Vec<Move>,
    pub timers: bool,
}

pub struct Panel {
    guest: *mut Guest,
    limits: Limits,
    spent: Option<Serial>,
    calls: u64,
    pub bytes: Vec<u8>,
}

fn trap(code: i32) -> Fault {
    Fault::Trap(match code {
        1 => "out of bounds",
        2 => "integer overflow",
        3 => "divide by zero",
        4 => "invalid conversion",
        5 => "unreachable",
        6 => "bad indirect call",
        7 => "null reference",
        8 => "uncaught exception",
        9 => "unaligned access",
        10 => "call stack exhausted",
        _ => "unknown",
    })
}

impl Panel {
    pub fn load(source: &str, limits: Limits) -> Result<Panel, Fault> {
        Panel::load_files(
            "main.js",
            &[("main.js".to_owned(), source.to_owned())],
            limits,
        )
    }

    pub fn load_files(
        entry: &str,
        files: &[(String, String)],
        limits: Limits,
    ) -> Result<Panel, Fault> {
        let guest = unsafe { guest_new() };
        if guest.is_null() {
            return Err(Fault::Start);
        }
        let mut panel = Panel {
            guest,
            limits,
            spent: None,
            calls: 0,
            bytes: Vec::new(),
        };
        let mut package = Vec::new();
        let mut field = |bytes: &[u8]| {
            package.extend((bytes.len() as u32).to_le_bytes());
            package.extend(bytes);
        };
        field(entry.as_bytes());
        for (name, source) in files {
            field(name.as_bytes());
            field(source.as_bytes());
        }
        let cap = unsafe { guest_in_cap(guest) } as usize;
        if package.len() > cap {
            return Err(Fault::Threw(format!(
                "the panel's scripts are {} bytes, past the guest's {cap}",
                package.len()
            )));
        }
        let at = unsafe { guest_in_at(guest) } as usize;
        panel.memory()[at..at + package.len()].copy_from_slice(&package);
        let heap = limits.heap;
        panel.call(|g, out| unsafe { guest_load(g, package.len() as u32, heap, out) })?;
        Ok(panel)
    }

    fn memory(&mut self) -> &mut [u8] {
        let mut size = 0u64;
        let data = unsafe { guest_memory(self.guest, &mut size) };
        unsafe { std::slice::from_raw_parts_mut(data, size as usize) }
    }

    pub fn calls(&self) -> u64 {
        self.calls
    }

    fn call(&mut self, f: impl FnOnce(*mut Guest, *mut i32) -> i32) -> Result<usize, Fault> {
        self.calls += 1;
        unsafe { guest_set_fuel(self.guest, self.limits.fuel) };
        let mut out = 0i32;
        let code = f(self.guest, &mut out);
        if code != 0 {
            return Err(trap(code));
        }
        if out >= 0 {
            return Ok(out as usize);
        }
        if unsafe { guest_fuel_left(self.guest) } < 0 {
            return Err(Fault::Fuel);
        }
        let len = (-(out as i64) - 1) as usize;
        let at = unsafe { guest_out_at(self.guest) } as usize;
        let memory = self.memory();
        let text = memory
            .get(at..at + len)
            .map(|b| String::from_utf8_lossy(b).into_owned())
            .unwrap_or_default();
        if text == "InternalError: out of memory" {
            return Err(Fault::Heap(self.limits.heap));
        }
        Err(Fault::Threw(text))
    }

    fn out(&mut self, len: usize) -> &[u8] {
        let at = unsafe { guest_out_at(self.guest) } as usize;
        &self.memory()[at..at + len]
    }

    pub fn render(&mut self) -> Result<Node, Fault> {
        let len = self.call(|g, out| unsafe { guest_render(g, out) })?;
        let bytes = self.out(len).to_vec();
        let tree = decode(&bytes).map_err(Fault::Tree)?;
        self.bytes = bytes;
        Ok(tree)
    }

    pub fn ask(&mut self, asked: &serde_json::Value) -> Result<Answer, Fault> {
        self.answer(asked, None)
    }

    fn answer(
        &mut self,
        asked: &serde_json::Value,
        serial: Option<Serial>,
    ) -> Result<Answer, Fault> {
        let text = asked.to_string();
        let cap = unsafe { guest_in_cap(self.guest) } as usize;
        if text.len() > cap {
            return Err(Fault::Threw(format!(
                "an ask of {} bytes is past the guest's {cap}",
                text.len()
            )));
        }
        let at = unsafe { guest_in_at(self.guest) } as usize;
        self.memory()[at..at + text.len()].copy_from_slice(text.as_bytes());
        let len = self.call(|g, out| unsafe { guest_ask(g, text.len() as u32, out) })?;
        let mut told: serde_json::Value = serde_json::from_slice(self.out(len))
            .map_err(|error| Fault::Threw(format!("the guest's answer isn't JSON: {error}")))?;
        let fresh = serial.filter(|serial| self.spent.is_none_or(|spent| serial.0 > spent.0));
        let mut granted = fresh;
        let moves: Vec<Move> = told["focuses"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|handle| handle.as_u64())
            .map(|handle| match granted.take() {
                Some(serial) => Move::Granted {
                    handle: handle as u32,
                    serial,
                },
                None => Move::Refused {
                    handle: handle as u32,
                },
            })
            .collect();
        if granted.is_none() && fresh.is_some() {
            self.spent = fresh;
        }
        Ok(Answer {
            value: told["value"].take(),
            effects: told["effects"].as_array().cloned().unwrap_or_default(),
            notified: told["notified"] == true,
            moves,
            timers: told["timers"] == true,
        })
    }

    pub fn press(&mut self, handler: u32, serial: Serial) -> Result<Vec<Move>, Fault> {
        Ok(self
            .press_with(handler, serde_json::Value::Null, serial)?
            .moves)
    }

    pub fn press_with(
        &mut self,
        handler: u32,
        event: serde_json::Value,
        serial: Serial,
    ) -> Result<Answer, Fault> {
        self.answer(
            &serde_json::json!({ "press": handler, "event": event }),
            Some(serial),
        )
    }

    pub fn advance(&mut self, ms: f64) -> Result<Vec<Move>, Fault> {
        Ok(self.advance_with(ms)?.moves)
    }

    pub fn advance_with(&mut self, ms: f64) -> Result<Answer, Fault> {
        self.answer(&serde_json::json!({ "advance": ms }), None)
    }
}

impl Drop for Panel {
    fn drop(&mut self) {
        unsafe { guest_free(self.guest) };
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Rows {
    pub columns: Vec<String>,
    pub row_height: f64,
    pub height: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Window {
    pub first: usize,
    pub end: usize,
    pub top: f64,
}

impl Rows {
    pub fn of(node: &Node) -> Result<Option<Rows>, String> {
        let columns: Vec<String> = match node.kind {
            "List" => node
                .op("rows")
                .into_iter()
                .filter_map(|v| match v {
                    Value::Text(name) => Some(name.clone()),
                    _ => None,
                })
                .collect(),
            "DataTable" => node
                .ops
                .iter()
                .filter(|(name, _)| *name == "column")
                .filter_map(|(_, v)| match v {
                    Value::Text(name) => Some(name.clone()),
                    _ => None,
                })
                .collect(),
            _ => return Ok(None),
        };
        let number = |name| match node.op(name) {
            Some(Value::Number(n)) if n.is_finite() && *n > 0.0 => Some(*n),
            _ => None,
        };
        let id = match node.op("id") {
            Some(Value::Text(id)) => id.as_str(),
            _ => "",
        };
        if columns.is_empty() {
            return Err(format!("the {} {id} binds no data column", node.kind));
        }
        let row_height = number("row_height")
            .ok_or_else(|| format!("the {} {id} has no row_height", node.kind))?;
        let height = number("h").ok_or_else(|| format!("the {} {id} has no h", node.kind))?;
        Ok(Some(Rows {
            columns,
            row_height,
            height,
        }))
    }

    pub fn window(&self, count: usize, offset: f64) -> Window {
        let most = (count as f64 * self.row_height - self.height).max(0.0);
        let offset = offset.clamp(0.0, most);
        let first = ((offset / self.row_height).floor() as usize).min(count);
        let end = (((offset + self.height) / self.row_height).ceil() as usize).min(count);
        Window {
            first,
            end,
            top: first as f64 * self.row_height - offset,
        }
    }
}

pub fn find_rows(node: &Node) -> Option<&Node> {
    if matches!(node.kind, "List" | "DataTable") {
        return Some(node);
    }
    node.children.iter().find_map(find_rows)
}

struct Reader<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl Reader<'_> {
    fn take(&mut self, n: usize) -> Result<&[u8], String> {
        let end = self
            .at
            .checked_add(n)
            .filter(|e| *e <= self.bytes.len())
            .ok_or_else(|| format!("it ends inside a field at byte {}", self.at))?;
        let s = &self.bytes[self.at..end];
        self.at = end;
        Ok(s)
    }
    fn u8(&mut self) -> Result<u8, String> {
        Ok(self.take(1)?[0])
    }
    fn u16(&mut self) -> Result<u16, String> {
        let b = self.take(2)?;
        Ok(u16::from_le_bytes([b[0], b[1]]))
    }
    fn u32(&mut self) -> Result<u32, String> {
        let b = self.take(4)?;
        Ok(u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    }
    fn text(&mut self) -> Result<String, String> {
        let n = self.u32()? as usize;
        let at = self.at;
        String::from_utf8(self.take(n)?.to_vec())
            .map_err(|_| format!("the text at byte {at} isn't UTF-8"))
    }
}

pub fn decode(bytes: &[u8]) -> Result<Node, String> {
    let mut r = Reader { bytes, at: 0 };
    if r.u32()? != MAGIC {
        return Err("it doesn't start with panel.tree@1's PTT1".into());
    }
    let declared = r.u32()? as usize;
    let tree = node(&mut r, 0)?;
    if r.at != bytes.len() {
        return Err(format!("{} bytes follow the root", bytes.len() - r.at));
    }
    if tree.count() != declared {
        return Err(format!(
            "it declares {declared} nodes and holds {}",
            tree.count()
        ));
    }
    Ok(tree)
}

fn node(r: &mut Reader, depth: usize) -> Result<Node, String> {
    if depth > 64 {
        return Err("it nests past 64".into());
    }
    let at = r.at;
    let kind = *KINDS
        .get(r.u8()? as usize)
        .ok_or_else(|| format!("the node at byte {at} has no kind panel.tree@1 names"))?;
    if kind == "text" {
        return Ok(Node {
            kind,
            ops: Vec::new(),
            children: Vec::new(),
            text: Some(r.text()?),
        });
    }
    let mut ops = Vec::new();
    for _ in 0..r.u16()? {
        let at = r.at;
        let name = *OPS
            .get(r.u8()? as usize)
            .ok_or_else(|| format!("the op at byte {at} is none panel.tree@1 names"))?;
        let value = match r.u8()? {
            0 => Value::Number(f64::from_le_bytes(r.take(8)?.try_into().expect("8 bytes"))),
            1 => Value::Text(r.text()?),
            2 => Value::Flag(r.u8()? != 0),
            3 => Value::Handler(r.u32()?),
            t => return Err(format!("the value at byte {} has tag {t}", r.at - 1)),
        };
        ops.push((name, value));
    }
    let mut children = Vec::new();
    for _ in 0..r.u16()? {
        children.push(node(r, depth + 1)?);
    }
    Ok(Node {
        kind,
        ops,
        children,
        text: None,
    })
}
