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
func string(_ element: AXUIElement, _ name: String) -> Any {
  guard let s = attribute(element, name) as? String, !s.isEmpty else { return NSNull() }
  return s
}
func frame(_ element: AXUIElement) -> [Double] {
  var point = CGPoint.zero
  var size = CGSize.zero
  if let v = attribute(element, kAXPositionAttribute) { AXValueGetValue(v as! AXValue, .cgPoint, &point) }
  if let v = attribute(element, kAXSizeAttribute) { AXValueGetValue(v as! AXValue, .cgSize, &size) }
  return [point.x, point.y, size.width, size.height].map(Double.init)
}
func children(_ element: AXUIElement) -> [AXUIElement] { attribute(element, kAXChildrenAttribute) as? [AXUIElement] ?? [] }
func app(_ pid: pid_t) -> AXUIElement {
  let element = AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(element, 5)
  return element
}
func rect(_ r: NSRect?, _ height: Double) -> Any {
  guard let r = r, r.width > 0 else { return NSNull() }
  return [Double(r.minX), height - Double(r.maxY), Double(r.width), Double(r.height)]
}
func pid(_ args: [String], _ at: Int) -> pid_t {
  guard args.count > at, let p = pid_t(args[at]) else { die("\(args[1]) takes a pid") }
  return p
}
func number(_ args: [String], _ at: Int) -> Double {
  guard args.count > at, let n = Double(args[at]) else { die("\(args[1]) takes numbers") }
  return n
}
func post(_ type: CGEventType, _ at: CGPoint, _ flags: CGEventFlags) {
  guard let event = CGEvent(mouseEventSource: CGEventSource(stateID: .hidSystemState), mouseType: type, mouseCursorPosition: at, mouseButton: .left) else { die("no mouse event") }
  event.flags = flags
  event.post(tap: .cghidEventTap)
}
func command(_ down: Bool) {
  guard let event = CGEvent(keyboardEventSource: CGEventSource(stateID: .hidSystemState), virtualKey: 0x37, keyDown: down) else { die("no key event") }
  event.flags = down ? .maskCommand : []
  event.post(tap: .cghidEventTap)
}
func recognize(_ cg: CGImage, scale: Int) -> [VNRecognizedTextObservation] {
  let (w, h) = (cg.width * scale, cg.height * scale)
  guard let context = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { die("no context") }
  context.interpolationQuality = .high
  context.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = false
  request.minimumTextHeight = 0
  try! VNImageRequestHandler(cgImage: context.makeImage()!).perform([request])
  return request.results ?? []
}

let args = CommandLine.arguments
guard args.count >= 2 else { die("usage: probe <access|item|bar|ocr-in|drag|key> ...") }

switch args[1] {
case "access":
  let session = CGSessionCopyCurrentDictionary() as? [String: Any]
  let locked = (session?["CGSSessionScreenIsLocked"] as? Bool) ?? false
  let main = NSScreen.screens.first { $0.frame.origin == .zero } ?? NSScreen.screens.first
  let height = Double(main?.frame.height ?? 0)
  emit([
    "ax": AXIsProcessTrusted(), "screen": CGPreflightScreenCaptureAccess(), "locked": locked,
    "display": main?.localizedName ?? NSNull(), "width": Double(main?.frame.width ?? 0), "height": height,
    "left": rect(main?.auxiliaryTopLeftArea, height), "right": rect(main?.auxiliaryTopRightArea, height),
  ] as [String: Any])
case "item":
  guard let bar = attribute(app(pid(args, 2)), "AXExtrasMenuBar"), CFGetTypeID(bar) == AXUIElementGetTypeID() else { emit([]); break }
  emit(children(bar as! AXUIElement).map { ["title": string($0, kAXTitleAttribute), "help": string($0, kAXHelpAttribute), "frame": frame($0)] as [String: Any] })
case "bar":
  guard let agent = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.MenuBarAgent").first else { emit(["agent": false, "groups": []] as [String: Any]); break }
  let windows = attribute(app(agent.processIdentifier), kAXWindowsAttribute) as? [AXUIElement] ?? []
  let bars = windows.filter { let f = frame($0); return f[1] == 0 && f[3] > 0 && f[3] <= 60 }
  emit(["agent": true, "groups": bars.flatMap { children($0) }.map { ["frame": frame($0), "shown": !children($0).isEmpty] as [String: Any] }] as [String: Any])
case "beside-mark":
  guard args.count > 3, let image = NSImage(contentsOfFile: args[2]), let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil),
        let perPoint = Double(args[3]) else { die("beside-mark takes a picture of the item and its pixels per point") }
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
  let ink = (0..<w).map(inked)
  let gap = Int(2 * perPoint)
  guard let markStart = ink.firstIndex(of: true) else { emit(["mark": NSNull(), "lines": []] as [String: Any]); break }
  var x = markStart
  var blank = 0
  while x < w && blank < gap { blank = ink[x] ? 0 : blank + 1; x += 1 }
  let markEnd = x - blank
  guard x < w, let titleStart = ink[x...].firstIndex(of: true) else { emit(["mark": [markStart, markEnd], "lines": []] as [String: Any]); break }
  let from = max(markEnd + 1, titleStart - gap / 2)
  let crop = cg.cropping(to: CGRect(x: from, y: 0, width: w - from, height: h))!
  emit(["mark": [markStart, markEnd], "lines": recognize(crop, scale: 3).compactMap { $0.topCandidates(1).first?.string }] as [String: Any])
case "drag":
  let (from, to) = (CGPoint(x: number(args, 2), y: number(args, 3)), CGPoint(x: number(args, 4), y: number(args, 5)))
  let pointer = CGEvent(source: nil)?.location ?? .zero
  command(true)
  usleep(80_000)
  post(.mouseMoved, from, .maskCommand)
  usleep(80_000)
  post(.leftMouseDown, from, .maskCommand)
  usleep(250_000)
  for step in 1...30 {
    let t = Double(step) / 30
    post(.leftMouseDragged, CGPoint(x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t), .maskCommand)
    usleep(20_000)
  }
  usleep(250_000)
  post(.leftMouseUp, to, .maskCommand)
  usleep(80_000)
  command(false)
  usleep(300_000)
  CGWarpMouseCursorPosition(pointer)
  post(.mouseMoved, pointer, [])
  emit(["from": [from.x, from.y], "to": [to.x, to.y], "pointer": [pointer.x, pointer.y]].mapValues { $0.map(Double.init) })
case "key":
  guard args.count > 3, let code = UInt16(args[3]) else { die("key takes a pid and a key code") }
  let source = CGEventSource(stateID: .privateState)
  for down in [true, false] {
    guard let event = CGEvent(keyboardEventSource: source, virtualKey: CGKeyCode(code), keyDown: down) else { die("no key event") }
    if args.contains("cmd") { event.flags = .maskCommand }
    event.postToPid(pid(args, 2))
    usleep(25_000)
  }
  emit(true)
default:
  die("unknown command \(args[1])")
}
