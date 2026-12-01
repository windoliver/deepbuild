import AppKit
import ApplicationServices
import CoreGraphics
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

func attribute(_ element: AXUIElement, _ name: String) -> AnyObject? {
  var value: AnyObject?
  return AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success ? value : nil
}

func text(_ element: AXUIElement, _ name: String) -> String? {
  guard let value = attribute(element, name) else { return nil }
  if let s = value as? String { return s.isEmpty ? nil : s }
  if let n = value as? NSNumber { return n.stringValue }
  return nil
}

func frame(_ element: AXUIElement) -> [Double] {
  var point = CGPoint.zero
  var size = CGSize.zero
  if let v = attribute(element, kAXPositionAttribute) { AXValueGetValue(v as! AXValue, .cgPoint, &point) }
  if let v = attribute(element, kAXSizeAttribute) { AXValueGetValue(v as! AXValue, .cgSize, &size) }
  return [point.x, point.y, size.width, size.height].map(Double.init)
}

func node(_ element: AXUIElement, _ depth: Int) -> [String: Any] {
  let children = depth > 40 ? [] : (attribute(element, kAXChildrenAttribute) as? [AXUIElement] ?? [])
  return [
    "role": text(element, kAXRoleAttribute) ?? "",
    "name": text(element, kAXTitleAttribute) ?? text(element, kAXDescriptionAttribute) ?? text(element, kAXValueAttribute) ?? "",
    "frame": frame(element),
    "children": children.map { node($0, depth + 1) },
  ]
}

func application(_ pid: pid_t) -> AXUIElement {
  let element = AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(element, 5)
  return element
}

func axWindows(_ pid: pid_t) -> [AXUIElement] {
  attribute(application(pid), kAXWindowsAttribute) as? [AXUIElement] ?? []
}

func bounds(_ w: [String: Any]) -> [Double]? {
  guard let b = w[kCGWindowBounds as String] as? [String: Double], let width = b["Width"], let height = b["Height"] else { return nil }
  return [b["X"] ?? 0, b["Y"] ?? 0, width, height]
}

func serverWindows(_ pid: pid_t) -> [[String: Any]] {
  let own = axWindows(pid).map(frame)
  let info = CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as? [[String: Any]] ?? []
  return info.compactMap { w in
    guard (w[kCGWindowOwnerPID as String] as? pid_t) == pid, (w[kCGWindowLayer as String] as? Int) == 0, let f = bounds(w) else { return nil }
    guard own.contains(where: { a in zip(a, f).allSatisfy { abs($0 - $1) < 2 } }) else { return nil }
    return ["id": w[kCGWindowNumber as String] as? Int ?? 0, "frame": f, "onscreen": (w[kCGWindowIsOnscreen as String] as? Bool) ?? false]
  }
}

func overlaps(_ a: [Double], _ b: [Double]) -> Bool {
  a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]
}

let args = CommandLine.arguments
guard args.count >= 2 else { die("usage: probe <access|windows|tree|front|covers|ocr> ...") }

func pid(_ at: Int) -> pid_t {
  guard args.count > at, let p = pid_t(args[at]) else { die("\(args[1]) takes a pid") }
  return p
}

func number(_ at: Int) -> Int {
  guard args.count > at, let n = Int(args[at]) else { die("\(args[1]) takes a window number") }
  return n
}

switch args[1] {
case "access":
  let session = CGSessionCopyCurrentDictionary() as? [String: Any] ?? [:]
  emit([
    "ax": AXIsProcessTrusted(),
    "screen": CGPreflightScreenCaptureAccess(),
    "locked": (session["CGSSessionScreenIsLocked"] as? Bool) ?? false,
    "console": (session[kCGSessionOnConsoleKey as String] as? Bool) ?? false,
  ] as [String: Any])
case "windows":
  emit(serverWindows(pid(2)))
case "tree":
  emit(axWindows(pid(2)).map { ["frame": frame($0), "tree": node($0, 0)] as [String: Any] })
case "front":
  NSRunningApplication(processIdentifier: pid(2))?.activate(options: [.activateAllWindows])
  for window in axWindows(pid(2)) { AXUIElementPerformAction(window, kAXRaiseAction as CFString) }
  emit(true)
case "covers":
  let id = number(2)
  let all = CGWindowListCopyWindowInfo([.optionIncludingWindow], CGWindowID(id)) as? [[String: Any]] ?? []
  guard let mine = all.first, let at = bounds(mine) else { die("no window \(id)") }
  let above = CGWindowListCopyWindowInfo([.optionOnScreenAboveWindow, .excludeDesktopElements], CGWindowID(id)) as? [[String: Any]] ?? []
  let covering = above.compactMap { w -> [String: Any]? in
    guard (w[kCGWindowLayer as String] as? Int) == 0, ((w[kCGWindowAlpha as String] as? Double) ?? 1) > 0, let f = bounds(w), overlaps(f, at) else { return nil }
    return ["owner": w[kCGWindowOwnerName as String] as? String ?? "", "frame": f]
  }
  emit(["onscreen": (mine[kCGWindowIsOnscreen as String] as? Bool) ?? false, "covering": covering] as [String: Any])
case "ocr":
  guard args.count > 2, let image = NSImage(contentsOfFile: args[2]), let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else { die("ocr takes a picture") }
  let (w, h) = (Double(cg.width), Double(cg.height))
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = false
  try! VNImageRequestHandler(cgImage: cg).perform([request])
  emit((request.results ?? []).compactMap { line -> [String: Any]? in
    guard let top = line.topCandidates(1).first else { return nil }
    let b = line.boundingBox
    return ["text": top.string, "box": [b.minX * w, (1 - b.maxY) * h, b.width * w, b.height * h]]
  })
default:
  die("unknown command \(args[1])")
}
