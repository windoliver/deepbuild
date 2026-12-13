//! Issue #518: the encode job kind's tools as an export knows them (Export: encode job). The
//! build's own come first, today's encoders as the kind's first tools: the platform's encoder and
//! our PNG sequence writer, each this binary's own encode tool process. After them come the tools
//! the hub holds from installed plug-ins (the scenario's `job_tools`), each a program of its own.
//! A document names a codec and the first tool that registers it encodes; it names a tool only
//! when its brief pins that tool. A codec no tool registers is BLOCKED before a frame is drawn.

use std::path::PathBuf;

use deep_gpu::degradations::{Kind, Row};
use serde_json::{json, Value};

use super::Job;
use crate::hub::Hub;

/// How a tool runs.
#[derive(Clone, Debug)]
pub enum Run {
    /// This build's own encode tool, a copy of this binary; a test tool's stub open answers this
    /// many milliseconds after it is asked.
    Own(Option<u64>),
    /// A plug-in's program, as its host runs a `run {dir, entry}` tool: the command and its folder.
    Program { argv: Vec<String>, cwd: PathBuf },
}

/// One tool of the job kind `encode`, as `deep.registerJobTool` holds it.
#[derive(Clone, Debug)]
pub struct Tool {
    /// name@version.
    pub id: String,
    pub codecs: Vec<String>,
    pub hardware: bool,
    /// The most frames its encoder holds at once.
    pub frame_delay: u8,
    pub run: Run,
    /// A test tool encodes only for an export whose brief pins it.
    pub pinned_only: bool,
    /// It takes each frame as a slot of the export's ring of GPU surfaces, not as a copy.
    pub surface: bool,
    pub registers_surface: bool,
}

#[derive(Clone, Debug, Default)]
pub struct Registered {
    pub tools: Vec<Tool>,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub attach_fails: Option<String>,
}

const ATTACH_FAILS: &str = "surface_attach_fails";

pub(crate) fn faults(fault: &Value) -> bool {
    fault.get(ATTACH_FAILS).is_some()
}

fn copied(tool: &Tool) -> Row {
    Row::new(
        Kind::EncodeFallback,
        "copy",
        format!(
            "{} registers surface input, and its frames reached it by a copy through memory",
            tool.id
        ),
    )
}

impl Tool {
    /// The tool's name and version, as the receipt's `encoder` gives them.
    pub(crate) fn name_version(&self) -> (&str, &str) {
        self.id.split_once('@').unwrap_or((&self.id, ""))
    }

    /// The frames an export may hand it that it hasn't let go of: `frame_delay` + 2.
    pub(crate) fn window(&self) -> usize {
        usize::from(self.frame_delay) + 2
    }

    fn own(id: &str, codecs: &[&str], hardware: bool, stub_open_ms: Option<u64>) -> Tool {
        Tool {
            id: id.into(),
            codecs: codecs.iter().map(|c| c.to_string()).collect(),
            hardware,
            frame_delay: 0,
            run: Run::Own(stub_open_ms),
            pinned_only: stub_open_ms.is_some(),
            surface: false,
            registers_surface: false,
        }
    }
}

/// The platform's encoder as a tool: VideoToolbox on macOS, which is where a build has one.
const PLATFORM: &str = "videotoolbox@1.0.0";
/// Our own PNG sequence writer as a tool.
const PNG_SEQUENCE: &str = "png-sequence@1.0.0";
const PLATFORM_CODECS: [&str; 3] = ["h264", "hevc", "prores_4444"];
const OPENH264: &str = "openh264@2.7.0";
const AAC_TOOL: &str = if cfg!(target_os = "macos") {
    "audiotoolbox@1.0.0"
} else {
    "ffmpeg-aac@8.1.4"
};

/// Whether a codec's tool reads the conversion pass's NV12 planes: a 4:2:0 codec. An alpha codec
/// and a PNG sequence take the BGRA8 frame itself.
pub(crate) fn yuv420(codec: &str) -> bool {
    matches!(codec, "h264" | "hevc" | "av1" | "vp9")
}

