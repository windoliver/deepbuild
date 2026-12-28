import AppKit
import Foundation
import Vision

func emit(_ value: Any) {
  let data = try! JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed])
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write(Data("\n".utf8))
}
func die(_ text: String) -> Never {
  FileHandle.standardError.write(Data("beside: \(text)\n".utf8))
  exit(2)
}

let args = CommandLine.arguments
guard args.count == 3, let image = NSImage(contentsOfFile: args[1]), let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil),
      let perPoint = Double(args[2]), perPoint > 0 else { die("usage: beside <picture of the item> <pixels per point>") }
let (w, h) = (cg.width, cg.height)
guard let context = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { die("no context") }
context.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
let px = context.data!.bindMemory(to: UInt8.self, capacity: w * h * 4)

func inked(_ x: Int) -> Bool {
  for y in (h / 5)..<(h - h / 5) {
    var diff = 0
    for c in 0..<3 { diff += abs(Int(px[(y * w + x) * 4 + c]) - Int(px[(y * w) * 4 + c])) }
    if diff > 90 { return true }
  }
  return false
}
let gap = max(1, Int(2 * perPoint))
var runs: [(Int, Int)] = []
for x in 0..<w where inked(x) {
  if let last = runs.last, x - last.1 <= gap { runs[runs.count - 1].1 = x } else { runs.append((x, x)) }
}
func points(_ from: Int, _ to: Int) -> [Double] { [Double(from) / perPoint, Double(to + 1) / perPoint] }

func recognize(_ crop: CGImage) -> [String] {
  let (cw, ch) = (crop.width * 3, crop.height * 3)
  guard let big = CGContext(data: nil, width: cw, height: ch, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { die("no context") }
  big.interpolationQuality = .high
  big.draw(crop, in: CGRect(x: 0, y: 0, width: cw, height: ch))
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = false
  request.minimumTextHeight = 0
  try! VNImageRequestHandler(cgImage: big.makeImage()!).perform([request])
  return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
}

guard let mark = runs.first else { emit(["mark": NSNull(), "title": NSNull(), "lines": []] as [String: Any]); exit(0) }
let rest = runs.dropFirst()
guard let firstTitle = rest.first, let lastTitle = rest.last else { emit(["mark": points(mark.0, mark.1), "title": NSNull(), "lines": []] as [String: Any]); exit(0) }
let from = max(mark.1 + 1, firstTitle.0 - gap / 2)
let crop = cg.cropping(to: CGRect(x: from, y: 0, width: w - from, height: h))!
emit(["mark": points(mark.0, mark.1), "title": points(firstTitle.0, lastTitle.1), "lines": recognize(crop)] as [String: Any])
