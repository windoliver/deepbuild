import AppKit

let args = CommandLine.arguments
let manifest = try! JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: args[1]))) as! [String: Any]
let output = args[2]
let title = manifest["title"] as! String
let cols = manifest["cols"] as! [String]
let rows = manifest["rows"] as! [[String: Any]]
let notes = manifest["notes"] as? [String] ?? []

let cellW: CGFloat = 480, cellH: CGFloat = 240, gap: CGFloat = 12, rowLabelW: CGFloat = 330, head: CGFloat = 70, colHead: CGFloat = 30
let noteH: CGFloat = CGFloat(notes.count) * 22 + (notes.isEmpty ? 0 : 16)
let W = rowLabelW + CGFloat(cols.count) * (cellW + gap) + gap
let H = head + colHead + CGFloat(rows.count) * (cellH + gap) + gap + noteH

let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(W), pixelsHigh: Int(H), bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
NSColor(white: 0.97, alpha: 1).setFill()
NSRect(x: 0, y: 0, width: W, height: H).fill()

func text(_ s: String, _ x: CGFloat, _ yTop: CGFloat, size: CGFloat, bold: Bool = false, color: NSColor = .black) {
  let font = bold ? NSFont.boldSystemFont(ofSize: size) : NSFont.systemFont(ofSize: size)
  let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color]
  let str = NSAttributedString(string: s, attributes: attrs)
  str.draw(at: NSPoint(x: x, y: H - yTop - str.size().height))
}

text(title, gap, 14, size: 22, bold: true)
if let sub = manifest["subtitle"] as? String { text(sub, gap, 44, size: 14, color: NSColor(white: 0.3, alpha: 1)) }
for (i, c) in cols.enumerated() { text(c, rowLabelW + CGFloat(i) * (cellW + gap) + gap, head + 4, size: 16, bold: true) }
for (r, row) in rows.enumerated() {
  let top = head + colHead + CGFloat(r) * (cellH + gap) + gap
  let labels = (row["label"] as! String).components(separatedBy: "\n")
  for (k, l) in labels.enumerated() { text(l, gap, top + 90 + CGFloat(k) * 22, size: k == 0 ? 17 : 13, bold: k == 0, color: k == 0 ? .black : NSColor(white: 0.35, alpha: 1)) }
  let cells = row["cells"] as! [String]
  for (i, p) in cells.enumerated() {
    guard let im = NSImage(contentsOfFile: p) else { continue }
    let x = rowLabelW + CGFloat(i) * (cellW + gap) + gap
    im.draw(in: NSRect(x: x, y: H - top - cellH, width: cellW, height: cellH))
  }
}
for (k, n) in notes.enumerated() { text(n, gap, H - noteH + 8 + CGFloat(k) * 22, size: 13, color: NSColor(white: 0.2, alpha: 1)) }
NSGraphicsContext.restoreGraphicsState()
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: output))
