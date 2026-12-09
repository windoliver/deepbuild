import AppKit

let sheet = try! JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))) as! [String: Any]
let size = sheet["size"] as! [Int]
let cellW = CGFloat(size[0]), cellH = CGFloat(size[1])
let gap: CGFloat = 16, titleH: CGFloat = 40, headH: CGFloat = 28, noteH: CGFloat = 30, footH: CGFloat = 30
let W = gap + 2 * (cellW + gap)
let H = titleH + headH + cellH + noteH + footH
let drawn = NSColor(calibratedRed: 0.80, green: 0.22, blue: 0.10, alpha: 1)
let kept = NSColor(calibratedRed: 0.05, green: 0.45, blue: 0.20, alpha: 1)

func text(_ s: String, _ x: CGFloat, _ yTop: CGFloat, size: CGFloat, bold: Bool = false, color: NSColor = .black) {
  let font = bold ? NSFont.boldSystemFont(ofSize: size) : NSFont.systemFont(ofSize: size)
  let str = NSAttributedString(string: s, attributes: [.font: font, .foregroundColor: color])
  str.draw(at: NSPoint(x: x, y: H - yTop - str.size().height))
}

for frame in sheet["frames"] as! [[String: Any]] {
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(W), pixelsHigh: Int(H), bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  NSColor(white: 0.97, alpha: 1).setFill()
  NSRect(x: 0, y: 0, width: W, height: H).fill()
  text(frame["title"] as! String, gap, 10, size: 17, bold: true)
  for (i, panel) in (frame["panels"] as! [[String: Any]]).enumerated() {
    let x = gap + CGFloat(i) * (cellW + gap)
    text(panel["head"] as! String, x, titleH + 4, size: 15, bold: true)
    if let im = NSImage(contentsOfFile: panel["img"] as! String) {
      im.draw(in: NSRect(x: x, y: H - titleH - headH - cellH, width: cellW, height: cellH))
    }
    let hot = panel["hot"] as! Bool
    text(panel["note"] as! String, x, titleH + headH + cellH + 6, size: 14, bold: true, color: hot ? drawn : kept)
  }
  text(frame["foot"] as! String, gap, titleH + headH + cellH + noteH + 6, size: 13, color: NSColor(white: 0.3, alpha: 1))
  NSGraphicsContext.restoreGraphicsState()
  try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: frame["out"] as! String))
}
