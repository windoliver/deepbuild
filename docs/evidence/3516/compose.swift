import AppKit
import Foundation

let dir = CommandLine.arguments[1]
let outDir = CommandLine.arguments[2]
let fps = 30.0
let runMs = 13000.0

struct Build {
    let name: String
    let label: String
    let frames: [Double]
    let pictures: [(Double, NSImage)]
    let firstSlotMs: Double
    let changeMs: Double
    let holdFrames: Int
    let lateMs: Double
}

func load(_ build: String, _ label: String) -> Build {
    let data = try! Data(contentsOf: URL(fileURLWithPath: "\(dir)/report-\(build).json"))
    let r = try! JSONSerialization.jsonObject(with: data) as! [String: Any]
    let frames = r["frames"] as! [[String: Any]]
    let at = frames.map { $0["at_ms"] as! Double }
    let F = 705_600_000.0
    let U = 10 * F
    var firstSlot = -1.0, change = -1.0, hold = 0, late = 0.0
    var firstIndex = -1
    for (i, f) in frames.enumerated() {
        guard let slot = (f["slots"] as! [[String: Any]]).first else { continue }
        let viewT = slot["view_t"] as! Double
        let t = slot["t"] as! Double
        if firstIndex < 0 { firstIndex = i; firstSlot = at[i]; continue }
        if viewT < U { hold += 1 }
        if t >= U && change < 0 { change = at[i]; late = (viewT - U) * 1000 / F }
    }
    let captures = r["captures"] as! [[String: Any]]
    let pictures = captures.map { c -> (Double, NSImage) in
        (at[c["frame"] as! Int], NSImage(contentsOfFile: c["file"] as! String)!)
    }
    return Build(name: build, label: label, frames: at, pictures: pictures, firstSlotMs: firstSlot,
                 changeMs: change, holdFrames: hold, lateMs: late)
}

let builds = [load("before", "Before: main's view rule"), load("after", "After: this PR")]

let W = 1280.0, H = 720.0
let colW = 560.0, picW = 480.0, picH = 360.0
let ink = NSColor(white: 0.12, alpha: 1), muted = NSColor(white: 0.42, alpha: 1)
let ground = NSColor(white: 0.97, alpha: 1)
let warm = NSColor(calibratedRed: 0.85, green: 0.33, blue: 0.1, alpha: 1)
let cool = NSColor(calibratedRed: 0.1, green: 0.5, blue: 0.35, alpha: 1)

func text(_ s: String, _ x: Double, _ y: Double, _ size: Double, _ color: NSColor, bold: Bool = false, mono: Bool = false) {
    let font: NSFont = mono ? .monospacedDigitSystemFont(ofSize: size, weight: bold ? .semibold : .regular)
                            : .systemFont(ofSize: size, weight: bold ? .semibold : .regular)
    (s as NSString).draw(at: NSPoint(x: x, y: H - y - size), withAttributes: [.font: font, .foregroundColor: color])
}

func rect(_ x: Double, _ y: Double, _ w: Double, _ h: Double, _ color: NSColor) {
    color.setFill()
    NSRect(x: x, y: H - y - h, width: w, height: h).fill()
}

func render(_ tMs: Double, final: Bool) -> NSBitmapImageRep {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(W), pixelsHigh: Int(H), bitsPerSample: 8,
                               samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
                               bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    rect(0, 0, W, H, ground)
    text("#3516: a 3D box held until 10 s, then jumping. The real app's window, on a 120 Hz display.", 40, 22, 20, ink, bold: true)
    text("Pictures: each build's own window, read back from its drawable when a new 3D frame reached the screen. Counts: every frame the window drew.", 40, 52, 13, muted)
    text(String(format: "run time %5.2f s", min(tMs, runMs) / 1000), W - 210, 22, 18, ink, mono: true)
    for (i, b) in builds.enumerated() {
        let x0 = 40 + Double(i) * (colW + 80)
        text(b.label, x0, 86, 17, ink, bold: true)
        let shown = b.pictures.last { $0.0 <= tMs }
        if let (_, image) = shown {
            image.draw(in: NSRect(x: x0, y: H - 116 - picH, width: picW, height: picH))
        } else {
            rect(x0, 116, picW, picH, NSColor(white: 0.85, alpha: 1))
            text("first 3D frame still drawing", x0 + 130, 116 + picH / 2 - 8, 15, muted)
        }
        NSColor(white: 0.6, alpha: 1).setStroke()
        NSBezierPath(rect: NSRect(x: x0, y: H - 116 - picH, width: picW, height: picH)).stroke()
        let drawn = b.frames.filter { $0 <= tMs }.count
        let lit = b.frames.contains { $0 <= tMs && $0 > tMs - 1000 / fps }
        let y1 = 116 + picH + 22
        rect(x0, y1 + 4, 16, 16, lit ? warm : NSColor(white: 0.85, alpha: 1))
        text("window frames drawn so far:", x0 + 26, y1 + 2, 15, ink)
        text("\(drawn)", x0 + 238, y1 - 4, 26, i == 0 ? warm : cool, bold: true, mono: true)
        let y2 = y1 + 46
        rect(x0, y2, picW, 34, .white)
        let scale = picW / runMs
        for f in b.frames where f <= tMs { rect(x0 + f * scale, y2, 1, 34, warm.withAlphaComponent(0.55)) }
        if b.firstSlotMs >= 0 && b.firstSlotMs <= tMs { rect(x0 + b.firstSlotMs * scale - 1, y2 - 6, 2, 46, ink) }
        if b.changeMs >= 0 && b.changeMs <= tMs { rect(x0 + b.changeMs * scale - 1, y2 - 6, 2, 46, ink) }
        rect(x0 + min(tMs, runMs) * scale, y2 - 3, 1, 40, muted)
        for s in stride(from: 0.0, through: 13.0, by: 1.0) {
            text(String(format: "%.0f", s), x0 + s * 1000 * scale - 3, y2 + 40, 10, muted, mono: true)
        }
        text("One tick a window frame. Dark lines: the first 3D frame, and the change at 10 s.", x0, y2 + 58, 11, muted)
        text("Ticks before the first line: frames while the first 3D frame draws, as on main.", x0, y2 + 74, 11, muted)
        if final || tMs >= b.changeMs + 300 {
            text(String(format: "%d window frames over the hold (first 3D frame to 10 s)", b.holdFrames), x0, y2 + 96, 14, ink, bold: true)
            text(String(format: "The change on screen %.1f ms after 10 s on the view's clock", b.lateMs), x0, y2 + 116, 14, ink, bold: true)
        }
    }
    NSGraphicsContext.restoreGraphicsState()
    return rep
}

func save(_ rep: NSBitmapImageRep, _ path: String) {
    try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
}

let frameCount = Int((runMs + 1500) / 1000 * fps)
for k in 0..<frameCount {
    autoreleasepool {
        save(render(Double(k) * 1000 / fps, final: false), String(format: "\(outDir)/f%05d.png", k))
    }
}
save(render(runMs, final: true), "\(outDir)/final.png")
for b in builds { print(b.name, b.frames.count, b.holdFrames, b.lateMs, b.firstSlotMs, b.changeMs) }
