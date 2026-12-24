//! An operator's typed view of its read set (Operator and read set: "the core builds an
//! operator's inputs from its reads, so nothing undeclared is reachable"). Every accessor names
//! the read term it needs; one the operator didn't declare is refused with `undeclared_read`,
//! and in a test build every read, refused or not, is logged.

use std::any::Any;
use std::collections::BTreeMap;
use std::sync::Arc;

use serde_json::Value;

use super::core_ops::{Edits, Transform};
use super::{
    view_input, Access, Bound, HashVersion, Key, Loaded, Node, OpError, Outside, Planted, Pool,
    Session, Tokens, Val, VIEW_INPUTS,
};
use crate::registry::{Sealed, SealedOp, TableValue};

pub mod fixed_blocks;

/// What a step reads beside the view: its time, the stepping arrays as they stand, and as
/// earlier steps left them before this time.
pub(super) struct StepCtx<'a> {
    pub time: i64,
    pub current: &'a BTreeMap<String, Val>,
    pub earlier: &'a BTreeMap<String, Val>,
}

pub struct View<'a> {
    session: &'a Session,
    sealed: &'a Sealed,
    l: &'a Loaded,
    node: &'a Node,
    sop: &'a SealedOp,
    /// The scheduler's tables; the node's own are built before it runs.
    tables: &'a BTreeMap<String, (TableValue, Key)>,
    log: bool,
    access: Vec<Access>,
    out: Vec<Val>,
    step: Option<StepCtx<'a>>,
    /// What a step noted for the log: its count and the other count it read.
    noted: Option<(i64, i64)>,
    /// The tails the operator wrote this frame, by key.
    tails: Vec<(String, Val)>,
    planted: &'a Planted,
    /// The host's worker threads, which an operator may lend its own blocks (#224).
    pool: Option<&'a Arc<dyn Pool>>,
    split: std::cell::Cell<Option<usize>>,
}

/// What an operator left when its view finished: its writes, its reads, what a step noted and
/// the tails it wrote.
pub(super) type Finished = (
    Vec<Val>,
    Vec<Access>,
    Option<(i64, i64)>,
    Vec<(String, Val)>,
);

