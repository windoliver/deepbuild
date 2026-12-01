import AppKit
import ApplicationServices
import CoreGraphics
import Foundation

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
func string(_ element: AXUIElement, _ name: String) -> String? {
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
func children(_ element: AXUIElement) -> [AXUIElement] { attribute(element, kAXChildrenAttribute) as? [AXUIElement] ?? [] }
func app(_ pid: pid_t) -> AXUIElement {
  let element = AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(element, 5)
  return element
}
func windows(_ pid: pid_t) -> [AXUIElement] { attribute(app(pid), kAXWindowsAttribute) as? [AXUIElement] ?? [] }
func largest(_ pid: pid_t) -> AXUIElement? {
  windows(pid).max { a, b in
    let (x, y) = (frame(a), frame(b))
    return x[2] * x[3] < y[2] * y[3]
  }
}
func find(_ element: AXUIElement, _ depth: Int, _ wanted: (String) -> Bool, _ into: inout [AXUIElement]) {
  if let id = string(element, kAXIdentifierAttribute), wanted(id) { into.append(element) }
  if depth > 60 { return }
  for child in children(element) { find(child, depth + 1, wanted, &into) }
}
func serverWindow(_ pid: pid_t, _ p: CGPoint) -> Int {
  let info = CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as? [[String: Any]] ?? []
  for w in info {
    guard (w[kCGWindowOwnerPID as String] as? pid_t) == pid, (w[kCGWindowLayer as String] as? Int) == 0,
      let b = w[kCGWindowBounds as String] as? [String: Double] else { continue }
    let (x, y, width, height) = (b["X"] ?? 0, b["Y"] ?? 0, b["Width"] ?? 0, b["Height"] ?? 0)
    if p.x >= x && p.y >= y && p.x < x + width && p.y < y + height { return w[kCGWindowNumber as String] as? Int ?? 0 }
  }
  return 0
}
func pointer(_ pid: pid_t, _ type: CGEventType, _ p: CGPoint, _ window: Int) {
  guard let event = CGEvent(mouseEventSource: CGEventSource(stateID: .privateState), mouseType: type, mouseCursorPosition: p, mouseButton: .left) else { die("no pointer event") }
  event.setIntegerValueField(.mouseEventWindowUnderMousePointer, value: Int64(window))
  event.setIntegerValueField(.mouseEventWindowUnderMousePointerThatCanHandleThisEvent, value: Int64(window))
  if type == .leftMouseDown || type == .leftMouseUp { event.setIntegerValueField(.mouseEventClickState, value: 1) }
  event.postToPid(pid)
}
func click(_ pid: pid_t, _ p: CGPoint) -> [String: Any] {
  let window = serverWindow(pid, p)
  let active = NSRunningApplication(processIdentifier: pid)?.isActive ?? false
  pointer(pid, .mouseMoved, p, window)
  usleep(10_000)
  let down = DispatchTime.now().uptimeNanoseconds
  pointer(pid, .leftMouseDown, p, window)
  usleep(60_000)
  pointer(pid, .leftMouseUp, p, window)
  return ["window": window, "active": active, "down": NSNumber(value: down)]
}
func set(_ window: AXUIElement, at: CGPoint?, size: CGSize) {
  if var p = at { AXUIElementSetAttributeValue(window, kAXPositionAttribute as CFString, AXValueCreate(.cgPoint, &p)!) }
  var s = size
  AXUIElementSetAttributeValue(window, kAXSizeAttribute as CFString, AXValueCreate(.cgSize, &s)!)
  if var p = at { AXUIElementSetAttributeValue(window, kAXPositionAttribute as CFString, AXValueCreate(.cgPoint, &p)!) }
}

let args = CommandLine.arguments
guard args.count >= 2 else { die("usage: probe <access|card|frame|shrink-click|click> ...") }
func pid(_ at: Int) -> pid_t {
  guard args.count > at, let p = pid_t(args[at]) else { die("\(args[1]) takes a pid") }
  return p
}
func number(_ at: Int) -> Double {
  guard args.count > at, let n = Double(args[at]) else { die("\(args[1]) takes numbers") }
  return n
}

switch args[1] {
case "access":
  let session = CGSessionCopyCurrentDictionary() as? [String: Any]
  let locked = (session?["CGSSessionScreenIsLocked"] as? Bool) ?? false
  emit(["ax": AXIsProcessTrusted(), "locked": locked] as [String: Any])
case "card":
  let active = NSRunningApplication(processIdentifier: pid(2))?.isActive ?? false
  var seen: Any = NSNull()
  for window in windows(pid(2)) {
    var cards: [AXUIElement] = []
    find(window, 0, { $0 == "question-card" }, &cards)
    guard let card = cards.first else { continue }
    var options: [AXUIElement] = []
    find(card, 0, { $0.hasPrefix("card-option:") }, &options)
    seen = [
      "window": frame(window),
      "active": active,
      "value": string(card, kAXValueAttribute) ?? NSNull(),
      "card": frame(card),
      "options": options.map { ["id": string($0, kAXIdentifierAttribute) ?? "", "frame": frame($0)] as [String: Any] },
    ] as [String: Any]
    break
  }
  emit(seen)
case "frame":
  guard let window = largest(pid(2)) else { die("no window to place") }
  set(window, at: CGPoint(x: number(3), y: number(4)), size: CGSize(width: number(5), height: number(6)))
  emit(frame(window))
case "shrink-click":
  guard let window = largest(pid(2)) else { die("no window to resize") }
  let start = DispatchTime.now().uptimeNanoseconds
  set(window, at: nil, size: CGSize(width: number(3), height: number(4)))
  let resized = DispatchTime.now().uptimeNanoseconds
  var out = click(pid(2), CGPoint(x: number(5), y: number(6)))
  let down = (out["down"] as! NSNumber).uint64Value
  out["resize_ms"] = Double(resized - start) / 1e6
  out["down_after_ms"] = Double(down - start) / 1e6
  out["frame"] = frame(window)
  emit(out)
case "click":
  emit(click(pid(2), CGPoint(x: number(3), y: number(4))))
default:
  die("unknown command \(args[1])")
}
