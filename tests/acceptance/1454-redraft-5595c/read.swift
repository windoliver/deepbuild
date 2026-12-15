import AppKit
import CoreGraphics
import Foundation
import Vision

func emit(_ value: Any) {
  let data = try! JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed])
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write(Data("\n".utf8))
}
func die(_ text: String) -> Never {
  FileHandle.standardError.write(Data("read: \(text)\n".utf8))
  exit(2)
}
func bounds(_ window: [String: Any]) -> CGRect {
  guard let b = window[kCGWindowBounds as String] else { return .zero }
  return CGRect(dictionaryRepresentation: b as! CFDictionary) ?? .zero
}
let args = CommandLine.arguments
guard args.count == 3 else { die("usage: read text <png> | read above <window id>") }
switch args[1] {
case "text":
  guard let image = NSImage(contentsOfFile: args[2]),
    let picture = image.cgImage(forProposedRect: nil, context: nil, hints: nil)
  else { die("no picture at \(args[2])") }
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = false
  do { try VNImageRequestHandler(cgImage: picture).perform([request]) } catch { die("text recognition failed: \(error)") }
  emit((request.results ?? []).compactMap { $0.topCandidates(1).first?.string })
case "above":
  guard let id = Int(args[2]) else { die("above takes a window id") }
  let listed = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
  guard let at = listed.firstIndex(where: { ($0[kCGWindowNumber as String] as? Int) == id }) else {
    emit(["shown": false, "asleep": false, "above": [String]()] as [String: Any])
    break
  }
  let owner = listed[at][kCGWindowOwnerPID as String] as? Int
  let frame = bounds(listed[at])
  let dock = Int(CGWindowLevelForKey(.dockWindow))
  let above = listed[..<at].filter { w in
    let layer = w[kCGWindowLayer as String] as? Int ?? 0
    let alpha = w[kCGWindowAlpha as String] as? Double ?? 1
    return (w[kCGWindowOwnerPID as String] as? Int) != owner && layer >= 0 && layer < dock && alpha > 0 && bounds(w).intersects(frame)
  }.map { $0[kCGWindowOwnerName as String] as? String ?? "a window with no owner name" }
  emit(["shown": true, "asleep": CGDisplayIsAsleep(CGMainDisplayID()) != 0, "above": above] as [String: Any])
default:
  die("unknown command \(args[1])")
}