impl<'a> View<'a> {
    #[allow(clippy::too_many_arguments)]
    pub(super) fn new(
        session: &'a Session,
        sealed: &'a Sealed,
        l: &'a Loaded,
        node: &'a Node,
        tables: &'a BTreeMap<String, (TableValue, Key)>,
        log: bool,
        step: Option<StepCtx<'a>>,
        planted: &'a Planted,
        pool: Option<&'a Arc<dyn Pool>>,
        mut out: Vec<Val>,
    ) -> View<'a> {
        let sop = &sealed.ops[node.op];
        out.clear();
        out.resize(sop.op.writes.len(), Val::None);
        View {
            session,
            sealed,
            l,
            node,
            sop,
            tables,
            log,
            access: Vec::new(),
            out,
            step,
            noted: None,
            tails: Vec::new(),
            planted,
            pool,
            split: Default::default(),
        }
    }

    /// The host's worker threads and the session's thread count, when the host lends a pool
    /// (#224): an operator runs its own fixed blocks on them, joined in block order, so its
    /// result never depends on the count.
    pub fn pool(&self) -> Option<(Arc<dyn Pool>, usize)> {
        self.pool.map(|p| (p.clone(), self.session.threads()))
    }

    /// The canvas module's planted wrong program, when one is: reachable only through a proof
    /// surface.
    pub fn planted(&self) -> Option<&'a str> {
        self.planted.module.as_deref()
    }

    pub fn scope(&self) -> u64 {
        self.planted.scope
    }

    /// What the operator wrote, in its writes' order, every read it made, what a step noted,
    /// and the tails it wrote.
    pub(super) fn finish(self) -> Finished {
        let split = self.split.get().map(|elements| (elements as i64, 0));
        (self.out, self.access, self.noted.or(split), self.tails)
    }

    /// Carried state of kind `tail` this operator's module declared under `key`, as the last
    /// node that wrote it left it, in this frame or an earlier one (Carried state); `None`
    /// before any node wrote it, and in a clean evaluation. Only the module's own: another
    /// module's key is `None`.
    pub fn tail(&self, key: &str) -> Option<Val> {
        if !self.owns_tail(key) {
            return None;
        }
        self.session.tails.get(key).cloned()
    }

    /// Writes the module's tail `key` for the session's next frames; `not_own_array` for a key
    /// its module didn't declare as a tail.
    pub fn set_tail(&mut self, key: &str, value: Val) -> Result<(), OpError> {
        if !self.owns_tail(key) {
            return Err(OpError::new("not_own_array", key));
        }
        self.tails.push((key.to_string(), value));
        Ok(())
    }

    fn owns_tail(&self, key: &str) -> bool {
        self.sealed
            .modules
            .iter()
            .find(|m| m.name == self.sop.module)
            .is_some_and(|m| {
                m.shapes
                    .carried
                    .iter()
                    .any(|c| c.kind == "tail" && c.key == key)
            })
    }

    fn note(&mut self, read: &str) {
        if self.log {
            self.access.push(Access {
                operator: self.sop.key.clone(),
                item: self.id().map(str::to_string),
                read: read.to_string(),
            });
        }
    }

    /// The read term's place in the declared reads, or `undeclared_read`.
    fn declared(&mut self, term: &str) -> Result<usize, OpError> {
        self.note(term);
        match self.sop.op.reads.iter().position(|r| r == term) {
            Some(k) => Ok(k),
            None => Err(OpError {
                code: "undeclared_read",
                path: self.path(),
                read: Some(term.to_string()),
                actual: None,
            }),
        }
    }

    /// The node's item as a path (`items/<id>`), or empty per document.
    pub fn path(&self) -> String {
        match self.id() {
            Some(id) => format!("items/{id}"),
            None => String::new(),
        }
    }

    /// The node's item ID, or `None` per document: the node's own identity, not a read.
    pub fn id(&self) -> Option<&'a str> {
        self.node.item.map(|i| self.l.items[i].id.as_str())
    }

    /// The operator's canvas module.
    pub fn module(&self) -> &str {
        &self.sop.module
    }

    /// The core kind this build draws a canvas module's kind as, when its module registered
    /// one: the build's kinds, not a read of the document.
    pub fn draws_as(&self, kind: &str) -> Option<&'a str> {
        self.sealed.draws_as(kind)
    }

    /// The `rect@1` params a canvas module's kind draws as, when it registered a drawing: the
    /// build's kinds, not a read.
    pub fn draw_of(&self, kind: &str) -> Option<crate::registry::DrawFn> {
        self.sealed.draw_of(kind)
    }

    /// A module's item saved one or more majors back, migrated: the build's kinds again.
    pub fn migrated(&self, item: &Value) -> Option<Value> {
        self.sealed.migrated(item)
    }

    /// An item of a preview kind its module removed, as the kind its migration gives.
    pub fn unremoved(&self, item: &Value) -> Option<Value> {
        self.sealed.unremoved(item)
    }

    /// Whether a sealed canvas module registered this kind: the build's kinds again.
    pub fn is_module_kind(&self, kind: &str) -> bool {
        crate::kinds::parse_kind(kind)
            .is_some_and(|(full, _)| self.sealed.module_of_kind(&full).is_some())
    }

    /// `self`: the item, or per document the document.
    pub fn item(&mut self) -> Result<&'a Value, OpError> {
        self.declared("self")?;
        let source = self.source();
        Ok(match (self.node.item, source) {
            (Some(i), Some(src)) => src.items[i].as_ref(),
            (Some(i), None) => self.l.items[i].value.as_ref(),
            (None, Some(src)) => src.doc.as_ref(),
            (None, None) => self.l.doc.as_ref(),
        })
    }

    /// `refs`: the document the item belongs to, every section of it.
    pub fn document(&mut self) -> Result<&'a Value, OpError> {
        self.declared("refs")?;
        Ok(match self.source() {
            Some(src) => src.doc.as_ref(),
            None => self.l.doc.as_ref(),
        })
    }

    /// #2660: the key the revision keeps of the document's members but its ID and items, which
    /// only a load changes, so an operator reading them needn't hash them each run; `None` under
    /// `hash@1`, which keeps none.
    pub fn envelope(&mut self) -> Result<Option<Key>, OpError> {
        self.declared("refs")?;
        Ok((self.session.hash == HashVersion::V2).then_some(self.l.envelope))
    }

    pub fn document_key(&mut self) -> Result<Key, OpError> {
        self.declared("refs")?;
        Ok(self.l.doc_key)
    }

    pub fn item_key(&mut self) -> Result<Option<Key>, OpError> {
        self.declared("self")?;
        let item = self.node.item.filter(|_| self.source().is_none());
        Ok(item.map(|i| self.l.items[i].key))
    }

    pub fn moved_only(&self, inert: impl Fn(&str) -> bool) -> bool {
        let (node, l, s) = (self.node, self.l, self.session);
        let last = node.last_run;
        let quiet = |n: &usize| {
            let n = &l.nodes[*n];
            n.changed_at <= last || n.item.is_some_and(|i| inert(&l.items[i].id))
        };
        s.mode == super::Mode::Live
            && node.has_run
            && node.err.is_none()
            && s.items_at <= last
            && node.reads.iter().all(|b| match b {
                Bound::Array {
                    writers,
                    contributions,
                    ..
                } => writers.iter().all(quiet) && contributions.iter().all(|(_, c)| quiet(c)),
                Bound::SelfItem(i) => l.items[*i].changed_at.iter().all(|e| *e <= last),
                Bound::SelfDoc | Bound::Refs | Bound::Asset => s.refs_at <= last,
                Bound::Parent(p) => p.is_none_or(|p| l.nodes[p].changed_at <= last),
                Bound::Earlier(_) | Bound::Table(_) | Bound::Input => true,
                Bound::View(k) => s.view_at[*k] <= last,
                Bound::T => s.t_at <= last,
                Bound::Look => s.look_at <= last,
                Bound::Seed => s.seed_at <= last,
                Bound::Reading => s.reading_at <= last,
            })
    }

    pub fn written(&self, name: &str) -> Option<&Val> {
        let k = self.sop.op.writes.iter().position(|w| w == name)?;
        self.out.get(k)
    }

    pub fn retained<T: Any + Send + Default>(&self) -> T {
        self.node.retained.with(T::default, std::mem::take)
    }

    pub fn retain<T: Any + Send + Default>(&self, value: T) {
        self.node.retained.with(T::default, |kept| *kept = value);
    }

    /// What this node reads instead of its item and document, under a source perturbation of
    /// an array its operator writes.
    fn source(&self) -> Option<&'a super::Source> {
        self.session
            .source
            .as_ref()
            .filter(|src| src.op == self.node.op)
    }

    /// A node's value of `array`, or `input_failed` when its writer failed.
    fn output(&self, node: &Node, array: &str) -> Result<Val, OpError> {
        if let Some(e) = &node.err {
            return Err(OpError::new("input_failed", e.path.clone()));
        }
        let k = self.sealed.ops[node.op]
            .op
            .writes
            .iter()
            .position(|w| w == array)
            .unwrap_or(0);
        Ok(node.out.get(k).cloned().unwrap_or(Val::None))
    }

    /// The array read at `k` on `item`, with every contribution for that item folded in, in
    /// phase then canvas-module order; `None` where nothing wrote it.
    fn folded(&mut self, k: usize, item: Option<usize>) -> Result<Option<Val>, OpError> {
        let (node, l) = (self.node, self.l);
        let Bound::Array {
            name,
            writers,
            contributions,
        } = &node.reads[k]
        else {
            return Ok(None);
        };
        let Some(w) = writers.iter().copied().find(|w| {
            let wi = l.nodes[*w].item;
            wi == item || wi.is_none()
        }) else {
            return Ok(None);
        };
        let own = contributions
            .iter()
            .filter(|(_, cn)| l.nodes[*cn].item == item);
        self.fold(name, w, own).map(Some)
    }

    /// Writer `w`'s value of `array`, with the contributions `own` folded in, in their order.
    fn fold<'c>(
        &mut self,
        array: &str,
        w: usize,
        own: impl Iterator<Item = &'c (String, usize)>,
    ) -> Result<Val, OpError> {
        let l = self.l;
        let val = self.output(&l.nodes[w], array)?;
        let mut edits = Vec::new();
        for (c, cn) in own {
            self.note(c);
            if let Some(e) = self.output(&l.nodes[*cn], c)?.as_typed::<Edits>() {
                edits.push(e);
            }
        }
        if edits.is_empty() {
            return Ok(val);
        }
        Ok(super::core_ops::fold_edits(&val, &edits))
    }

    /// An array the operator declared, on its item (or per document, the document's), with
    /// its contributions folded in; `None` where nothing wrote it for this item. In a step, a
    /// stepping array as it stands at the step's time.
    pub fn array(&mut self, name: &str) -> Result<Option<Val>, OpError> {
        let k = self.declared(name)?;
        if let Some(step) = &self.step {
            if let Some(v) = step.current.get(name) {
                return Ok(Some(v.clone()));
            }
        }
        self.folded(k, self.node.item)
    }

    /// An array the operator declared, as JSON; `None` where nothing wrote it.
    pub fn json(&mut self, name: &str) -> Result<Option<Arc<Value>>, OpError> {
        Ok(match self.array(name)? {
            Some(Val::Json(v)) => Some(v),
            _ => None,
        })
    }

    pub fn transform(&mut self, name: &str) -> Result<Option<Transform>, OpError> {
        let k = self.declared(name)?;
        if let Some(v) = self.step.as_ref().and_then(|step| step.current.get(name)) {
            return Ok(v.as_typed::<Transform>().map(|t| *t));
        }
        let (node, l) = (self.node, self.l);
        let Bound::Array {
            name,
            writers,
            contributions,
        } = &node.reads[k]
        else {
            return Ok(None);
        };
        let item = node.item;
        let Some(w) = writers.iter().copied().find(|w| {
            let wi = l.nodes[*w].item;
            wi == item || wi.is_none()
        }) else {
            return Ok(None);
        };
        let mut out = self
            .output(&l.nodes[w], name)?
            .as_typed::<Transform>()
            .map(|t| *t);
        for (c, cn) in contributions
            .iter()
            .filter(|(_, cn)| l.nodes[*cn].item == item)
        {
            self.note(c);
            if let (Some(t), Some(e)) =
                (&mut out, self.output(&l.nodes[*cn], c)?.as_typed::<Edits>())
            {
                e.0.iter().for_each(|e| t.apply(e));
            }
        }
        Ok(out)
    }

    /// A typed array the operator declared; `None` where nothing wrote it.
    pub fn typed<T: Any + Send + Sync>(&mut self, name: &str) -> Result<Option<Arc<T>>, OpError> {
        Ok(self.array(name)?.and_then(|v| v.as_typed::<T>()))
    }

    /// Per document: an item array the operator declared, on every item that has it, in ID
    /// order, each with its contributions folded in.
    pub fn every(&mut self, name: &str) -> Result<Vec<(&'a str, Val)>, OpError> {
        let k = self.declared(name)?;
        let (node, l) = (self.node, self.l);
        let Bound::Array {
            name,
            writers,
            contributions,
        } = &node.reads[k]
        else {
            return Ok(Vec::new());
        };
        // Each item's contributions, in their order, sorted out once rather than item by item,
        // and each item's one writer read in place: every item in linear time, not quadratic.
        let mut own: BTreeMap<usize, Vec<&(String, usize)>> = BTreeMap::new();
        for c in contributions {
            if let Some(i) = l.nodes[c.1].item {
                own.entry(i).or_default().push(c);
            }
        }
        let mut out = Vec::new();
        for &w in writers {
            let Some(i) = l.nodes[w].item else { continue };
            let v = self.fold(name, w, own.get(&i).into_iter().flatten().copied())?;
            out.push((l.items[i].id.as_str(), v));
        }
        Ok(out)
    }

    /// Per document: the IDs of the items whose `name`, an item array it declared, changed since
    /// this node last ran, in ID order (#896). With [`View::last`] an operator can replace only
    /// those items' part of its last result, which must equal what a pass over [`View::every`]
    /// builds. `None` when that isn't known: before this node ran in the current plan, when the
    /// change logs were dropped since, in a clean evaluation, or when its contributions changed.
    pub fn changed(&mut self, name: &str) -> Result<Option<Vec<&'a str>>, OpError> {
        let k = self.declared(name)?;
        let (node, l, session) = (self.node, self.l, self.session);
        let Bound::Array {
            writers,
            contributions,
            ..
        } = &node.reads[k]
        else {
            return Ok(None);
        };
        let last = node.last_run;
        if self.planted.forgets_changes
            || session.mode != super::Mode::Live
            || node.item.is_some()
            || !node.has_run
            || last < session.log_floor
            || contributions
                .iter()
                .any(|(_, c)| l.nodes[*c].changed_at > last)
        {
            return Ok(None);
        }
        let Some(op) = writers.first().map(|w| l.nodes[*w].op) else {
            return Ok(Some(Vec::new()));
        };
        let from = session.changes.partition_point(|e| e.0 <= last);
        let mut ids: Vec<&'a str> = Vec::new();
        for n in session.changes[from..]
            .iter()
            .map(|e| &l.nodes[e.1 as usize])
        {
            match n.item {
                _ if n.op != op => {}
                Some(i) => ids.push(l.items[i].id.as_str()),
                // A writer per document changed what every item reads.
                None => return Ok(None),
            }
        }
        ids.sort_unstable();
        ids.dedup();
        Ok(Some(ids))
    }

    /// Per document: an item array the operator declared, on the item `id`, with its
    /// contributions folded in; `None` where nothing wrote it there (#896: one item's value,
    /// found by the item, not a pass over every writer).
    pub fn at(&mut self, name: &str, id: &str) -> Result<Option<Val>, OpError> {
        let k = self.declared(name)?;
        let (node, l) = (self.node, self.l);
        let Bound::Array {
            name,
            writers,
            contributions,
        } = &node.reads[k]
        else {
            return Ok(None);
        };
        let (Some(&i), Some(op)) = (l.index.get(id), writers.first().map(|w| l.nodes[*w].op))
        else {
            return Ok(None);
        };
        let Some(w) = l.item_nodes.get(i).find(|n| l.nodes[*n].op == op) else {
            return Ok(None);
        };
        let own = contributions
            .iter()
            .filter(|(_, cn)| l.nodes[*cn].item == Some(i));
        self.fold(name, w, own).map(Some)
    }

    /// This node's own last result for `own`, one of its writes, in the session's own frame;
    /// `None` before it ran and in a clean evaluation (#896).
    pub fn last(&self, own: &str) -> Option<Val> {
        let k = self.sop.op.writes.iter().position(|w| w == own)?;
        let live = self.session.mode == super::Mode::Live && self.node.err.is_none();
        (live && self.node.has_run)
            .then(|| self.node.out.get(k).cloned())
            .flatten()
    }

    pub fn last_of_same_arrays(&self, own: &str) -> Option<Val> {
        let ran = self.node.last_run;
        let item = self.node.item.map(|i| &self.l.items[i]);
        let same = self.session.arrays_at <= ran
            && item.is_none_or(|i| i.changed_at.iter().all(|e| *e <= ran));
        self.last(own).filter(|_| same)
    }

    /// `parent`: on the item's parent, what this operator wrote there to `own`, one of its
    /// writes; `None` for an item without a parent.
    pub fn parent(&mut self, own: &str) -> Result<Option<Val>, OpError> {
        let k = self.declared("parent")?;
        if !self.sop.op.writes.iter().any(|w| w == own) {
            return Err(OpError {
                code: "undeclared_read",
                path: self.path(),
                read: Some(format!("parent:{own}")),
                actual: None,
            });
        }
        match &self.node.reads[k] {
            Bound::Parent(Some(p)) => Ok(Some(self.output(&self.l.nodes[*p], own)?)),
            _ => Ok(None),
        }
    }

    /// `t`: the time in flicks; in a step, the step's time.
    pub fn t(&mut self) -> Result<i64, OpError> {
        if let Some(step) = &self.step {
            return Ok(step.time);
        }
        self.declared("t")?;
        Ok(self.session.t)
    }

    /// `view(<input>)`: one of the six view inputs.
    pub fn view(&mut self, input: &str) -> Result<&'a Value, OpError> {
        // The operator's own read term, where it declared one, saves writing it out again.
        let sop = self.sop;
        match sop.op.reads.iter().find(|r| view_input(r) == Some(input)) {
            Some(term) => self.declared(term)?,
            None => self.declared(&format!("view({input})"))?,
        };
        let k = VIEW_INPUTS.iter().position(|v| *v == input).unwrap_or(0);
        Ok(&self.session.view[k])
    }

    /// `view(locale)`, as a BCP 47 tag.
    pub fn locale(&mut self) -> Result<&'a str, OpError> {
        Ok(self.view("locale")?.as_str().unwrap_or("en"))
    }

    /// `view(reduced_motion)`.
    pub fn reduced_motion(&mut self) -> Result<bool, OpError> {
        Ok(self.view("reduced_motion")?.as_bool().unwrap_or(false))
    }

    /// `look`: the look's tokens.
    pub fn look(&mut self) -> Result<&'a Tokens, OpError> {
        self.declared("look")?;
        Ok(&self.session.look)
    }

    /// `seed`: the document's seed.
    pub fn seed(&mut self) -> Result<&'a Value, OpError> {
        self.declared("seed")?;
        Ok(&self.l.seed)
    }

    /// `reading`: the data from outside the document the session holds.
    pub fn outside(&mut self) -> Result<&'a Outside, OpError> {
        self.declared("reading")?;
        Ok(&self.session.outside)
    }

    /// The build's outline sources (#443): the core's `outline.source@1`, which `extrude` reads
    /// outlines through without naming the module that fills a form.
    pub fn outlines(&self) -> &'a [crate::registry::SealedOutline] {
        &self.sealed.outlines
    }

    /// The build's module fills (#226): the deforms and kinds scene3d runs and draws for the
    /// modules that fill them, without naming those modules.
    pub fn fills(&self) -> &'a [crate::contributed::Sealed] {
        &self.sealed.fills
    }

    /// `table:<name>`: a table's value.
    pub fn table<T: Any + Send + Sync>(&mut self, name: &str) -> Result<Arc<T>, OpError> {
        self.declared(&format!("table:{name}"))?;
        self.tables
            .get(name)
            .and_then(|(v, _)| v.clone().downcast::<T>().ok())
            .ok_or_else(|| OpError::new("table_missing", name))
    }

    /// `earlier(<array>)`: in a step, the array as earlier steps left it before this time.
    pub fn earlier(&mut self, name: &str) -> Result<Option<Val>, OpError> {
        self.declared(&format!("earlier({name})"))?;
        Ok(self
            .step
            .as_ref()
            .and_then(|s| s.earlier.get(name).cloned()))
    }

    /// In a step, what this operator's own array held after its last step: its carried state.
    pub fn carried(&self, own: &str) -> Option<Val> {
        let step = self.step.as_ref()?;
        if !self.sop.op.writes.iter().any(|w| w == own) {
            return None;
        }
        step.current.get(own).cloned()
    }

    /// In a step, what the step log shows of it: its count and the other count it read.
    pub fn note_step(&mut self, count: i64, read: i64) {
        self.noted = Some((count, read));
    }

    /// Writes one of the operator's own arrays.
    pub fn write(&mut self, name: &str, value: Val) -> Result<(), OpError> {
        match self.sop.op.writes.iter().position(|w| w == name) {
            Some(k) => {
                self.out[k] = value;
                Ok(())
            }
            None => Err(OpError::new("not_own_array", name)),
        }
    }
}

