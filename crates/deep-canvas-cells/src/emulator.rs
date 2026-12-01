//! A terminal emulator for the cell grid (canvas primitives: Cell grid `cells@1`): bytes in, a
//! grid of typed cells out, with the terminal's title, cwd, progress and bells from its escapes.
//! It keeps scrollback, the alternate screen and the modes a program asks for (bracketed paste,
//! application cursor keys, focus events, the mouse, the progressive keyboard protocol's flags).
//! It answers the queries a program waits on (device attributes, cursor position, mode reports,
//! keyboard flags, the default colors, program status) into [`Terminal::replies`], in the order
//! they arrive, for its host to send to the program; it keeps each program-status report (OSC
//! 7501) in [`Terminal::statuses`], a reading only. The clipboard escape (OSC 52) is read but
//! never answered: a write is shown, a read is refused and counted, so no byte of the clipboard
//! ever reaches the program; only a planted twin answers it.
//!
//! Pure and deterministic: no I/O, no clock.

use std::collections::{BTreeMap, BTreeSet, VecDeque};

use unicode_width::{UnicodeWidthChar, UnicodeWidthStr};

const SCROLLBACK_BYTES: usize = 4 << 20;
const KEPT_ROW_OVERHEAD: usize = 32;
const PARAMETERS: usize = 32;
const CONTROL_BYTES: usize = 4096;
const COMMAND_BYTES: usize = 65_536;
const SCROLLS_A_PATCH: usize = 8;

/// The attribute names a frame lists, in bit order (Cell grid: `attrs: [name]`).
pub const ATTRS: [&str; 6] = ["bold", "italic", "underline", "inverse", "dim", "strike"];
const BOLD: u16 = 1;
const ITALIC: u16 = 2;
const UNDERLINE: u16 = 4;
const INVERSE: u16 = 8;
const DIM: u16 = 16;
const STRIKE: u16 = 32;

/// A cell's color: the palette's default, one of its 16 ANSI roles (or the 256-color cube), or a
/// truecolor value.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Color {
    Default,
    Indexed(u8),
    Rgb([u8; 3]),
}

/// A cell's grapheme: none (a blank cell), one code point, or a cluster of several.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum G {
    Empty,
    One(char),
    Many(Box<str>),
}

impl G {
    pub fn is_empty(&self) -> bool {
        *self == G::Empty
    }

    /// The grapheme's text, `""` for a blank cell.
    pub fn text(&self) -> String {
        let mut s = String::new();
        self.push_to(&mut s);
        s
    }

    fn push_to(&self, s: &mut String) {
        match self {
            G::Empty => {}
            G::One(c) => s.push(*c),
            G::Many(t) => s.push_str(t),
        }
    }

    fn ends_with_zwj(&self) -> bool {
        match self {
            G::Empty => false,
            G::One(c) => *c == '\u{200d}',
            G::Many(t) => t.ends_with('\u{200d}'),
        }
    }

    fn extend(&mut self, c: char) {
        let mut t = self.text();
        t.push(c);
        *self = G::Many(t.into_boxed_str());
    }
}

/// One cell: its grapheme, colors, attribute bits and link ID (0 for none).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Cell {
    pub g: G,
    pub fg: Color,
    pub bg: Color,
    pub attrs: u16,
    pub link: u32,
    pub w: u8,
}

impl Cell {
    fn blank(pen: &Pen) -> Cell {
        Cell {
            g: G::Empty,
            fg: Color::Default,
            bg: pen.bg,
            attrs: 0,
            link: 0,
            w: 1,
        }
    }

    fn continues(pen: &Pen) -> Cell {
        Cell {
            g: G::Empty,
            fg: pen.fg,
            bg: pen.bg,
            attrs: pen.attrs,
            link: pen.link,
            w: 0,
        }
    }

    fn pen(&self) -> Pen {
        Pen {
            fg: self.fg,
            bg: self.bg,
            attrs: self.attrs,
            link: 0,
        }
    }
}

pub fn glyphs(row: &[Cell]) -> Vec<(usize, String)> {
    row.iter()
        .enumerate()
        .filter(|(_, c)| c.w != 0 && !c.g.is_empty() && c.g != G::One(' '))
        .map(|(x, c)| (x, c.g.text()))
        .collect()
}

pub fn pieces(glyphs: &[(usize, String)]) -> Vec<(usize, String)> {
    let mut out: Vec<(usize, String)> = Vec::new();
    for (col, g) in glyphs {
        match out.last_mut() {
            Some((from, text)) if g.len() == 1 && text.is_ascii() && *from + text.len() <= *col => {
                while *from + text.len() < *col {
                    text.push(' ');
                }
                text.push_str(g);
            }
            _ => out.push((*col, g.clone())),
        }
    }
    out
}

fn mend_row(row: &mut [Cell], pen: &Pen) {
    for x in 0..row.len() {
        let orphan = match row[x].w {
            2 => row.get(x + 1).is_none_or(|next| next.w != 0),
            0 => x == 0 || row[x - 1].w != 2,
            _ => false,
        };
        if orphan {
            row[x] = Cell::blank(pen);
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Pen {
    fg: Color,
    bg: Color,
    attrs: u16,
    link: u32,
}

impl Default for Pen {
    fn default() -> Pen {
        Pen {
            fg: Color::Default,
            bg: Color::Default,
            attrs: 0,
            link: 0,
        }
    }
}

/// The cursor's shape (DECSCUSR).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Shape {
    Block,
    Bar,
    Underline,
}

impl Shape {
    pub fn name(self) -> &'static str {
        match self {
            Shape::Block => "block",
            Shape::Bar => "bar",
            Shape::Underline => "underline",
        }
    }
}

/// The modes a program asked for (Cell grid: `modes`).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Modes {
    pub alt_screen: bool,
    pub bracketed_paste: bool,
    pub app_cursor: bool,
    pub focus_events: bool,
    /// Mouse tracking asked for (1000, 1002 or 1003).
    pub mouse: bool,
    /// SGR mouse encoding (1006).
    pub sgr: bool,
}

impl Modes {
    /// `none | x10 | sgr`.
    pub fn mouse_name(&self) -> &'static str {
        match (self.mouse, self.sgr) {
            (false, _) => "none",
            (true, false) => "x10",
            (true, true) => "sgr",
        }
    }
}

