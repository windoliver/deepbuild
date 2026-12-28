import AppKit
import Foundation
import Vision

func emit(_ value: Any) {
  let data = try! JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed])
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write(Data("\n".utf8))
}
func die(_ text: String) -> Never {
  FileHandle.standardError.write(Data("probe: \(text)\n".utf8))
  exit(2)
}
func recognize(_ cg: CGImage, scale: Int) -> [String] {
  let (w, h) = (cg.width * scale, cg.height * scale)
  guard let context = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { die("no context") }
  context.interpolationQuality = .high
  context.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = false
  request.minimumTextHeight = 0
  try! VNImageRequestHandler(cgImage: context.makeImage()!).perform([request])
  return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
}

let args = CommandLine.arguments
guard args.count == 4, args[1] == "beside", let image = NSImage(contentsOfFile: args[2]),
      let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil), let perPoint = Double(args[3]), perPoint > 0
else { die("usage: probe beside <picture of the item> <pixels per point>") }

let (w, h) = (cg.width, cg.height)
guard let context = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { die("no context") }
context.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
let px = context.data!.bindMemory(to: UInt8.self, capacity: w * h * 4)
func inked(_ x: Int) -> Bool {
  for y in (h / 5)..<(h - h / 5) {
    var diff = 0
    for c in 0..<3 { diff += abs(Int(px[(y * w + x) * 4 + c]) - Int(px[(y * w) * 4 + c])) }
    if diff > 60 { return true }
  }
  return false
}
let ink = (0..<w).map(inked)
let gap = max(1, Int(2 * perPoint))
var runs: [[Int]] = []
var x = 0
while x < w {
  guard let start = ink[x...].firstIndex(of: true) else { break }
  var end = start
  var blank = 0
  x = start
  while x < w && blank < gap { if ink[x] { end = x; blank = 0 } else { blank += 1 }; x += 1 }
  runs.append([start, end])
}
let points = runs.map { [Double($0[0]) / perPoint, Double($0[1] + 1) / perPoint] }
var lines: [String] = []
if runs.count > 1 {
  let from = max(runs[0][1] + 1, runs[1][0] - gap / 2)
  lines = recognize(cg.cropping(to: CGRect(x: from, y: 0, width: w - from, height: h))!, scale: 3)
}
emit(["runs": points, "lines": lines] as [String: Any])