/// The value at `path` inside `base`, made where missing.
pub(super) fn slot_at<'v>(base: &'v mut Value, path: &[String]) -> &'v mut Value {
    let mut at = base;
    for step in path {
        let index = step
            .parse::<usize>()
            .ok()
            .filter(|i| at.as_array().is_some_and(|list| *i < list.len()));
        if let Some(i) = index {
            at = &mut at.as_array_mut().expect("an array")[i];
            continue;
        }
        // #222: a channel keying an entry of a list the item doesn't hold yet (a path build's
        // `ops/0/trim/end` on a shape with no ops) starts that list.
        if let (Value::Null, Ok(i)) = (&*at, step.parse::<usize>()) {
            *at = Value::Array(vec![Value::Null; i + 1]);
            at = &mut at.as_array_mut().expect("an array")[i];
            continue;
        }
        if !at.is_object() {
            *at = Value::Object(serde_json::Map::new());
        }
        at = at
            .as_object_mut()
            .expect("made an object")
            .entry(step.clone())
            .or_insert(Value::Null);
    }
    at
}

pub(super) fn add_into(slot: &mut Value, value: &Value) {
    match (slot, value) {
        (Value::Array(xs), Value::Array(ys)) => {
            for (x, y) in xs.iter_mut().zip(ys) {
                add_into(x, y);
            }
        }
        (slot, value) => {
            let sum = slot.as_f64().unwrap_or(0.0) + value.as_f64().unwrap_or(0.0);
            *slot = serde_json::json!(sum);
        }
    }
}