/// Today's encoders, the kind's first tools on this machine.
fn first_party() -> Vec<Tool> {
    let mut tools = Vec::new();
    if cfg!(target_os = "macos") {
        let mut platform = Tool::own(PLATFORM, &PLATFORM_CODECS, true, None);
        (platform.surface, platform.registers_surface) = (true, true);
        tools.push(platform);
    }
    if cfg!(target_os = "linux") {
        tools.push(Tool::own(OPENH264, &["h264"], false, None));
    }
    tools.push(Tool::own(PNG_SEQUENCE, &["png_seq"], false, None));
    tools
}

#[cfg(target_os = "linux")]
fn aac_tool_here() -> bool {
    deep_codecs::linux::aac_tool().is_some()
}

#[cfg(not(target_os = "linux"))]
fn aac_tool_here() -> bool {
    cfg!(target_os = "macos")
}

#[cfg(target_os = "linux")]
fn waits(tool: &Tool) -> Option<Value> {
    let d = deep_codecs::linux::download().filter(|d| tool.id == OPENH264 && !d.fetched())?;
    let (url, bytes, sha256, to) = (&d.url, d.bytes, d.sha256, d.to.to_string_lossy());
    Some(json!({"kind": "unblock", "about": "openh264",
        "ask": format!("fetch Cisco's OpenH264 {url} ({bytes} bytes, SHA-256 {sha256}) to {to}, so this machine encodes H.264; or export a PNG sequence (video.codec png_seq), which needs no download"),
        "download": {"url": url, "bytes": bytes, "sha256": sha256, "to": to}}))
}

#[cfg(not(target_os = "linux"))]
fn waits(_: &Tool) -> Option<Value> {
    None
}

pub(super) fn ready(job: &Job, tool: &Tool) -> Result<(), Value> {
    if let Some(ask) = waits(tool) {
        let what = format!(
            "H.264 here is encoded by OpenH264, which waits on its download {}",
            ask["download"]["url"]
        );
        return Err(
            json!({"outcome": "blocked", "state": "BLOCKED", "code": "openh264_not_fetched", "codec": job.codec,
            "frames_drawn": 0, "frames_hashed": 0, "asks": [ask],
            "issues": [{"code": "openh264_not_fetched", "severity": "error", "codec": job.codec, "what": what}]}),
        );
    }
    if job.audio_codec == "aac" && job.codec != "png_seq" && !aac_tool_here() {
        let mut blocked = no_tool("aac");
        blocked["asks"] = json!([{"kind": "unblock", "about": AAC_TOOL,
            "ask": format!("put the AAC tool {AAC_TOOL} back beside the canvas core, or export the sound as audio.codec pcm, which needs no tool")}]);
        return Err(blocked);
    }
    Ok(())
}

/// The native test tools of the `test-encode-tools` build (#518's acceptance README): the
/// platform's H.264 tool behind a stub open that answers 2.0 s after it is asked, or at once.
#[cfg(feature = "test-encode-tools")]
fn test_tools() -> Vec<Tool> {
    let mut tools = vec![
        Tool::own("test-open-2s@1.0.0", &["h264"], true, Some(2_000)),
        Tool::own("test-open-0s@1.0.0", &["h264"], true, Some(0)),
    ];
    // This binary run as `test-encode-tool` with a plan (export/test_tools.rs): AV1 writers that
    // take the conversion pass's planes by copy, and on macOS PNG sequence writers that take
    // GPU surfaces.
    let av1 = ["av1", "av1_drops", "av1_bt601"].map(|plan| (plan, "av1", 0, false));
    let surface =
        ["frames", "red_before", "red_after", "keeps"].map(|plan| (plan, "png_seq", 2, true));
    let ids = [
        "test-av1@1.0.0",
        "test-av1-drops-100th@1.0.0",
        "test-av1-bt601@1.0.0",
        "test-frames@1.0.0",
        "test-red-before@1.0.0",
        "test-red-after@1.0.0",
        "test-keeps-slots@1.0.0",
    ];
    let exe = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("deep-show"));
    for (id, (plan, codec, frame_delay, surface)) in
        ids.into_iter().zip(av1.into_iter().chain(surface))
    {
        // A slot is an IOSurface: the tools that take one are macOS's.
        if surface && !cfg!(target_os = "macos") {
            continue;
        }
        let argv = [exe.to_string_lossy().as_ref(), "test-encode-tool", plan].map(String::from);
        tools.push(Tool {
            id: id.into(),
            codecs: vec![codec.into()],
            hardware: false,
            frame_delay,
            run: Run::Program {
                argv: argv.to_vec(),
                cwd: std::env::temp_dir(),
            },
            pinned_only: true,
            surface,
            registers_surface: surface,
        });
    }
    tools
}

