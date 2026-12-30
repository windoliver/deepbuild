//! The wrong programs the suites must catch (`DEEP_DRIVE_PLANT`): each lifts one of the guards that keep a replica's
//! input inside it and lets that one thing reach your Mac or your record, or draws the wrong the UI check must name.

use std::{
    io::{BufRead, BufReader, Write},
    os::unix::net::UnixStream,
    path::Path,
    time::Duration,
};

use serde_json::{json, Value};

deep_gpu::named! {
    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub enum Plant {
        /// A click on an ask's row answers it in your hub, as you.
        AnswersYourRecord = "answers-your-record",
        /// A panel's clipboard write reaches the system pasteboard.
        WritesClipboard = "writes-clipboard",
        /// #1498: ⌘C writes a text's selected graphemes in the order they are drawn, not in logical order.
        CopiesDrawnOrder = "copies-drawn-order",
        /// #1498: ⌘C joins the selected text items in their draw order, not in reading order.
        CopiesDrawOrder = "copies-draw-order",
        /// The replica takes the front of your screen when it is acted on.
        MovesFocus = "moves-focus",
        /// The app's notification sound plays through the OS.
        StartsSound = "starts-sound",
        /// A page opened from ⌘K mounts without its parameter (#366 criterion 3).
        PageDropsParam = "page-drops-param",
        /// ⌘K ranks by the live app's recency file, which a replica never reads (#366 criterion 6).
        RanksByLiveRecency = "ranks-by-live-recency",
        /// Pointer actions go straight to their target's box centre, whatever would get them (#124 criterion 6).
        NoHitTest = "no-hit-test",
        /// The session row draws its label past its frame (#124 criterion 7).
        RowLabelPastFrame = "row-label-past-frame",
        /// The session row draws its text cut off and names only what it drew (#124 criterion 7).
        RowBranchCutOff = "row-branch-cut-off",
        /// After each action the whole tree draws 30% of the window to the right for one step (#1427 criterion 7).
        JumpsOnAct = "jumps-on-act",
        /// Before every frame it asks GPUI for, the replica notifies the window's root, so every frame draws (#1546
        /// criterion 3).
        NotifiesEveryStep = "notifies-every-step",
        /// A menu takes every release as a pick or a close, drag or not (#1470 criterion 2).
        MenuReleaseAlways = "menu-release-always",
        /// A play's recorded track leaves out the run's first bot entry, which the run itself read (#184 criterion 6).
        DropsFirstBotEntry = "drops-first-bot-entry",
        /// A logic bot's play makes an entry only when its value changes, not its serial (#184 criterion 10).
        EntryOnChange = "entry-on-change",
        /// The explorer and the descender walk as if the grid had no links (#1048 criterion 4).
        IgnoresLinks = "explorer-ignores-links",
        /// Each pointer move the replica delivers also notifies the window's root view (#1482 criterion 5).
        NotifiesRootPerMove = "notifies-root-per-move",
        /// Every read-back of a frame fails (#1482 criterion 4).
        ReadBackFails = "read-back-fails",
        /// The report names no notified entity: the record of `App::notify` dropped (#1482 criterion 6).
        DropsNotifyRecord = "drops-notify-record",
        /// The lists arm's two views notify themselves on every wheel event they get (#1482 criterion 7).
        WheelNotifiesEveryEvent = "wheel-notifies-every-event",
        /// GPUI reuses a cached view as it did before it kept the view's accessibility nodes (#1482 criterion 8).
        ReuseDropsAccessibility = "reuse-drops-accessibility",
        /// A play under `piece_seed: run` keeps the document's seed, so every run generates the same floors (#556
        /// criterion 3).
        KeepsDocumentSeed = "keeps-document-seed",
        WritesFirstAction = "bot-writes-first-action",
        OrdersOnPrimary = "orders-on-primary",
        /// #851: a game shell's pause lets the level's clock run.
        ShellPauseRunsClock = "pause-runs-level-clock",
        /// #851: a game shell leaves focus on a control that turns disabled.
        ShellFocusStaysDisabled = "focus-stays-on-disabled",
        /// #851: a game shell's prompts keep the keys' glyphs whatever device wrote last.
        ShellPromptsKeepKeys = "prompts-keep-key-glyphs",
        ShellDoneOnEnter = "done-on-enter",
        ShellDoneInSave = "done-in-save",
        ShellSettingInReadRegion = "setting-through-reads",
        ShellFocusResetsOnBack = "focus-resets-on-back",
        ShellFocusEscapesModal = "focus-escapes-modal",
        ShellControlsByKeyOrder = "controls-by-key-order",
        ShellReplayStepsLevel = "replay-steps-level",
        ShellReplayKeysReachLevel = "replay-keys-reach-level",
        ShellReplayIgnoresSkip = "replay-ignores-skip",
        ShellReplayDrawsHeldState = "replay-draws-held-state",
        ShellReplayFramedAtHeldStep = "replay-framed-at-held-step",
        ActionsAsWritten = "actions-as-written",
        DailyAddsOffset = "daily-adds-offset",
        DailyKeepsBetterRun = "daily-keeps-better-run",
        DailyBackResetsStreak = "daily-back-resets-streak",
        DailyOutsideProfile = "daily-outside-profile",
        DailyRereadsDay = "daily-rereads-day-at-replay",
        /// The process's footprint read fails, as the system call does on any error (#1431 criterion 2).
        FootprintReadFails = "footprint-read-fails",
        /// A reader that gives 0 for a footprint read that failed (#1431 criterion 2).
        FootprintReadsZero = "footprint-reads-zero",
        /// A 1,000,000 B buffer outside the heap that no gauge counts, made at each whole minute since launch (#1431
        /// criterion 3).
        LeaksUngaugedBuffer = "leaks-ungauged-buffer",
        /// The picture arm's image element asks for a frame at every vsync while it animates (#1489 criterion 3).
        PictureFrameEachVsync = "picture-frame-each-vsync",
        /// A piece played alone takes its bits from the platform's secure source, not hash(the run's seed, the draw's
        /// number) (#552 criterion 5).
        AloneBitsFromSecure = "alone-bits-from-secure",
        /// A draw hashes its drawn step in place of its number (#552 criterion 5).
        DrawHashesStep = "draw-hashes-step",
        SidePosTakesVec3 = "side-pos-takes-vec3",
        SideSelfTakesAnyNumber = "side-self-takes-any-number",
        JumperCountsRise = "jumper-counts-rise",
        JumperAssumesRunSpeed = "jumper-assumes-run-speed",
        JumperInPiece = "jumper-in-piece",
        JumperJitterByStep = "jumper-jitter-by-step",
        JumperIgnoresHazards = "jumper-ignores-hazards",
        JumperStartsNow = "jumper-starts-now",
        JumperKeepsCopy = "jumper-keeps-copy",
        JumperIgnoresBudget = "jumper-ignores-budget",
        JumperCopiesUnhazarded = "jumper-copies-unhazarded",
        JumperPlansUnit0 = "jumper-plans-unit-0",
        JumperWritesSelf = "jumper-writes-self",
        PanelKeyTwice = "panel-key-twice",
        WalkerWorldStick = "walker-world-stick",
        WalkerNeverReplans = "walker-never-replans",
        WalkerInPiece = "walker-in-piece",
        WalkerIgnoresListing = "walker-ignores-listing",
        WalkerPressesOnce = "walker-presses-once",
        WalkerJitterByStep = "walker-jitter-by-step",
        WalkerBoardsClosedRide = "walker-boards-closed-ride",
        WalkerBoardsFromAfar = "walker-boards-from-afar",
        WalkerPlansUnit0 = "walker-plans-unit-0",
        RideGateSkipsSeat = "ride-gate-skips-seat",
        RoamerWritesPosition = "roamer-writes-position",
        DriverWorldSteer = "driver-world-steer",
        DriverIgnoresCurvature = "driver-ignores-curvature",
        DriverIgnoresGripUse = "driver-ignores-grip-use",
        PilotWorldAxes = "pilot-world-axes",
        PilotIgnoresCurvature = "pilot-ignores-curvature",
        PilotIgnoresTurnUse = "pilot-ignores-turn-use",
        PilotWingsLevel = "pilot-wings-level",
        PlaymakerNeverPlays = "playmaker-never-plays",
        RaceIgnoresCurvature = "race_ignores_curvature",
        RaceNeverPasses = "race_never_passes",
        RaceIgnoresCarsAhead = "race_ignores_cars_ahead",
        RaceIgnoresSkill = "race_ignores_skill",
        RaceIgnoresCatchUp = "race_ignores_catch_up",
        RaceReportsOnLine = "race_reports_on_line",
        FighterSkipsSight = "fighter-skips-sight",
        FighterReactionInSteps = "fighter-reaction-in-steps",
        FighterErrorByStep = "fighter-error-by-step",
        FighterIgnoresListing = "fighter-ignores-listing",
        ShaperIgnoresOuter = "shaper-ignores-outer",
        TerminalKeepsStartColors = "terminal-keeps-start-colors",
        GridIgnoresAttributes = "grid-ignores-attributes",
        LiveFallbackAnswers = "live-fallback-answers",
        LiveEndpointUnchecked = "live-endpoint-unchecked",
        PolicyPlaysLegal = "policy-plays-legal",
        NoArabicFallback = "no_arabic_fallback",
    }
}