/// What a press (`down`) or release of the primary button on cell `(x, y)` (from 0) reports to a program whose mouse
/// encoding is `mouse` (`none | x10 | sgr`, as [`Modes::mouse_name`] names it): SGR's `ESC[<0;x;yM` or `…m`, X10's
/// `ESC[M` with the button and each coordinate plus 32, cells counted from 1; nothing for `none`.
pub fn mouse_report(mouse: &str, (x, y): (u16, u16), down: bool) -> Vec<u8> {
    let (x, y) = (u32::from(x) + 1, u32::from(y) + 1);
    match mouse {
        "sgr" => format!("\x1b[<0;{x};{y}{}", if down { 'M' } else { 'm' }).into_bytes(),
        "x10" => {
            let b = if down { 32u8 } else { 35 };
            let at = |v: u32| (32 + v).min(255) as u8;
            vec![0x1b, b'[', b'M', b, at(x), at(y)]
        }
        _ => Vec::new(),
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Scroll {
    pub top: u16,
    pub bottom: u16,
    pub n: i32,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Changes {
    pub scrolls: Vec<Scroll>,
    pub rows: Vec<u16>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Buffer {
    pub cap: usize,
    pub peak: usize,
    pub dropped: u64,
}

impl Buffer {
    fn of(cap: usize) -> Buffer {
        Buffer {
            cap,
            peak: 0,
            dropped: 0,
        }
    }

    fn admits(&mut self, held: usize) -> bool {
        if held < self.cap {
            self.peak = self.peak.max(held + 1);
            true
        } else {
            self.dropped += 1;
            false
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Parser {
    pub params: Buffer,
    pub control: Buffer,
    pub osc: Buffer,
}

#[derive(Clone, Debug)]
struct KeptRow(Box<[u8]>);

fn push_color(out: &mut Vec<u8>, color: Color) {
    match color {
        Color::Default => out.push(0),
        Color::Indexed(i) => out.extend_from_slice(&[1, i]),
        Color::Rgb([r, g, b]) => out.extend_from_slice(&[2, r, g, b]),
    }
}

impl KeptRow {
    fn of(row: &[Cell]) -> KeptRow {
        let plain = Pen::default();
        let end = row
            .iter()
            .rposition(|c| !c.g.is_empty() || c.w == 0 || c.pen() != plain)
            .map_or(0, |last| last + 1);
        let mut text = String::with_capacity(end);
        for c in row[..end].iter().filter(|c| c.w != 0) {
            match &c.g {
                G::Empty => text.push(' '),
                g => g.push_to(&mut text),
            }
        }
        let text = &text.as_bytes()[..text.len().min(usize::from(u16::MAX))];
        let mut out = Vec::with_capacity(2 + text.len());
        out.extend_from_slice(&(text.len() as u16).to_le_bytes());
        out.extend_from_slice(text);
        if row[..end].iter().any(|c| c.pen() != plain) {
            let mut x = 0;
            while x < end {
                let pen = row[x].pen();
                let run = row[x..end].iter().take_while(|c| c.pen() == pen).count();
                out.extend_from_slice(&(run as u16).to_le_bytes());
                out.push(pen.attrs as u8);
                push_color(&mut out, pen.fg);
                push_color(&mut out, pen.bg);
                x += run;
            }
        }
        KeptRow(out.into_boxed_slice())
    }

    fn text(&self) -> String {
        let len = usize::from(u16::from_le_bytes([self.0[0], self.0[1]]));
        let text = String::from_utf8_lossy(&self.0[2..2 + len]);
        text.trim_end_matches(' ').to_string()
    }

    fn cost(&self) -> usize {
        self.0.len() + KEPT_ROW_OVERHEAD
    }
}

/// A screen: rows of cells and the cursor.
#[derive(Clone, Debug)]
struct Screen {
    rows: Vec<Vec<Cell>>,
    /// #1498: whether each row ran on into the next by a wrap, not a line end: a selection copies
    /// such a row and the next as one line.
    wrapped: Vec<bool>,
    x: u16,
    y: u16,
    /// A write at the last column wraps before the next character (DECAWM's pending wrap).
    pending_wrap: bool,
    top: u16,
    bottom: u16,
}

impl Screen {
    fn new(cols: u16, rows: u16, pen: &Pen) -> Screen {
        Screen {
            rows: (0..rows)
                .map(|_| vec![Cell::blank(pen); usize::from(cols)])
                .collect(),
            wrapped: vec![false; usize::from(rows)],
            x: 0,
            y: 0,
            pending_wrap: false,
            top: 0,
            bottom: rows - 1,
        }
    }
}

/// The parser's state between bytes, so an escape split across writes reads as one.
#[derive(Clone, Debug, PartialEq, Eq)]
enum State {
    Ground,
    Escape,
    /// `ESC` then an intermediate such as `(`, `)` or `#`: the next byte ends it.
    EscapeIntermediate,
    Csi,
    /// An OSC string, a DCS, APC, PM or SOS string: read until its terminator.
    Osc,
    Ignore,
    /// `ESC` inside a string: `\` ends it (ST).
    StringEscape {
        osc: bool,
    },
}

/// What the emulator saw that the host, not the grid, acts on.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Clipboard {
    /// The texts a program wrote to the clipboard (OSC 52 with data): shown, never written.
    pub writes: Vec<String>,
    /// The clipboard reads a program asked for (OSC 52 with `?`): each refused and unanswered.
    pub reads_refused: u32,
}

/// The terminal: its grid, scrollback, modes and what its escapes said.
pub struct Terminal {
    cols: u16,
    rows: u16,
    main: Screen,
    alt: Option<Screen>,
    history: VecDeque<KeptRow>,
    history_cap: usize,
    history_bytes: usize,
    held: Option<Screen>,
    updates_opened: u64,
    osc_lead: Option<bool>,
    scrolls: Vec<Scroll>,
    next_link: u32,
    sweep_links_at: usize,
    pub parser: Parser,
    pub one_cell_wide: bool,
    /// Rows dropped from the front of `history` once it was full.
    history_dropped: u64,
    pen: Pen,
    saved: Option<(u16, u16, Pen)>,
    pub shape: Shape,
    pub blink: bool,
    pub visible: bool,
    pub modes: Modes,
    pub title: Option<String>,
    pub cwd: Option<String>,
    pub progress: Option<f64>,
    pub bell: u32,
    pub clipboard: Clipboard,
    /// Link ID → URL; a cell's `link` names one.
    pub links: BTreeMap<u32, String>,
    state: State,
    params: Vec<u8>,
    /// The numbers of the sequence being acted on, a buffer kept between sequences (#2660).
    numbers: Vec<u16>,
    osc: Vec<u8>,
    /// A UTF-8 sequence being read.
    utf8: Vec<u8>,
    /// Whether a feed changed each screen row since the last [`Terminal::take_changes`].
    dirty: Vec<bool>,
    /// Every OSC 52 read, with the terminator that ended it (`bel`, `st` or `c1`), for a
    /// planted host to answer; the real host never does.
    pub queries: Vec<(Vec<u8>, &'static str)>,
    /// The answers owed to the program, in the order its queries came, for the host to send.
    pub replies: Vec<u8>,
    /// The program-status reports (OSC 7501) the program sent: `state[;text]`, each a reading.
    pub statuses: Vec<String>,
    /// The default foreground and background the grid is drawn with, which OSC 10 and 11 answer.
    pub colors: [[u8; 3]; 2],
    /// The progressive keyboard protocol's flags the program pushed, a stack per screen.
    flags: [Vec<u8>; 2],
}

/// Each `;` or `:` separated number of a control sequence's parameter bytes, its intermediates
/// left out, as `str::parse::<u16>` reads it, 0 where it doesn't parse: an empty part, a part
/// with another byte, or one past `u16::MAX`. Written into `out`, a buffer kept between sequences
/// (#2660).
fn numbers(body: &[u8], out: &mut Vec<u16>, held: &mut Buffer) {
    out.clear();
    let mut push = |v: u16| {
        if held.admits(out.len()) {
            out.push(v);
        }
    };
    // The part read so far, `None` while empty; and whether it can't parse.
    let (mut part, mut failed) = (None::<u32>, false);
    for &b in body.iter().filter(|b| !(0x20..=0x2f).contains(*b)) {
        match b {
            b';' | b':' => {
                push(part.filter(|_| !failed).map_or(0, |v| v as u16));
                (part, failed) = (None, false);
            }
            b'0'..=b'9' if !failed => {
                let v = part.unwrap_or(0) * 10 + u32::from(b - b'0');
                failed = v > u32::from(u16::MAX);
                part = Some(v);
            }
            b'0'..=b'9' => {}
            _ => failed = true,
        }
    }
    push(part.filter(|_| !failed).map_or(0, |v| v as u16));
}

impl Terminal {
    pub fn new(cols: u16, rows: u16, history_cap: usize) -> Terminal {
        let pen = Pen::default();
        Terminal {
            cols: cols.max(1),
            rows: rows.max(1),
            main: Screen::new(cols.max(1), rows.max(1), &pen),
            alt: None,
            history: VecDeque::new(),
            history_cap,
            history_bytes: 0,
            held: None,
            updates_opened: 0,
            osc_lead: None,
            scrolls: Vec::new(),
            next_link: 1,
            sweep_links_at: 64,
            parser: Parser {
                params: Buffer::of(PARAMETERS),
                control: Buffer::of(CONTROL_BYTES),
                osc: Buffer::of(COMMAND_BYTES),
            },
            one_cell_wide: false,
            history_dropped: 0,
            pen,
            saved: None,
            shape: Shape::Block,
            blink: true,
            visible: true,
            modes: Modes::default(),
            title: None,
            cwd: None,
            progress: None,
            bell: 0,
            clipboard: Clipboard::default(),
            links: BTreeMap::new(),
            state: State::Ground,
            params: Vec::new(),
            numbers: Vec::new(),
            osc: Vec::new(),
            utf8: Vec::new(),
            dirty: vec![false; usize::from(rows.max(1))],
            queries: Vec::new(),
            replies: Vec::new(),
            statuses: Vec::new(),
            colors: [[0xff; 3], [0; 3]],
            flags: [Vec::new(), Vec::new()],
        }
    }

    /// The keyboard protocol's flags in force: the top of the current screen's stack, 0 for none.
    pub fn keyboard_flags(&self) -> u8 {
        let stack = &self.flags[usize::from(self.alt.is_some())];
        stack.last().copied().unwrap_or(0)
    }

    fn flags_mut(&mut self) -> &mut Vec<u8> {
        &mut self.flags[usize::from(self.alt.is_some())]
    }

    /// Resets every mode a program can set, as when it exits: back on the main screen, the
    /// cursor shown, no keyboard flags, paste, mouse, focus or application-cursor mode.
    pub fn reset_modes(&mut self) {
        if self.alt.is_some() {
            self.private_mode(1049, false);
        }
        self.modes = Modes::default();
        self.flags = [Vec::new(), Vec::new()];
        self.visible = true;
        self.held = None;
        (self.main.top, self.main.bottom) = (0, self.rows - 1);
    }

    /// DECRQM's answer for private mode `m`: 1 set, 2 reset, 0 not known.
    fn mode_state(&self, m: u16) -> u8 {
        let on = match m {
            1 => self.modes.app_cursor,
            25 => self.visible,
            1000 | 1002 | 1003 => self.modes.mouse,
            1006 => self.modes.sgr,
            1004 => self.modes.focus_events,
            2004 => self.modes.bracketed_paste,
            47 | 1047 | 1049 => self.alt.is_some(),
            2026 => self.held.is_some(),
            _ => return 0,
        };
        if on {
            1
        } else {
            2
        }
    }

    pub fn cols(&self) -> u16 {
        self.cols
    }

    pub fn rows(&self) -> u16 {
        self.rows
    }

    /// The rows that left the top and are still kept.
    pub fn history_len(&self) -> usize {
        self.history.len()
    }

    /// The rows dropped from the front of a full history.
    pub fn history_dropped(&self) -> u64 {
        self.history_dropped
    }

    fn screen(&self) -> &Screen {
        self.alt.as_ref().unwrap_or(&self.main)
    }

    fn screen_mut(&mut self) -> &mut Screen {
        self.alt.as_mut().unwrap_or(&mut self.main)
    }

    fn shown(&self) -> &Screen {
        self.held.as_ref().unwrap_or(self.screen())
    }

    pub fn update_open(&self) -> Option<u64> {
        self.held.as_ref().map(|_| self.updates_opened)
    }

    pub fn close_update(&mut self) {
        self.held = None;
    }

    /// The cursor's place on the screen.
    pub fn cursor(&self) -> (u16, u16) {
        let s = self.shown();
        (s.x.min(self.cols - 1), s.y)
    }

    /// The screen's row `y`.
    pub fn row(&self, y: u16) -> &[Cell] {
        &self.shown().rows[usize::from(y)]
    }

    /// #1498: whether the screen's row `y` ran on into the next by a wrap.
    pub fn wrapped(&self, y: u16) -> bool {
        self.shown().wrapped[usize::from(y)]
    }

    /// History row `i`'s text, oldest first, right-trimmed.
    pub fn history_text(&self, i: usize) -> String {
        self.history[i].text()
    }

    pub fn find(&self, text: &str) -> Vec<(u16, u16, u16)> {
        let mut found = Vec::new();
        if text.is_empty() {
            return found;
        }
        for y in 0..self.rows {
            let mut line = String::new();
            let mut starts = Vec::new();
            for (x, c) in self.row(y).iter().enumerate().filter(|(_, c)| c.w != 0) {
                starts.push((line.len(), x as u16));
                match &c.g {
                    G::Empty => line.push(' '),
                    g => g.push_to(&mut line),
                }
            }
            starts.push((line.len(), self.cols));
            let column = |at: usize| starts.iter().find(|(byte, _)| *byte == at).map(|(_, x)| *x);
            for (at, hit) in line.match_indices(text) {
                if let (Some(from), Some(to)) = (column(at), column(at + hit.len())) {
                    found.push((from, y, to - from));
                }
            }
        }
        found
    }

    /// A row's text, right-trimmed: each cell's grapheme, a blank one a space.
    pub fn text_of(row: &[Cell]) -> String {
        let mut s = String::with_capacity(row.len());
        for c in row.iter().filter(|c| c.w != 0) {
            match &c.g {
                G::Empty => s.push(' '),
                g => g.push_to(&mut s),
            }
        }
        s.truncate(s.trim_end_matches(' ').len());
        s
    }

    /// #1498: what a selection of the screen's cells copies, from cell `from` to cell `to`, each `(x, y)`, in either
    /// order, both included (Cell grid: selection by cell). Each cell gives its grapheme, a blank one a space; a row that
    /// ran on into the next by a wrap joins it as one line, any other ends its line, and a line's trailing blanks are
    /// dropped.
    pub fn copy(&self, from: (u16, u16), to: (u16, u16)) -> String {
        let key = |(x, y): (u16, u16)| (y.min(self.rows - 1), x.min(self.cols - 1));
        let (start, end) = (key(from).min(key(to)), key(from).max(key(to)));
        let mut out = String::new();
        let mut line = String::new();
        for y in start.0..=end.0 {
            let row = self.row(y);
            let first = if y == start.0 { start.1 } else { 0 };
            let first = first - u16::from(row[usize::from(first)].w == 0 && first > 0);
            let last = if y == end.0 { end.1 } else { self.cols - 1 };
            for c in row[usize::from(first)..=usize::from(last)]
                .iter()
                .filter(|c| c.w != 0)
            {
                match &c.g {
                    G::Empty => line.push(' '),
                    g => g.push_to(&mut line),
                }
            }
            if y < end.0 && self.wrapped(y) {
                if row[row.len() - 1].g.is_empty() && self.row(y + 1)[0].w == 2 {
                    line.pop();
                }
                continue;
            }
            out.push_str(line.trim_end_matches(' '));
            line.clear();
            if y < end.0 {
                out.push('\n');
            }
        }
        out
    }

    /// #1498: the cells a double press on cell `(x, y)` selects: the run of cells around it on its row that are all
    /// blank or all not, as `(from, to)`, both included.
    pub fn word(&self, (x, y): (u16, u16)) -> ((u16, u16), (u16, u16)) {
        let (x, y) = (x.min(self.cols - 1), y.min(self.rows - 1));
        let row = self.row(y);
        let blank = |i: u16| {
            let c = &row[usize::from(i)];
            c.w != 0 && (c.g.is_empty() || c.g == G::One(' '))
        };
        let kind = blank(x);
        let from = (0..=x)
            .rev()
            .take_while(|i| blank(*i) == kind)
            .last()
            .unwrap_or(x);
        let to = (x..self.cols)
            .take_while(|i| blank(*i) == kind)
            .last()
            .unwrap_or(x);
        ((from, y), (to, y))
    }

    /// #1498: the cells a triple press on row `y` selects: its whole line, from the first row a wrap ran on into it
    /// through the last row it runs on into.
    pub fn line(&self, y: u16) -> ((u16, u16), (u16, u16)) {
        let y = y.min(self.rows - 1);
        let mut first = y;
        while first > 0 && self.wrapped(first - 1) {
            first -= 1;
        }
        let mut last = y;
        while last + 1 < self.rows && self.wrapped(last) {
            last += 1;
        }
        ((0, first), (self.cols - 1, last))
    }

    pub fn take_changes(&mut self) -> Changes {
        if self.held.is_some() {
            return Changes::default();
        }
        let rows = (0..self.rows)
            .filter(|y| self.dirty[usize::from(*y)])
            .collect();
        self.dirty.fill(false);
        Changes {
            scrolls: std::mem::take(&mut self.scrolls),
            rows,
        }
    }

    fn all_changed(&mut self) {
        self.dirty.fill(true);
        self.scrolls.clear();
    }

    fn scrolled(&mut self, top: u16, bottom: u16, n: i32) {
        let height = i32::from(bottom - top) + 1;
        let merged = match self.scrolls.last_mut() {
            Some(last) if last.top == top && last.bottom == bottom && (last.n > 0) == (n > 0) => {
                last.n += n;
                last.n
            }
            _ => {
                self.scrolls.push(Scroll { top, bottom, n });
                n
            }
        };
        if merged.abs() >= height {
            self.scrolls.pop();
            self.dirty[usize::from(top)..=usize::from(bottom)].fill(true);
        }
        if self.scrolls.len() > SCROLLS_A_PATCH {
            self.all_changed();
        }
    }

    fn scroll_rows(&mut self, top: u16, bottom: u16, n: i32, keep: bool) {
        let (from, to) = (usize::from(top), usize::from(bottom));
        let by = (n.unsigned_abs() as usize).min(to - from + 1);
        if by == 0 {
            return;
        }
        let pen = self.pen;
        let cols = usize::from(self.cols);
        let keep = keep && n > 0 && top == 0 && self.alt.is_none() && self.history_cap > 0;
        if keep {
            for y in 0..by {
                let kept = KeptRow::of(&self.main.rows[y]);
                self.history_bytes += kept.cost();
                self.history.push_back(kept);
            }
            while self.history.len() > self.history_cap || self.history_bytes > SCROLLBACK_BYTES {
                let Some(dropped) = self.history.pop_front() else { break };
                self.history_bytes -= dropped.cost();
                self.history_dropped += 1;
            }
        }
        let s = self.alt.as_mut().unwrap_or(&mut self.main);
        let vacated = if n > 0 {
            s.rows[from..=to].rotate_left(by);
            s.wrapped[from..=to].rotate_left(by);
            self.dirty[from..=to].rotate_left(by);
            to + 1 - by..to + 1
        } else {
            s.rows[from..=to].rotate_right(by);
            s.wrapped[from..=to].rotate_right(by);
            self.dirty[from..=to].rotate_right(by);
            from..from + by
        };
        for y in vacated {
            s.rows[y].clear();
            s.rows[y].resize(cols, Cell::blank(&pen));
            s.wrapped[y] = false;
            self.dirty[y] = pen.bg != Color::Default;
        }
        self.scrolled(top, bottom, if n > 0 { by as i32 } else { -(by as i32) });
    }

    fn sweep_links(&mut self) {
        let mut used: BTreeSet<u32> = [self.pen.link].into();
        used.extend(self.saved.iter().map(|(_, _, pen)| pen.link));
        let screens = [Some(&self.main), self.alt.as_ref(), self.held.as_ref()];
        for screen in screens.into_iter().flatten() {
            used.extend(screen.rows.iter().flatten().map(|c| c.link));
        }
        self.links.retain(|id, _| used.contains(id));
        self.sweep_links_at = (2 * self.links.len()).max(64);
    }

    /// Resizes the grid to `cols` × `rows`: rows are kept from the top, cut or padded.
    pub fn resize(&mut self, cols: u16, rows: u16) {
        let (cols, rows) = (cols.max(1), rows.max(1));
        let pen = self.pen;
        for s in [Some(&mut self.main), self.alt.as_mut(), self.held.as_mut()].into_iter().flatten() {
            s.rows.resize_with(usize::from(rows), || {
                vec![Cell::blank(&pen); usize::from(cols)]
            });
            s.wrapped.resize(usize::from(rows), false);
            for r in &mut s.rows {
                r.resize(usize::from(cols), Cell::blank(&pen));
                mend_row(r, &pen);
            }
            s.x = s.x.min(cols - 1);
            s.y = s.y.min(rows - 1);
            (s.top, s.bottom) = (0, rows - 1);
        }
        if let Some((x, y, _)) = &mut self.saved {
            *x = (*x).min(cols - 1);
            *y = (*y).min(rows - 1);
        }
        self.dirty.resize(usize::from(rows), false);
        self.cols = cols;
        self.rows = rows;
        self.all_changed();
    }

    /// Feeds the program's output.
    pub fn feed(&mut self, bytes: &[u8]) {
        for &b in bytes {
            self.byte(b);
        }
        if !self.links.is_empty() {
            self.sweep_links();
        }
    }

    fn byte(&mut self, b: u8) {
        match self.state.clone() {
            State::Ground => self.ground(b),
            State::Escape => self.escape(b),
            State::EscapeIntermediate => self.state = State::Ground,
            State::Csi => match b {
                0x20..=0x3f => {
                    if self.parser.control.admits(self.params.len()) {
                        self.params.push(b);
                    }
                }
                0x40..=0x7e => {
                    let mut params = std::mem::take(&mut self.params);
                    self.state = State::Ground;
                    self.csi(&params, b);
                    // The buffer goes back for the next sequence (#2660).
                    params.clear();
                    self.params = params;
                }
                0x1b => self.state = State::Escape,
                0x18 | 0x1a => self.state = State::Ground,
                _ => {}
            },
            State::Osc | State::Ignore => {
                let osc = self.state == State::Osc;
                match b {
                    0x07 if osc => self.end_string("bel"),
                    0x1b => self.state = State::StringEscape { osc },
                    0x18 | 0x1a => {
                        self.osc.clear();
                        self.state = State::Ground;
                    }
                    _ if osc => self.osc_byte(b),
                    _ => {}
                }
            }
            State::StringEscape { osc } => {
                if b == b'\\' {
                    if osc {
                        self.end_string("st");
                    } else {
                        self.state = State::Ground;
                    }
                } else {
                    // An ESC that isn't ST abandons the string and starts an escape.
                    self.osc.clear();
                    self.state = State::Escape;
                    self.escape(b);
                }
            }
        }
    }

    /// A byte of an OSC string: UTF-8 C1 ST (`C2 9C`) ends it, as the 8-bit ST does.
    fn osc_byte(&mut self, b: u8) {
        let lead = self.osc_lead.take();
        if let (0x9c, Some(kept)) = (b, lead) {
            if kept {
                self.osc.pop();
            }
            self.end_string("c1");
            return;
        }
        let kept = self.parser.osc.admits(self.osc.len());
        if kept {
            self.osc.push(b);
        }
        if b == 0xc2 {
            self.osc_lead = Some(kept);
        }
    }

    fn ground(&mut self, b: u8) {
        if !self.utf8.is_empty() || b >= 0x80 {
            self.utf8_byte(b);
            return;
        }
        match b {
            0x1b => self.state = State::Escape,
            0x07 => self.bell = self.bell.saturating_add(1),
            0x08 => {
                let s = self.screen_mut();
                s.x = s.x.saturating_sub(1);
                s.pending_wrap = false;
            }
            0x09 => {
                let cols = self.cols;
                let s = self.screen_mut();
                s.x = ((s.x / 8 + 1) * 8).min(cols - 1);
            }
            0x0a..=0x0c => self.linefeed(),
            0x0d => {
                let s = self.screen_mut();
                s.x = 0;
                s.pending_wrap = false;
            }
            0x20..=0x7e => self.put(G::One(char::from(b)), 1),
            _ => {}
        }
    }

    /// A byte of a UTF-8 sequence; a C1 control (`C2 80` to `C2 9F`) is read as that control.
    fn utf8_byte(&mut self, b: u8) {
        if self.utf8.is_empty() {
            if !(0xc0..=0xf4).contains(&b) {
                return;
            }
            self.utf8.push(b);
            return;
        }
        if b & 0xc0 != 0x80 {
            self.utf8.clear();
            self.ground(b);
            return;
        }
        self.utf8.push(b);
        let need = match self.utf8[0] {
            0xc0..=0xdf => 2,
            0xe0..=0xef => 3,
            _ => 4,
        };
        if self.utf8.len() < need {
            return;
        }
        let seq = std::mem::take(&mut self.utf8);
        let Ok(s) = std::str::from_utf8(&seq) else {
            return;
        };
        let Some(c) = s.chars().next() else { return };
        match u32::from(c) {
            // C1 controls, as their 7-bit forms.
            0x9b => {
                self.params.clear();
                self.state = State::Csi;
            }
            0x9d => {
                self.osc.clear();
                self.state = State::Osc;
            }
            0x90 | 0x98 | 0x9e | 0x9f => self.state = State::Ignore,
            0x80..=0x9f => {}
            _ => self.put_char(c),
        }
    }

    fn escape(&mut self, b: u8) {
        self.state = State::Ground;
        match b {
            b'[' => {
                self.params.clear();
                self.state = State::Csi;
            }
            b']' => {
                self.osc.clear();
                self.osc_lead = None;
                self.state = State::Osc;
            }
            b'P' | b'X' | b'^' | b'_' => self.state = State::Ignore,
            b'(' | b')' | b'*' | b'+' | b'#' | b'%' => self.state = State::EscapeIntermediate,
            b'7' => self.save(),
            b'8' => self.restore(),
            b'D' => self.linefeed(),
            b'E' => {
                self.screen_mut().x = 0;
                self.linefeed();
            }
            b'M' => self.reverse_index(),
            b'c' => self.reset(),
            _ => {}
        }
    }

    fn reset(&mut self) {
        let history_cap = self.history_cap;
        let (cols, rows) = (self.cols, self.rows);
        let bell = self.bell;
        let clipboard = std::mem::take(&mut self.clipboard);
        let queries = std::mem::take(&mut self.queries);
        let replies = std::mem::take(&mut self.replies);
        let statuses = std::mem::take(&mut self.statuses);
        let colors = self.colors;
        let parser = self.parser;
        let one_cell_wide = self.one_cell_wide;
        let updates_opened = self.updates_opened;
        *self = Terminal::new(cols, rows, history_cap);
        self.updates_opened = updates_opened;
        self.parser = parser;
        self.one_cell_wide = one_cell_wide;
        self.bell = bell;
        self.clipboard = clipboard;
        self.queries = queries;
        self.replies = replies;
        self.statuses = statuses;
        self.colors = colors;
        self.all_changed();
    }

    fn save(&mut self) {
        let (x, y) = (self.screen().x, self.screen().y);
        self.saved = Some((x, y, self.pen));
    }

    fn restore(&mut self) {
        if let Some((x, y, pen)) = self.saved {
            self.pen = pen;
            // A resize since the save may have left the saved place off the grid.
            let (cols, rows) = (self.cols, self.rows);
            let s = self.screen_mut();
            s.x = x.min(cols - 1);
            s.y = y.min(rows - 1);
            s.pending_wrap = false;
        }
    }

    fn last_written(&self) -> Option<(u16, u16)> {
        let s = self.screen();
        let x = if s.pending_wrap {
            s.x
        } else {
            s.x.checked_sub(1)?
        };
        let head = x > 0 && s.rows[usize::from(s.y)][usize::from(x)].w == 0;
        Some((x - u16::from(head), s.y))
    }

    fn width_of(&self, c: char) -> u8 {
        if !self.one_cell_wide && self.cols > 1 && c.width() == Some(2) {
            2
        } else {
            1
        }
    }

    fn joined(&mut self, c: char) -> Option<()> {
        let (x, y) = self.last_written()?;
        let cols = self.cols;
        let pen = self.pen;
        let widens = !self.one_cell_wide;
        let s = self.screen_mut();
        let row = &mut s.rows[usize::from(y)];
        let cell = &mut row[usize::from(x)];
        if cell.g.is_empty() || !(extends(c) || c.width() == Some(0) || cell.g.ends_with_zwj()) {
            return None;
        }
        cell.g.extend(c);
        let next = usize::from(x) + 1;
        if widens && cell.w == 1 && !s.pending_wrap && next < usize::from(cols) && cell.g.text().width() == 2 {
            cell.w = 2;
            let continues = Cell::continues(&cell.pen());
            if row[next].w == 2 && next + 1 < row.len() {
                row[next + 1] = Cell::blank(&pen);
            }
            row[next] = continues;
            if next + 1 >= usize::from(cols) {
                s.pending_wrap = true;
            } else {
                s.x = next as u16 + 1;
            }
        }
        self.dirty[usize::from(y)] = true;
        Some(())
    }

    fn put_char(&mut self, c: char) {
        if self.joined(c).is_none() {
            let w = self.width_of(c);
            self.put(G::One(c), w);
        }
    }

    fn put(&mut self, g: G, w: u8) {
        let cols = self.cols;
        let s = self.screen();
        if s.pending_wrap || (w == 2 && s.x + 1 >= cols) {
            let s = self.screen_mut();
            s.x = 0;
            s.pending_wrap = false;
            let y = usize::from(s.y);
            s.wrapped[y] = true;
            self.linefeed();
        }
        let pen = self.pen;
        let s = self.screen_mut();
        let (x, y) = (usize::from(s.x), usize::from(s.y));
        let row = &mut s.rows[y];
        let last = x + usize::from(w) - 1;
        if row[x].w == 0 && x > 0 {
            row[x - 1] = Cell::blank(&pen);
        }
        if last + 1 < row.len() && row[last + 1].w == 0 {
            row[last + 1] = Cell::blank(&pen);
        }
        row[x] = Cell {
            g,
            fg: pen.fg,
            bg: pen.bg,
            attrs: pen.attrs,
            link: pen.link,
            w,
        };
        if w == 2 {
            row[last] = Cell::continues(&pen);
        }
        if last + 1 >= usize::from(cols) {
            s.x = cols - 1;
            s.pending_wrap = true;
        } else {
            s.x = last as u16 + 1;
        }
        self.dirty[y] = true;
    }

    fn linefeed(&mut self) {
        let rows = self.rows;
        let s = self.screen_mut();
        s.pending_wrap = false;
        let (top, bottom) = (s.top, s.bottom);
        if s.y == bottom {
            self.scroll_rows(top, bottom, 1, true);
        } else if s.y + 1 < rows {
            s.y += 1;
        }
    }

    fn reverse_index(&mut self) {
        let s = self.screen_mut();
        let (top, bottom) = (s.top, s.bottom);
        if s.y == top {
            self.scroll_rows(top, bottom, -1, false);
        } else if s.y > 0 {
            s.y -= 1;
        }
    }

    fn shift_lines(&mut self, n: i32) {
        let s = self.screen();
        let (y, top, bottom) = (s.y, s.top, s.bottom);
        if (top..=bottom).contains(&y) {
            self.scroll_rows(y, bottom, n, false);
        }
    }

    fn shift_cells(&mut self, n: u16, insert: bool) {
        let pen = self.pen;
        let cols = self.cols;
        let s = self.screen_mut();
        let (x, y) = (usize::from(s.x.min(cols - 1)), usize::from(s.y));
        s.pending_wrap = false;
        let row = &mut s.rows[y];
        let by = usize::from(n).min(row.len() - x);
        let blanks = if insert {
            row[x..].rotate_right(by);
            x..x + by
        } else {
            row[x..].rotate_left(by);
            row.len() - by..row.len()
        };
        row[blanks].fill(Cell::blank(&pen));
        mend_row(row, &pen);
        self.dirty[y] = true;
    }

    fn erase(&mut self, y: u16, from: u16, to: u16) {
        let pen = self.pen;
        let s = self.screen_mut();
        let row = &mut s.rows[usize::from(y)];
        let to_end = usize::from(to) >= row.len();
        for c in &mut row[usize::from(from)..usize::from(to)] {
            *c = Cell::blank(&pen);
        }
        mend_row(row, &pen);
        // A row erased to its end no longer runs on into the next.
        if to_end {
            s.wrapped[usize::from(y)] = false;
        }
        self.dirty[usize::from(y)] = true;
    }

    fn csi(&mut self, raw: &[u8], end: u8) {
        let private = raw
            .first()
            .is_some_and(|b| matches!(b, b'?' | b'>' | b'<' | b'='));
        // The private prefix (`?`, `>`, `<`, `=`), none for a plain sequence.
        let lead = raw.first().copied().filter(|_| private);
        let body = if private { &raw[1..] } else { raw };
        let intermediate = body
            .iter()
            .rev()
            .find(|b| (0x20..=0x2f).contains(*b))
            .copied();
        let mut params = std::mem::take(&mut self.numbers);
        numbers(body, &mut params, &mut self.parser.params);
        let p = |i: usize, d: u16| params.get(i).copied().filter(|v| *v != 0).unwrap_or(d);
        let (cols, rows) = (self.cols, self.rows);
        match (lead, intermediate, end) {
            // Device attributes: a VT220-class terminal with ANSI color.
            (None, None, b'c') if p(0, 0) == 0 => self.replies.extend_from_slice(b"\x1b[?62;22c"),
            (Some(b'>'), None, b'c') => self.replies.extend_from_slice(b"\x1b[>1;10;0c"),
            (None | Some(b'?'), None, b'n') => {
                let s = self.screen();
                let (x, y) = (s.x.min(self.cols - 1), s.y);
                let reply = match (lead, p(0, 0)) {
                    (None, 5) => "\x1b[0n".to_string(),
                    (None, 6) => format!("\x1b[{};{}R", y + 1, x + 1),
                    (Some(_), 6) => format!("\x1b[?{};{};1R", y + 1, x + 1),
                    _ => String::new(),
                };
                self.replies.extend_from_slice(reply.as_bytes());
            }
            (Some(b'?'), Some(b'$'), b'p') => {
                let m = p(0, 0);
                let state = self.mode_state(m);
                self.replies
                    .extend_from_slice(format!("\x1b[?{m};{state}$y").as_bytes());
            }
            (None, Some(b'$'), b'p') => {
                self.replies
                    .extend_from_slice(format!("\x1b[{};0$y", p(0, 0)).as_bytes());
            }
            // The progressive keyboard protocol: query, push, pop and set its flags.
            (Some(b'?'), None, b'u') => {
                let flags = self.keyboard_flags();
                self.replies
                    .extend_from_slice(format!("\x1b[?{flags}u").as_bytes());
            }
            (Some(b'>'), None, b'u') => {
                let flags = (p(0, 0) & 31) as u8;
                let stack = self.flags_mut();
                if stack.len() >= 16 {
                    stack.remove(0);
                }
                stack.push(flags);
            }
            (Some(b'<'), None, b'u') => {
                let n = usize::from(p(0, 1));
                let stack = self.flags_mut();
                stack.truncate(stack.len().saturating_sub(n));
            }
            (Some(b'='), None, b'u') => {
                let (flags, how) = ((p(0, 0) & 31) as u8, p(1, 1));
                let stack = self.flags_mut();
                let top = stack.last().copied().unwrap_or(0);
                let new = match how {
                    2 => top | flags,
                    3 => top & !flags,
                    _ => flags,
                };
                match stack.last_mut() {
                    Some(t) => *t = new,
                    None => stack.push(new),
                }
            }
            (Some(b'?'), None, b'h' | b'l') => {
                let on = end == b'h';
                for &m in &params {
                    self.private_mode(m, on);
                }
            }
            (_, Some(b' '), b'q') => {
                let n = p(0, 1);
                self.shape = match n {
                    3 | 4 => Shape::Underline,
                    5 | 6 => Shape::Bar,
                    _ => Shape::Block,
                };
                self.blink = n == 0 || n % 2 == 1;
            }
            _ if private => {}
            (_, _, b'm') => self.sgr(&params),
            (_, _, b'A') => {
                let s = self.screen_mut();
                s.y = s.y.saturating_sub(p(0, 1));
                s.pending_wrap = false;
            }
            (_, _, b'B' | b'e') => {
                let s = self.screen_mut();
                s.y = s.y.saturating_add(p(0, 1)).min(rows - 1);
                s.pending_wrap = false;
            }
            (_, _, b'C' | b'a') => {
                let s = self.screen_mut();
                s.x = s.x.saturating_add(p(0, 1)).min(cols - 1);
                s.pending_wrap = false;
            }
            (_, _, b'D') => {
                let s = self.screen_mut();
                s.x = s.x.saturating_sub(p(0, 1));
                s.pending_wrap = false;
            }
            (_, _, b'G' | b'`') => {
                let s = self.screen_mut();
                s.x = (p(0, 1) - 1).min(cols - 1);
                s.pending_wrap = false;
            }
            (_, _, b'd') => {
                let s = self.screen_mut();
                s.y = (p(0, 1) - 1).min(rows - 1);
                s.pending_wrap = false;
            }
            (_, _, b'H' | b'f') => {
                let s = self.screen_mut();
                s.y = (p(0, 1) - 1).min(rows - 1);
                s.x = (p(1, 1) - 1).min(cols - 1);
                s.pending_wrap = false;
            }
            (_, _, b'J') => {
                let (x, y) = (self.screen().x.min(cols - 1), self.screen().y);
                let (from, to) = match params.first().copied().unwrap_or(0) {
                    0 => {
                        self.erase(y, x, cols);
                        (y + 1, rows)
                    }
                    1 => {
                        self.erase(y, 0, x + 1);
                        (0, y)
                    }
                    _ => (0, rows),
                };
                for r in from..to {
                    self.erase(r, 0, cols);
                }
            }
            (_, _, b'K') => {
                let (x, y) = (self.screen().x.min(cols - 1), self.screen().y);
                match params.first().copied().unwrap_or(0) {
                    0 => self.erase(y, x, cols),
                    1 => self.erase(y, 0, x + 1),
                    _ => self.erase(y, 0, cols),
                }
            }
            (_, _, b'X') => {
                let (x, y) = (self.screen().x.min(cols - 1), self.screen().y);
                self.erase(y, x, x.saturating_add(p(0, 1)).min(cols));
            }
            (_, _, b'S') => {
                let s = self.screen();
                let (top, bottom) = (s.top, s.bottom);
                self.scroll_rows(top, bottom, i32::from(p(0, 1)), true);
            }
            (_, _, b'T') => {
                let s = self.screen();
                let (top, bottom) = (s.top, s.bottom);
                self.scroll_rows(top, bottom, -i32::from(p(0, 1)), false);
            }
            (_, _, b'L') => self.shift_lines(-i32::from(p(0, 1))),
            (_, _, b'M') => self.shift_lines(i32::from(p(0, 1))),
            (None, None, b'@') => self.shift_cells(p(0, 1), true),
            (None, None, b'P') => self.shift_cells(p(0, 1), false),
            (None, None, b'r') => {
                let (top, bottom) = (p(0, 1), p(1, rows).min(rows));
                if top < bottom {
                    let s = self.screen_mut();
                    (s.top, s.bottom) = (top - 1, bottom - 1);
                    (s.x, s.y) = (0, 0);
                    s.pending_wrap = false;
                }
            }
            (_, _, b's') => self.save(),
            (_, _, b'u') => self.restore(),
            _ => {}
        }
        self.numbers = params;
    }

    fn private_mode(&mut self, m: u16, on: bool) {
        match m {
            1 => self.modes.app_cursor = on,
            25 => self.visible = on,
            1000 | 1002 | 1003 => self.modes.mouse = on,
            1006 => self.modes.sgr = on,
            1004 => self.modes.focus_events = on,
            2004 => self.modes.bracketed_paste = on,
            2026 if on => {
                if self.held.is_none() {
                    self.held = Some(self.screen().clone());
                    self.updates_opened += 1;
                }
            }
            2026 => self.held = None,
            47 | 1047 | 1049 => {
                if on && self.alt.is_none() {
                    if m == 1049 {
                        self.save();
                    }
                    self.alt = Some(Screen::new(self.cols, self.rows, &self.pen));
                    self.modes.alt_screen = true;
                    self.all_changed();
                } else if !on && self.alt.is_some() {
                    self.alt = None;
                    self.modes.alt_screen = false;
                    if m == 1049 {
                        self.restore();
                    }
                    self.all_changed();
                }
            }
            _ => {}
        }
    }

    /// Select graphic rendition by the sequence's numbers, read once with its other actions'
    /// (#2660): none is a reset, as `0` is.
    fn sgr(&mut self, parts: &[u16]) {
        let mut i = 0;
        while i < parts.len() {
            let n = parts[i];
            let pen = &mut self.pen;
            match n {
                0 => {
                    pen.fg = Color::Default;
                    pen.bg = Color::Default;
                    pen.attrs = 0;
                }
                1 => pen.attrs |= BOLD,
                2 => pen.attrs |= DIM,
                3 => pen.attrs |= ITALIC,
                4 => pen.attrs |= UNDERLINE,
                7 => pen.attrs |= INVERSE,
                9 => pen.attrs |= STRIKE,
                22 => pen.attrs &= !(BOLD | DIM),
                23 => pen.attrs &= !ITALIC,
                24 => pen.attrs &= !UNDERLINE,
                27 => pen.attrs &= !INVERSE,
                29 => pen.attrs &= !STRIKE,
                30..=37 => pen.fg = Color::Indexed((n - 30) as u8),
                39 => pen.fg = Color::Default,
                40..=47 => pen.bg = Color::Indexed((n - 40) as u8),
                49 => pen.bg = Color::Default,
                90..=97 => pen.fg = Color::Indexed((n - 90 + 8) as u8),
                100..=107 => pen.bg = Color::Indexed((n - 100 + 8) as u8),
                38 | 48 => {
                    let color = match parts.get(i + 1) {
                        Some(5) => {
                            i += 2;
                            parts.get(i).map(|v| Color::Indexed((*v).min(255) as u8))
                        }
                        Some(2) => {
                            let c = |k: usize| parts.get(i + k).map_or(0, |v| (*v).min(255) as u8);
                            let rgb = [c(2), c(3), c(4)];
                            i += 4;
                            Some(Color::Rgb(rgb))
                        }
                        _ => None,
                    };
                    if let Some(c) = color {
                        if n == 38 {
                            pen.fg = c;
                        } else {
                            pen.bg = c;
                        }
                    }
                }
                _ => {}
            }
            i += 1;
        }
    }

    /// An OSC string ended: title, cwd, a hyperlink, progress, or the clipboard.
    fn end_string(&mut self, end: &'static str) {
        self.state = State::Ground;
        let raw = std::mem::take(&mut self.osc);
        let text = String::from_utf8_lossy(&raw).into_owned();
        let (code, rest) = text.split_once(';').unwrap_or((text.as_str(), ""));
        match code {
            "0" | "2" => self.title = Some(rest.to_string()),
            "7" => self.cwd = Some(rest.to_string()),
            "8" => {
                // OSC 8 ; params ; URL; an empty URL ends the link.
                let url = rest.split_once(';').map_or("", |(_, u)| u);
                if url.is_empty() {
                    self.pen.link = 0;
                } else {
                    let id = match self.links.iter().find(|(_, u)| *u == url) {
                        Some((id, _)) => *id,
                        None => {
                            if self.links.len() >= self.sweep_links_at {
                                self.sweep_links();
                            }
                            let id = self.next_link;
                            self.next_link = self.next_link.wrapping_add(1).max(1);
                            self.links.insert(id, url.to_string());
                            id
                        }
                    };
                    self.pen.link = id;
                }
            }
            "9" => {
                // ConEmu's progress: 9 ; 4 ; state ; percent.
                let mut it = rest.split(';');
                if it.next() == Some("4") {
                    let state = it.next().unwrap_or("0");
                    let pct = it.next().and_then(|p| p.parse::<f64>().ok());
                    self.progress = match state {
                        "0" => None,
                        _ => pct.map(|p| (p / 100.0).clamp(0.0, 1.0)),
                    };
                }
            }
            "10" | "11" if rest == "?" => {
                let [r, g, b] = self.colors[usize::from(code == "11")];
                let end = if end == "bel" { "\x07" } else { "\x1b\\" };
                self.replies.extend_from_slice(
                    format!("\x1b]{code};rgb:{r:02x}{r:02x}/{g:02x}{g:02x}/{b:02x}{b:02x}{end}")
                        .as_bytes(),
                );
            }
            // Program status: the query is answered, each report kept as a reading.
            "7501" if rest == "?" => {
                let end = if end == "bel" { "\x07" } else { "\x1b\\" };
                self.replies.extend_from_slice(
                    format!("\x1b]7501;working;blocked;done;failed{end}").as_bytes(),
                );
            }
            "7501" if !rest.is_empty() => self.statuses.push(rest.to_string()),
            "52" => {
                // 52 ; selections ; data: `?` asks to read, anything else writes.
                let data = rest.split_once(';').map_or(rest, |(_, d)| d);
                if data == "?" {
                    self.clipboard.reads_refused += 1;
                    self.queries.push((raw, end));
                } else if !data.is_empty() {
                    self.clipboard.writes.push(data.to_string());
                }
            }
            _ => {}
        }
    }
}

/// Whether `c` extends the grapheme before it rather than starting a cell of its own.
fn extends(c: char) -> bool {
    matches!(u32::from(c),
        0x0300..=0x036f | 0x1ab0..=0x1aff | 0x1dc0..=0x1dff | 0x20d0..=0x20ff | 0xfe20..=0xfe2f
        | 0x200c | 0x200d | 0xfe00..=0xfe0f | 0x1f3fb..=0x1f3ff | 0xe0100..=0xe01ef)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(t: &Terminal) -> Vec<String> {
        (0..t.rows()).map(|y| Terminal::text_of(t.row(y))).collect()
    }

    #[test]
    fn lines_scroll_into_history_and_the_cursor_row_is_empty() {
        let mut t = Terminal::new(10, 3, 100);
        t.feed(b"a\r\nb\r\nc\r\nd\r\n");
        assert_eq!(text(&t), ["c", "d", ""]);
        assert_eq!(t.history_len(), 2);
        assert_eq!(t.history_text(0), "a");
    }

    #[test]
    fn an_escape_split_across_feeds_reads_as_one() {
        let mut t = Terminal::new(10, 3, 0);
        for b in b"\x1b]52;c;?\x07x" {
            t.feed(&[*b]);
        }
        assert_eq!(t.clipboard.reads_refused, 1);
        assert_eq!(text(&t)[0], "x");
    }

    #[test]
    fn every_form_of_the_clipboard_read_is_refused_and_a_write_is_shown() {
        let mut t = Terminal::new(10, 3, 0);
        let forms: [&[u8]; 4] = [
            b"\x1b]52;c;?\x07",
            b"\x1b]52;;?\x1b\\",
            "\u{9d}52;p;?\u{9c}".as_bytes(),
            "\x1b]52;s;?\u{9c}".as_bytes(),
        ];
        for f in forms {
            t.feed(f);
        }
        t.feed(b"\x1b]52;c;aGk=\x07ok");
        assert_eq!(t.clipboard.reads_refused, 4);
        assert_eq!(t.clipboard.writes, ["aGk="]);
        assert_eq!(text(&t)[0], "ok");
    }

    #[test]
    fn a_cursor_report_inside_a_synchronized_update_names_the_cursor_the_program_moved() {
        let mut t = Terminal::new(20, 6, 0);
        t.feed(b"\x1b[?2026h\x1b[5;10H\x1b[6n");
        assert_eq!(t.replies, b"\x1b[5;10R");
        assert_eq!(t.cursor(), (0, 0));
    }

    #[test]
    fn a_resize_inside_a_synchronized_update_still_shows_the_frame_before_it() {
        let mut t = Terminal::new(6, 2, 0);
        t.feed(b"whole\x1b[?2026h\x1b[2J\x1b[Hha");
        t.resize(8, 3);
        assert_eq!(text(&t)[0], "whole");
        assert_eq!(t.row(2).len(), 8);
        t.feed(b"\x1b[?2026l");
        assert_eq!(text(&t)[0], "ha");
    }

    #[test]
    fn an_update_opened_after_another_closed_has_a_number_of_its_own() {
        let mut t = Terminal::new(6, 2, 0);
        t.feed(b"\x1b[?2026h");
        let first = t.update_open();
        t.feed(b"\x1b[?2026h\x1b[?2026l\x1b[?2026h");
        assert!(first.is_some() && t.update_open().is_some() && t.update_open() != first);
        t.close_update();
        assert_eq!(t.update_open(), None);
    }

    #[test]
    fn a_program_that_exits_leaves_no_scroll_region_and_no_held_update() {
        let mut t = Terminal::new(4, 3, 10);
        t.feed(b"\x1b[2;3r\x1b[?2026h");
        t.reset_modes();
        t.feed(b"\x1b[Ha\r\nb\r\nc\r\nd");
        assert_eq!(text(&t), ["b", "c", "d"]);
        assert_eq!(t.history_len(), 1);
    }

    #[test]
    fn a_selection_over_a_wide_character_that_wrapped_copies_no_blank_the_program_never_wrote() {
        let mut t = Terminal::new(5, 2, 0);
        t.feed("ab\u{4e2d}\u{4e2d}".as_bytes());
        assert_eq!(text(&t), ["ab\u{4e2d}", "\u{4e2d}"]);
        assert_eq!(t.copy((0, 0), (4, 1)), "ab\u{4e2d}\u{4e2d}");
    }

    #[test]
    fn a_command_past_its_cap_still_ends_at_the_two_byte_terminator() {
        let mut t = Terminal::new(8, 1, 0);
        t.feed(b"\x1b]2;");
        t.feed(&vec![b'a'; COMMAND_BYTES + 10]);
        t.feed(b"\xc2\x9cshown");
        assert_eq!(text(&t)[0], "shown");
        assert_eq!(t.parser.osc.dropped, 13);
    }

    #[test]
    fn a_zero_width_character_outside_the_combining_blocks_joins_its_cell() {
        let mut t = Terminal::new(4, 1, 0);
        t.feed("\u{e01}\u{e31}b".as_bytes());
        assert_eq!(t.row(0)[0].g.text(), "\u{e01}\u{e31}");
        assert_eq!(t.cursor().0, 2);
    }

    #[test]
    fn a_combining_mark_joins_its_cell() {
        let mut t = Terminal::new(10, 3, 0);
        t.feed("e\u{301}x".as_bytes());
        assert_eq!(t.row(0)[0].g.text(), "e\u{301}");
        assert_eq!(t.row(0)[1].g, G::One('x'));
    }

    #[test]
    fn a_full_line_wraps_only_when_the_next_character_comes() {
        let mut t = Terminal::new(3, 3, 0);
        t.feed(b"abc");
        assert_eq!(t.cursor(), (2, 0));
        t.feed(b"\r\n");
        assert_eq!(text(&t), ["abc", "", ""]);
        t.feed(b"abcd");
        assert_eq!(text(&t), ["abc", "abc", "d"]);
    }

    #[test]
    fn a_cursor_saved_before_a_smaller_resize_restores_inside_the_grid() {
        let mut t = Terminal::new(80, 24, 0);
        t.feed(b"\x1b[24;80H\x1b7");
        t.resize(40, 10);
        t.feed(b"\x1b8x");
        assert_eq!(text(&t)[9].chars().count(), 40);
        assert!(text(&t)[9].ends_with('x'));
    }

    #[test]
    fn a_resize_clamps_the_saved_cursor_as_it_clamps_the_cursor() {
        let mut t = Terminal::new(200, 50, 0);
        t.feed(b"\x1b[50;200H\x1b7");
        t.resize(80, 24);
        t.resize(200, 50);
        assert_eq!(t.cursor(), (79, 23));
        t.feed(b"\x1b8");
        assert_eq!(t.cursor(), (79, 23));
    }

    #[test]
    fn a_move_or_erase_by_the_largest_count_stops_at_the_edge() {
        let mut t = Terminal::new(10, 5, 0);
        t.feed(b"\n\x1b[65535B");
        assert_eq!(t.cursor().1, 4);
        t.feed(b"\x1b[5;2H\x1b[65535C");
        assert_eq!(t.cursor().0, 9);
        t.feed(b"\x1b[1;1Habcdefghij\x1b[1;2H\x1b[65535X");
        assert_eq!(text(&t)[0], "a");
    }

    #[test]
    fn no_sequence_with_any_count_leaves_the_cursor_off_the_grid() {
        const COUNTS: [u16; 14] = [0, 1, 2, 4, 5, 6, 9, 10, 11, 255, 256, 32767, 32768, 65535];
        for (cols, rows) in [(10u16, 5u16), (1, 1), (3, 2)] {
            for end in 0x40u8..=0x7e {
                for lead in ["", "?", ">", "<", "="] {
                    for first in COUNTS {
                        for second in [None, Some(1u16), Some(65535)] {
                            for alt in [false, true] {
                                let mut t = Terminal::new(cols, rows, 0);
                                if alt {
                                    t.feed(b"\x1b[?1049h");
                                }
                                t.feed(b"\x1b[999;999H");
                                let end = char::from(end);
                                let sequence = match second {
                                    Some(second) => format!("\x1b[{lead}{first};{second}{end}"),
                                    None => format!("\x1b[{lead}{first}{end}"),
                                };
                                t.feed(sequence.as_bytes());
                                t.feed(b"xy\r\nz");
                                let (x, y) = t.cursor();
                                assert!(
                                    x < t.cols() && y < t.rows(),
                                    "{sequence:?} on {cols} by {rows} left the cursor at ({x}, {y})"
                                );
                                assert!(
                                    (0..t.rows()).all(|r| t.row(r).len() == usize::from(t.cols())),
                                    "{sequence:?} on {cols} by {rows} changed a row's width"
                                );
                            }
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn a_cursor_saved_anywhere_restores_inside_the_grid_after_any_resize() {
        let saves: [&[u8]; 3] = [b"\x1b7", b"\x1b[s", b"\x1b[?1049h"];
        let restores: [&[u8]; 3] = [b"\x1b8", b"\x1b[u", b"\x1b[?1049l"];
        let places: [&[u8]; 4] = [
            b"\x1b[1;1H",
            b"\x1b[999;999H",
            b"\x1b[999;1H",
            b"\x1b[1;999H",
        ];
        for (cols, rows) in [(80u16, 24u16), (10, 5), (1, 1)] {
            for (to_cols, to_rows) in [(1u16, 1u16), (2, 2), (40, 10), (200, 60)] {
                for save in saves {
                    for restore in restores {
                        for place in places {
                            let mut t = Terminal::new(cols, rows, 0);
                            t.feed(place);
                            t.feed(save);
                            t.resize(to_cols, to_rows);
                            t.feed(restore);
                            t.feed(b"x");
                            let (x, y) = t.cursor();
                            assert!(
                                x < t.cols() && y < t.rows(),
                                "a cursor saved on {cols} by {rows} came back at ({x}, {y}) on {to_cols} by {to_rows}"
                            );
                        }
                    }
                }
            }
        }
    }
}
