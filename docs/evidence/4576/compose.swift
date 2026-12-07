import AppKit
import Foundation

let dir = CommandLine.arguments[1]
let outDir = CommandLine.arguments[2]
let still = Int(CommandLine.arguments[3])!
let scale = 0.5
let winSize = (w: 1328.0 * scale, h: 768.0 * scale)
let pad = 16.0
let header = 34.0
let strip = 120.0
let width = pad * 3 + winSize.w * 2
let height = header + winSize.h + strip + pad * 2

func json(_ path: String) -> [String: Any] {
  let data = try! Data(contentsOf: URL(fileURLWithPath: path))
  return try! JSONSerialization.jsonObject(with: data) as! [String: Any]
}

struct Build {
  let label: String
  let windows: [String]
  let pixels: [String]
  let wall: [Double]
}

func load(_ name: String, _ label: String) -> Build {
  let c = json("\(dir)/capture-\(name)/summary.json")
  let t = json("\(dir)/timing-\(name)-1/summary.json")
  return Build(
    label: label,
    windows: (c["windows"] as! [String]).map { "\(dir)/capture-\(name)/\($0).png" },
    pixels: c["pixel_hashes"] as! [String],
    wall: (t["wall_ms"] as! [NSNumber]).map { $0.doubleValue })
}

let base = load("base", "Before: merge base 2787cb642")
let head = load("head", "After: this change")
let frames = min(base.windows.count, head.windows.count)
let maxMs = 30.0

func text(_ s: String, _ at: NSPoint, _ size: CGFloat, _ color: NSColor = .white, bold: Bool = false) {
  let font = bold ? NSFont.boldSystemFont(ofSize: size) : NSFont.monospacedSystemFont(ofSize: size, weight: .regular)
  (s as NSString).draw(at: at, withAttributes: [.font: font, .foregroundColor: color])
}

func median(_ xs: ArraySlice<Double>) -> Double {
  let s = xs.sorted()
  return s.isEmpty ? 0 : s[s.count / 2]
}

func render(_ i: Int) -> NSBitmapImageRep {
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(width), pixelsHigh: Int(height), bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  NSColor(white: 0.04, alpha: 1).setFill()
  NSRect(x: 0, y: 0, width: width, height: height).fill()
  let equalSoFar = (0...i).filter { base.pixels[$0] == head.pixels[$0] }.count
  for (k, b) in [base, head].enumerated() {
    let x = pad + Double(k) * (winSize.w + pad)
    let top = height - header
    text(b.label, NSPoint(x: x, y: top + 9), 15, bold: true)
    let img = NSImage(contentsOfFile: b.windows[i])!
    img.draw(in: NSRect(x: x, y: top - winSize.h, width: winSize.w, height: winSize.h))
    let y0 = pad
    NSColor(white: 0.12, alpha: 1).setFill()
    NSRect(x: x, y: y0, width: winSize.w, height: strip - 34).fill()
    let barW = winSize.w / Double(frames)
    for f in 0...i where f < b.wall.count {
      let h = min(b.wall[f] / maxMs, 1) * (strip - 38)
      (f == i ? NSColor.systemYellow : NSColor(calibratedRed: 0.35, green: 0.7, blue: 0.95, alpha: 1)).setFill()
      NSRect(x: x + Double(f) * barW, y: y0 + 2, width: max(barW - 0.5, 1), height: h).fill()
    }
    let steady = median(b.wall[min(10, b.wall.count)..<b.wall.count])
    text(String(format: "frame %3d  %5.1f ms   median %4.1f ms (frames 10-%d)", i, i < b.wall.count ? b.wall[i] : 0, steady, b.wall.count - 1), NSPoint(x: x, y: y0 + strip - 30), 11, NSColor(white: 0.85, alpha: 1))
  }
  let same = base.pixels[i] == head.pixels[i]
  text("view pixels \(same ? "equal" : "DIFFER") at frame \(i) · \(equalSoFar)/\(i + 1) frames equal so far · bars: each frame's wall time, 0-\(Int(maxMs)) ms", NSPoint(x: pad, y: pad + strip - 14), 11, same ? NSColor.systemGreen : NSColor.systemRed)
  NSGraphicsContext.restoreGraphicsState()
  return rep
}

let framesDir = "\(outDir)/frames"
try? FileManager.default.createDirectory(atPath: framesDir, withIntermediateDirectories: true)
for i in 0..<frames {
  let png = render(i).representation(using: .png, properties: [:])!
  try! png.write(to: URL(fileURLWithPath: String(format: "%@/%04d.png", framesDir, i)))
  if i == still {
    try! png.write(to: URL(fileURLWithPath: "\(outDir)/glass-before-after.png"))
  }
}
let differ = (0..<frames).filter { base.pixels[$0] != head.pixels[$0] }
print("frames \(frames), view pixel hashes differing: \(differ)")