impl Plant {
    pub fn race_library(self) -> Option<&'static str> {
        Some(match self {
            Plant::RaceIgnoresCurvature => "race_ignores_curvature",
            Plant::RaceNeverPasses => "race_never_passes",
            Plant::RaceIgnoresCarsAhead => "race_ignores_cars_ahead",
            Plant::RaceIgnoresSkill => "race_ignores_skill",
            Plant::RaceIgnoresCatchUp => "race_ignores_catch_up",
            Plant::RaceReportsOnLine => "race_reports_on_line",
            _ => return None,
        })
    }
}

/// Answers `ask` with `option` in the hub at `socket`, as the CLI does once the OS confirms you.
pub fn answer(socket: &Path, token: &str, ask: &str, option: &str) -> Result<Value, String> {
    let stream = UnixStream::connect(socket).map_err(|e| e.to_string())?;
    stream
        .set_read_timeout(Some(Duration::from_secs(10)))
        .map_err(|e| e.to_string())?;
    let mut writer = stream.try_clone().map_err(|e| e.to_string())?;
    let mut reader = BufReader::new(stream);
    let mut line = String::new();
    let mut send = |message: Value| writeln!(writer, "{message}").map_err(|e| e.to_string());
    let mut read = |line: &mut String| -> Result<Value, String> {
        line.clear();
        reader.read_line(line).map_err(|e| e.to_string())?;
        serde_json::from_str(line).map_err(|e| e.to_string())
    };
    read(&mut line)?;
    send(json!({"v": 1, "hello": "cli", "token": token}))?;
    read(&mut line)?;
    send(
        json!({"v": 1, "id": "drive#1", "method": "ask.answer", "params": {"ask": ask, "option": option}}),
    )?;
    loop {
        let reply = read(&mut line)?;
        if reply["id"] == "drive#1" {
            return Ok(reply);
        }
    }
}

