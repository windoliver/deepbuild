use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use super::{flag, frame, inside, number, split, Nav, Span};

#[derive(Clone, Debug, PartialEq)]
pub struct Row {
    pub id: String,
    pub parent: Option<String>,
    pub label: Option<String>,
    pub open: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Tree {
    pub frame: [f64; 4],
    pub rows: Vec<Row>,
    pub hide_root: bool,
    pub wrap: bool,
    pub row: f64,
    pub indent: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Shown {
    pub row: usize,
    pub depth: usize,
    pub children: bool,
}

impl Tree {
    pub fn of(params: &Value) -> Option<Tree> {
        let mut seen = BTreeSet::new();
        let rows = params
            .get("rows")?
            .as_array()?
            .iter()
            .filter_map(|r| {
                let text = |k: &str| r.get(k).and_then(Value::as_str).map(str::to_string);
                Some(Row {
                    id: text("id")?,
                    parent: text("parent"),
                    label: text("label"),
                    open: flag(r, "open", true),
                })
            })
            .filter(|r| seen.insert(r.id.clone()))
            .collect();
        Some(Tree {
            frame: frame(params)?,
            rows,
            hide_root: flag(params, "hide_root", false),
            wrap: flag(params, "wrap", true),
            row: number(params, "row", 24.0),
            indent: number(params, "indent", 16.0),
        })
    }

    fn children(&self) -> BTreeMap<&str, Vec<usize>> {
        let mut out: BTreeMap<&str, Vec<usize>> = BTreeMap::new();
        for (i, r) in self.rows.iter().enumerate() {
            if let Some(p) = &r.parent {
                out.entry(p.as_str()).or_default().push(i);
            }
        }
        out
    }

    pub fn shown(&self, open: &BTreeSet<String>) -> Vec<Shown> {
        let kids = self.children();
        let mut out = Vec::new();
        let mut stack: Vec<(usize, usize)> = self
            .rows
            .iter()
            .enumerate()
            .filter(|(_, r)| r.parent.is_none())
            .map(|(i, _)| (i, 0))
            .rev()
            .collect();
        while let Some((i, depth)) = stack.pop() {
            let id = self.rows[i].id.as_str();
            let under = kids.get(id).map_or(&[][..], Vec::as_slice);
            let hidden = self.hide_root && self.rows[i].parent.is_none();
            let next = if hidden {
                depth
            } else {
                out.push(Shown {
                    row: i,
                    depth,
                    children: !under.is_empty(),
                });
                depth + 1
            };
            if hidden || open.contains(id) {
                stack.extend(under.iter().rev().map(|c| (*c, next)));
            }
        }
        out
    }

    pub fn parent(&self, id: &str) -> Option<&str> {
        self.rows
            .iter()
            .find(|r| r.id == id)
            .and_then(|r| r.parent.as_deref())
    }

    pub fn row_box(&self, k: usize) -> [f64; 4] {
        [
            self.frame[0],
            self.frame[1] + k as f64 * self.row,
            self.frame[2],
            self.row,
        ]
    }

    pub fn drawn(&self, shown: &[Shown]) -> usize {
        let fits = (self.frame[3] / self.row).ceil().max(0.0) as usize;
        shown.len().min(fits)
    }

    pub fn row_at(&self, shown: &[Shown], p: [f64; 2]) -> Option<usize> {
        if !inside(self.frame, p) {
            return None;
        }
        let k = ((p[1] - self.frame[1]) / self.row).floor() as usize;
        (k < self.drawn(shown)).then_some(k)
    }

    pub fn zones(&self, k: usize, depth: usize) -> [[f64; 4]; 2] {
        let parts = split(
            self.row_box(k),
            true,
            &[
                Span::Fixed(depth as f64 * self.indent),
                Span::Fixed(self.indent),
                Span::Fill,
            ],
        );
        [parts[1], parts[2]]
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Held {
    pub open: BTreeSet<String>,
    pub known: BTreeSet<String>,
    pub focus: Option<String>,
    pub at: usize,
}

impl Held {
    pub fn sync(&mut self, tree: &Tree) {
        for r in &tree.rows {
            if self.known.insert(r.id.clone()) && r.open {
                self.open.insert(r.id.clone());
            }
        }
        self.repair(tree);
    }

    fn repair(&mut self, tree: &Tree) {
        let shown = tree.shown(&self.open);
        let Some(focus) = &self.focus else { return };
        match shown.iter().position(|s| tree.rows[s.row].id == *focus) {
            Some(k) => self.at = k,
            None => {
                let k = self.at.min(shown.len().saturating_sub(1));
                self.focus = shown.get(k).map(|s| tree.rows[s.row].id.clone());
                self.at = k;
            }
        }
    }

    fn put(&mut self, tree: &Tree, shown: &[Shown], k: usize) {
        if let Some(s) = shown.get(k) {
            self.focus = Some(tree.rows[s.row].id.clone());
            self.at = k;
        }
    }

    pub fn start(&mut self, tree: &Tree) {
        let shown = tree.shown(&self.open);
        self.put(tree, &shown, 0);
    }

    pub fn nav(&mut self, tree: &Tree, nav: Nav) {
        let shown = tree.shown(&self.open);
        let Some(k) = self
            .focus
            .as_ref()
            .and_then(|f| shown.iter().position(|s| tree.rows[s.row].id == *f))
        else {
            return;
        };
        let last = shown.len() - 1;
        let here = &shown[k];
        let id = tree.rows[here.row].id.clone();
        let to = match nav {
            Nav::Down if k < last => k + 1,
            Nav::Down if tree.wrap => 0,
            Nav::Up if k > 0 => k - 1,
            Nav::Up if tree.wrap => last,
            Nav::Home => 0,
            Nav::End => last,
            Nav::Right if here.children && !self.open.contains(&id) => {
                self.open.insert(id);
                return self.repair(tree);
            }
            Nav::Right if here.children => k + 1,
            Nav::Left if here.children && self.open.contains(&id) => {
                self.open.remove(&id);
                return self.repair(tree);
            }
            Nav::Left => match tree
                .parent(&id)
                .and_then(|p| shown.iter().position(|s| tree.rows[s.row].id == p))
            {
                Some(p) => p,
                None => k,
            },
            _ => k,
        };
        self.put(tree, &shown, to);
    }

    pub fn press(&mut self, tree: &Tree, p: [f64; 2]) -> bool {
        let shown = tree.shown(&self.open);
        let Some(k) = tree.row_at(&shown, p) else {
            return false;
        };
        let here = &shown[k];
        let id = tree.rows[here.row].id.clone();
        self.put(tree, &shown, k);
        if here.children && inside(tree.zones(k, here.depth)[0], p) && !self.open.remove(&id) {
            self.open.insert(id);
        }
        self.repair(tree);
        true
    }

    pub fn open_rows(&self, tree: &Tree) -> Vec<String> {
        tree.rows
            .iter()
            .filter(|r| self.open.contains(&r.id))
            .map(|r| r.id.clone())
            .collect()
    }
}
