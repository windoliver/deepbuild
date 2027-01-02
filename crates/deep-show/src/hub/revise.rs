//! A revision's drawn form checked (#306, #387), and the revision made its session's current one:
//! what a whole revision shares with a patch to a minted document and with a document opened from
//! the record (#1721).

use super::*;
use deep_canvas::cost::Sizes;
use deep_canvas::document::{canonical_in, Canonical, CheckResult};
use deep_canvas::registry::Sealed;
use deep_canvas::schedule::with_whole_zeros;

type Check = fn(&Value, &Sealed, &Packs, &Sizes) -> CheckResult;

impl Hub<'_> {
    pub(crate) fn admit(
        &self,
        doc: &mut Value,
        expansions: &mut Vec<Expansion>,
        check: Check,
        issues: &mut Vec<Issue>,
    ) -> Option<Canonical> {
        let sealed = &self.startup.sealed;
        let kept = match canonical_in(doc, sealed.kinds_ref()) {
            Ok(kept) => kept,
            Err(e) => {
                let issue = Issue::envelope("out_of_range", e.path, Value::Null, &e.what);
                issues.push(issue);
                return None;
            }
        };
        let read: Value = serde_json::from_str(&kept.bytes).expect("canonical bytes are JSON");
        let written = std::mem::replace(doc, read);
        if !expansions.is_empty() && *doc != written {
            *expansions = check(doc, sealed, &self.packs, &Sizes::new()).expansions;
        }
        Some(kept)
    }

    /// The form that draws: `doc` with each recipe instance's derived items in its place (#306),
    /// less the items in `skipped` (#403), its check phases and, for a session on screen, its frame
    /// at `t`, run clean before it becomes current: what an operator can't evaluate is an issue of
    /// the revision too, naming the operator's module (#387). A read an operator didn't declare is
    /// the module's fault, not the document's, so it fails the frame and refuses nothing. The frame
    /// is run only while `issues`, which what it finds is added to, holds no error.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn checked_form(
        &mut self,
        doc_id: &str,
        doc: &Value,
        expansions: &[Expansion],
        skipped: &[String],
        t: i64,
        timing: Option<&mut Map<String, Value>>,
        issues: &mut Vec<Issue>,
    ) -> Value {
        let drawn = crate::packs::drawn(doc, expansions);
        let form = crate::verdict::without(&drawn, skipped);
        let mut form = self.with_named_defaults(Cow::Owned(form)).into_owned();
        issues.extend(self.unresolved_look(doc));
        if let Err(r) = self.inline_tables(&mut form) {
            issues.push(unfit_issue(r.code, r.path));
        }
        issues.extend(self.inline_vectors(&mut form));
        self.sandbox.inline_layouts(doc_id, &mut form);
        issues.extend(crate::picks::check(&form));
        issues.extend(crate::frames::unpainted_issues(doc));
        issues.extend(deep_canvas_marks::find::check(
            &form,
            self.scenario.module_planted.as_deref(),
        ));
        // #466: an operator transition's pass, checked before any frame draws it.
        issues.extend(crate::film_operator::check(&form));
        issues.extend(deep_canvas_input::point::check(&form));
        // #542: text and scroll controls' fields.
        issues.extend(deep_canvas_input::text::check(&form));
        issues.extend(self.pad_check(&form));
        issues.extend(deep_canvas_input::scroll::check(&form));
        let sources = self.startup.sealed.registry(deep_canvas::columns::REGISTRY);
        let sources = sources.map_or(&[][..], |filled| filled.entries.as_slice());
        issues.extend(deep_canvas_input::actions::check(&form, sources));
        issues.extend(deep_canvas_input::local::check(&form));
        issues.extend(deep_canvas_input::device::check(
            &form,
            &crate::input::device::admitted(),
        ));
        // #903: the tour's keys.
        issues.extend(deep_canvas_input::tour::check(&form));
        // #544: a spawn's reads of a logic item's occurrences, checked against its emits
        // before any step runs; then the logic items baked into the lists their readers read.
        if self.scenario.module_planted.as_deref() != Some("undeclared_field_reads_zero") {
            issues.extend(crate::spawn::undeclared_issues(&form));
        }
        issues.extend(self.inline_baked(&mut form));
        // #533: then each logic item's program inlined for the logic module's steps.
        self.inline_programs(&mut form);
        // Mark set columns that read a column source, resolved and narrowed by the core's
        // column view at the frame's step (#397); #538: and keyed copy's fit check, timed.
        issues.extend(self.checked_view(doc_id, &mut form, t, timing));
        if issues.iter().any(|i| i.severity == "error" && !i.carried) {
            return form;
        }
        let visible = self.doc_visible(doc_id);
        let shown = self.prompted(doc_id, &form, t);
        let prompts = shown.is_some();
        let held = Arc::new(shown.unwrap_or_else(|| std::mem::take(&mut form)));
        let held = with_whole_zeros(held);
        let (op_issues, drawing) = self.probe_held(&held, t, visible, None);
        if !prompts {
            form = Arc::unwrap_or_clone(held);
        }
        for i in op_issues.iter().filter(|i| i.code != "undeclared_read") {
            issues.push(op_issue(self, i));
        }
        if let Some(drawing) = drawing.filter(|_| op_issues.is_empty()) {
            // #499: a video image item draws its frame at the revision's time.
            let (_, pictures) = self.videos_at(doc, t, false);
            self.renderer.videos = pictures;
            if let Err(Unfit { code, path }) = self
                .renderer
                .prepare_drawing(&drawing, &self.scenario.evidence)
            {
                issues.push(unfit_issue(code, path));
            }
        }
        form
    }

    /// `row` as the newest revision of `doc`, in the current one's place unless it is refused.
    pub(crate) fn push_row(&mut self, doc: &str, row: Row) {
        super::back::push(self.revisions.entry(doc.to_string()).or_default(), row);
    }

    pub(crate) fn current_rev(&self, doc: &str) -> u64 {
        let shared = self.shared.get(doc).map(|shared| shared.current().rev);
        shared.unwrap_or_else(|| self.current(doc).map_or(0, |row| row.rev))
    }

    /// The checked revision that draws `form` becomes `doc`'s session's current one, shown at `t`.
    pub(crate) fn make_current(&mut self, doc: &str, form: Value, t: i64) {
        if !self.sessions.contains_key(doc) {
            let fresh = self.new_session(&form);
            self.sessions.insert(doc.to_string(), fresh);
        }
        // #1967: a recording this revision's cell grids play, converted at its probe.
        let readings = self.readings();
        if let Some(s) = self.sessions.get_mut(doc) {
            s.set_readings(readings);
            s.set_decoded(self.media.recordings.clone());
        }
        // #504: the session loads the played form: the drawn form with the document's input track
        // and the session's picks, shown at `t`.
        let again = self.put_form(doc, Arc::new(form)).is_some();
        self.warm_plates(doc);
        if again && self.planted(Planted::ReloadRebuildsEveryPart) {
            // Planted (#504): a revision presented again rebuilds every part, kept or cached.
            let startup = self.startup;
            self.sched = Scheduler::new(&startup.sealed, self.options());
            let fresh = self.new_session(&self.forms[doc]);
            self.sessions.insert(doc.to_string(), fresh);
        }
        self.replay(doc, t);
        self.bring_profile(doc, t);
        self.first_frames.remove(doc);
        self.asleep.remove(doc);
    }
}