#[cfg(not(feature = "test-encode-tools"))]
fn test_tools() -> Vec<Tool> {
    Vec::new()
}

/// The scenario's `job_tools`: the encode tools the hub holds from installed plug-ins, each as
/// its plug-in registered it with the command its host runs it by; `None` for a list that isn't
/// one.
pub(crate) fn parse(scenario: &serde_json::Map<String, Value>) -> Option<Registered> {
    let attach_fails = match scenario.get("fault").and_then(|f| f.get(ATTACH_FAILS)) {
        None => None,
        Some(tool) => Some(tool.as_str()?.to_string()),
    };
    let Some(list) = scenario.get("job_tools") else {
        return Some(Registered {
            tools: Vec::new(),
            attach_fails,
        });
    };
    let texts = |v: &Value| -> Option<Vec<String>> {
        let list = v.as_array()?.iter().map(|t| Some(t.as_str()?.to_string()));
        list.collect()
    };
    let tool = |t: &Value| {
        let (name, version) = t.get("tool")?.as_str()?.split_once('@')?;
        let named = !name.is_empty() && version.split('.').count() == 3;
        let tool = Tool {
            id: t.get("tool")?.as_str()?.to_string(),
            codecs: texts(t.get("codecs")?)?,
            hardware: t.get("hardware")?.as_bool()?,
            frame_delay: u8::try_from(t.get("frame_delay")?.as_u64()?)
                .ok()
                .filter(|d| *d <= 16)?,
            run: Run::Program {
                argv: texts(t.get("argv")?).filter(|a| !a.is_empty())?,
                cwd: PathBuf::from(t.get("cwd")?.as_str()?),
            },
            pinned_only: false,
            surface: false,
            registers_surface: t.get("input").and_then(Value::as_str) == Some("surface"),
        };
        let encode = named && t.get("kind").and_then(Value::as_str) == Some("encode");
        // Whichever input it registers, this build hands it each frame by a copy through memory.
        let input = matches!(
            t.get("input").and_then(Value::as_str),
            Some("surface" | "memory")
        );
        (encode && input).then_some(tool)
    };
    let tools = list.as_array()?.iter().map(tool).collect::<Option<_>>()?;
    Some(Registered {
        tools,
        attach_fails,
    })
}

/// An export that names a tool its brief didn't pin, refused at check, naming the tool.
fn unpinned(tool: &str) -> Value {
    json!({"outcome": "refused", "code": "tool_not_pinned", "tool": tool, "frames_drawn": 0,
        "why": format!("the export names the tool {tool}, which its brief doesn't pin: a document names a codec, and a tool only when its brief pins one")})
}

/// A codec this machine's decode worker can't decode: BLOCKED before a frame is drawn.
pub(crate) fn undecodable(codec: &str) -> Value {
    let what = format!("this machine's decode worker can't decode {codec}, so a delivery in it can't be checked from its own bytes");
    json!({"outcome": "blocked", "state": "BLOCKED", "code": "codec_undecodable", "codec": codec, "frames_drawn": 0, "frames_hashed": 0,
        "issues": [{"code": "codec_undecodable", "severity": "error", "codec": codec, "what": what}]})
}

/// A codec no qualified tool on this machine registers: BLOCKED before a frame is drawn.
fn no_tool(codec: &str) -> Value {
    let what = format!("no qualified encode tool on this machine registers the codec {codec}");
    json!({"outcome": "blocked", "state": "BLOCKED", "code": "no_encode_tool", "codec": codec, "frames_drawn": 0, "frames_hashed": 0,
        "issues": [{"code": "no_encode_tool", "severity": "error", "codec": codec, "what": what}]})
}

