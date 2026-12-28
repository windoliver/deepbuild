use std::path::{Path, PathBuf};
use std::process::Command;

pub struct Folder(PathBuf);

impl Folder {
    pub fn new(tag: &str) -> Folder {
        let path = std::env::temp_dir().join(format!(
            "deep-acceptance-2663-{tag}-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&path);
        std::fs::create_dir_all(&path).expect("a temporary folder");
        Folder(path)
    }

    pub fn join(&self, name: &str) -> PathBuf {
        self.0.join(name)
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

pub fn ffmpeg(args: &[&str]) {
    let brewed = Path::new("/opt/homebrew/bin/ffmpeg");
    let tool = if brewed.exists() {
        brewed
    } else {
        Path::new("ffmpeg")
    };
    let made = Command::new(tool)
        .args(["-hide_banner", "-loglevel", "error", "-nostdin", "-y"])
        .args(args)
        .output();
    match made {
        Ok(o) if o.status.success() => {}
        Ok(o) => panic!(
            "BLOCKED: the fixture recipe `ffmpeg {}` failed: {}",
            args.join(" "),
            String::from_utf8_lossy(&o.stderr)
        ),
        Err(e) => panic!("BLOCKED: ffmpeg, which makes this suite's clips, can't be started: {e}"),
    }
}

pub fn h264_film(
    folder: &Folder,
    name: &str,
    (w, h): (usize, usize),
    seconds: f64,
    bitrate: &str,
) -> PathBuf {
    let out = folder.join(name);
    let source = format!("testsrc2=size={w}x{h}:rate=30:duration={seconds}");
    let buffer = format!("{}k", 2 * bitrate.trim_end_matches('k').parse::<u32>().unwrap_or(1000));
    ffmpeg(&[
        "-f", "lavfi", "-i", &source, "-an", "-c:v", "libx264", "-preset", "veryfast",
        "-pix_fmt", "yuv420p", "-b:v", bitrate, "-maxrate", bitrate, "-bufsize", &buffer,
        out.to_str().expect("a UTF-8 path"),
    ]);
    out
}