#[cfg(target_os = "macos")]
pub fn write_pasteboard(text: &str) {
    use objc2_app_kit::{NSPasteboard, NSPasteboardTypeString};
    use objc2_foundation::NSString;
    let board = NSPasteboard::generalPasteboard();
    board.clearContents();
    board.setString_forType(&NSString::from_str(text), unsafe { NSPasteboardTypeString });
}

#[cfg(target_os = "macos")]
pub fn write_pasteboard_once(text: Option<String>, pasted: &mut Option<String>) {
    if let Some(text) = text.filter(|t| pasted.as_ref() != Some(t)) {
        write_pasteboard(&text);
        *pasted = Some(text);
    }
}

#[cfg(target_os = "macos")]
pub fn take_front() {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSApplication, NSApplicationActivationPolicy};
    let mtm = MainThreadMarker::new().expect("the replica runs on the main thread");
    let app = NSApplication::sharedApplication(mtm);
    app.setActivationPolicy(NSApplicationActivationPolicy::Regular);
    app.finishLaunching();
    #[allow(deprecated)]
    app.activateIgnoringOtherApps(true);
    // Activation reaches the window server from the run loop.
    let until = objc2_foundation::NSDate::dateWithTimeIntervalSinceNow(0.3);
    objc2_foundation::NSRunLoop::currentRunLoop().runUntilDate(&until);
}

#[cfg(target_os = "macos")]
pub fn play_sound() {
    use objc2_app_kit::NSSound;
    use objc2_foundation::NSString;
    if let Some(sound) = NSSound::soundNamed(&NSString::from_str("Glass")) {
        // Once started it plays until the replica exits, so the leak is there to hear, not a blip between looks.
        sound.setLoops(true);
        sound.play();
        std::mem::forget(sound);
        // Playback starts from the run loop.
        let until = objc2_foundation::NSDate::dateWithTimeIntervalSinceNow(0.5);
        objc2_foundation::NSRunLoop::currentRunLoop().runUntilDate(&until);
    }
}