impl Hub<'_> {
    /// Every encode tool this run holds: the build's own first, then the hub's in registration
    /// order, then a test build's.
    pub(super) fn encode_tools(&self) -> Vec<Tool> {
        let mut tools = first_party();
        tools.extend(self.scenario.job_tools.tools.iter().cloned());
        tools.extend(test_tools());
        tools
    }

    pub(super) fn handed_copies(&self, tool: &Tool) {
        if tool.registers_surface {
            self.fell_back(copied(tool));
        }
    }

    pub(super) fn in_software(&self, job: &Job, tool: &Tool) -> Option<Row> {
        let tools = self.encode_tools();
        let hardware = |t: &&Tool| t.hardware && !t.pinned_only && t.codecs.contains(&job.codec);
        let first = tools.iter().find(hardware).filter(|_| !tool.hardware)?;
        Some(Row::new(
            Kind::EncodeFallback,
            "software",
            format!(
                "{} encoded {} in software, though the hardware tool {} is registered for it on this machine",
                tool.id, job.codec, first.id
            ),
        ))
    }

    pub(super) fn encode_fallbacks(&self, job: &Job, receipt: &Value) -> Vec<Row> {
        let encoder = &receipt["encoder"];
        let (Some(name), Some(version)) = (encoder["name"].as_str(), encoder["version"].as_str())
        else {
            return Vec::new();
        };
        let id = format!("{name}@{version}");
        let tools = self.encode_tools();
        let Some(tool) = tools.iter().find(|t| t.id == id) else {
            return Vec::new();
        };
        let by_copy = tool.registers_surface && receipt["handoff"] == "copy";
        let rows = by_copy.then(|| copied(tool)).into_iter();
        rows.chain(self.in_software(job, tool)).collect()
    }

    pub(crate) fn export_plan(&mut self) -> Value {
        let adapter = self.gpu3().and_then(|g| g.device().adapter.clone());
        let blocked = match adapter {
            Some(_) => None,
            None => super::bundled_adapter_removed(),
        };
        let tools = self.encode_tools();
        let first = |codec: &str| {
            let registers = |t: &&Tool| !t.pinned_only && t.codecs.iter().any(|c| c == codec);
            tools.iter().find(registers).map(|t| {
                let (name, version) = t.name_version();
                json!({"name": name, "version": version, "hardware": t.hardware, "waits": waits(t)})
            })
        };
        let (name, version) = AAC_TOOL.split_once('@').unwrap_or((AAC_TOOL, ""));
        let aac =
            aac_tool_here().then(|| json!({"name": name, "version": version, "hardware": false}));
        json!({"outcome": "planned", "adapter": adapter.as_ref().map(super::adapter_named), "blocked": blocked,
            "encoders": {"h264": first("h264"), "png_seq": first("png_seq"), "aac": aac}})
    }

    /// #231: the first encode tool that registers `codec` and takes GPU surfaces, by its ID.
    pub(crate) fn surface_tool(&self, codec: &str) -> Option<String> {
        let tools = self.encode_tools();
        let takes = |t: &&Tool| t.surface && t.codecs.iter().any(|c| c == codec);
        tools.iter().find(takes).map(|t| t.id.clone())
    }

    /// #518: an export that names a tool (`tool: name@version`) names one its brief pins
    /// (`brief: {tools}`), or it is refused before anything else is read.
    pub(super) fn pinned(&self, job: &Job) -> Result<(), Value> {
        match &job.tool {
            Some(t) if !job.pins.contains(t) => Err(unpinned(t)),
            _ => Ok(()),
        }
    }

    /// The tool that encodes `job`'s codec: the one it names, else the first that registers the
    /// codec; none is BLOCKED, naming the codec.
    pub(super) fn tool_for(&self, job: &Job) -> Result<Tool, Value> {
        let tools = self.encode_tools();
        let registers = |t: &&Tool| t.codecs.contains(&job.codec);
        match &job.tool {
            Some(named) => match tools.iter().find(|t| t.id == *named) {
                Some(t) if registers(&t) => Ok(t.clone()),
                Some(_) => Err(
                    json!({"outcome": "refused", "code": "tool_codec", "tool": named, "codec": job.codec,
                    "why": format!("the tool {named} doesn't register the codec {}", job.codec)}),
                ),
                None => Err(
                    json!({"outcome": "refused", "code": "unknown_tool", "tool": named,
                    "why": format!("no encode tool {named} is registered on this machine")}),
                ),
            },
            None => tools
                .iter()
                .filter(|t| !t.pinned_only)
                .find(registers)
                .cloned()
                .ok_or_else(|| no_tool(&job.codec)),
        }
    }
}
