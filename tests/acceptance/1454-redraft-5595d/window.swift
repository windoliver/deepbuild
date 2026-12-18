import AppKit
import ApplicationServices
import CoreGraphics
import Foundation
import ImageIO
import Vision

func emit(_ value: Any) {
  let data = try! JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed])
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write(Data("\n".utf8))
}
func die(_ text: String) -> Never {
  FileHandle.standardError.write(Data("window: \(text)\n".utf8))
  exit(2)
}
func rect(_ w: [String: Any]) -> CGRect {
  let b = w[kCGWindowBounds as String] as? [String: Double] ?? [:]
  return CGRect(x: b["X"] ?? 0, y: b["Y"] ?? 0, width: b["Width"] ?? 0, height: b["Height"] ?? 0)
}
func list(_ options: CGWindowListOption, _ relative: CGWindowID) -> [[String: Any]] {
  CGWindowListCopyWindowInfo(options, relative) as? [[String: Any]] ?? []
}
func owner(_ w: [String: Any]) -> pid_t { w[kCGWindowOwnerPID as String] as? pid_t ?? 0 }
func layer(_ w: [String: Any]) -> Int { w[kCGWindowLayer as String] as? Int ?? 0 }
func number(_ w: [String: Any]) -> CGWindowID { CGWindowID(w[kCGWindowNumber as String] as? Int ?? 0) }
let args = CommandLine.arguments
guard args.count >= 2 else { die("usage: window <access|find|front|ocr> ...") }
func pid(_ at: Int) -> pid_t {
  guard args.count > at, let p = pid_t(args[at]) else { die("\(args[1]) takes a pid") }
  return p
}
switch args[1] {
case "access":
  let session = CGSessionCopyCurrentDictionary() as? [String: Any]
  let locked = (session?["CGSSessionScreenIsLocked"] as? Bool) ?? false
  let console = (session?[kCGSessionOnConsoleKey as String] as? Bool) ?? false
  emit(["screen": CGPreflightScreenCaptureAccess(), "locked": locked, "console": console] as [String: Any])
case "find":
  let app = pid(2)
  let own = list([.optionAll], kCGNullWindowID).filter { owner($0) == app && layer($0) == 0 && rect($0).width > 1 && rect($0).height > 1 }
  guard let window = own.max(by: { rect($0).width * rect($0).height < rect($1).width * rect($1).height }) else { emit(NSNull()); break }
  let frame = rect(window)
  let above = list([.optionOnScreenAboveWindow, .excludeDesktopElements], number(window)).filter { w in
    owner(w) != app && layer(w) >= 0 && layer(w) < 20 && (w[kCGWindowAlpha as String] as? Double ?? 1) > 0 && rect(w).intersection(frame).width > 1 && rect(w).intersection(frame).height > 1
  }
  emit([
    "id": Int(number(window)),
    "frame": [frame.minX, frame.minY, frame.width, frame.height],
    "onscreen": window[kCGWindowIsOnscreen as String] as? Bool ?? false,
    "above": above.map { w in ["owner": w[kCGWindowOwnerName as String] as? String ?? "pid \(owner(w))", "layer": layer(w)] as [String: Any] },
  ] as [String: Any])
case "front":
  let app = pid(2)
  NSRunningApplication(processIdentifier: app)?.activate(options: [.activateAllWindows])
  let element = AXUIElementCreateApplication(app)
  var windows: AnyObject?
  if AXUIElementCopyAttributeValue(element, kAXWindowsAttribute as CFString, &windows) == .success {
    for window in windows as? [AXUIElement] ?? [] { AXUIElementPerformAction(window, kAXRaiseAction as CFString) }
  }
  emit(true)
case "ocr":
  guard args.count > 2 else { die("ocr takes a PNG") }
  guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: args[2]) as CFURL, nil),
    let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { die("no image at \(args[2])") }
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = true
  do { try VNImageRequestHandler(cgImage: image, options: [:]).perform([request]) } catch { die("Vision failed: \(error)") }
  emit((request.results ?? []).compactMap { $0.topCandidates(1).first?.string })
default:
  die("unknown command \(args[1])")
}
