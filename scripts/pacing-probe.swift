import AppKit
import ApplicationServices
import CoreGraphics
import Foundation
import QuartzCore

func emit(_ value: Any) {
  let data = try! JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed])
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write(Data("\n".utf8))
}
func die(_ text: String) -> Never {
  FileHandle.standardError.write(Data("pacing-probe: \(text)\n".utf8))
  exit(2)
}
func attribute(_ element: AXUIElement, _ name: String) -> AnyObject? {
  var value: AnyObject?
  return AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success ? value : nil
}
func frame(_ element: AXUIElement) -> [Double] {
  var point = CGPoint.zero
  var size = CGSize.zero
  if let v = attribute(element, kAXPositionAttribute) { AXValueGetValue(v as! AXValue, .cgPoint, &point) }
  if let v = attribute(element, kAXSizeAttribute) { AXValueGetValue(v as! AXValue, .cgSize, &size) }
  return [point.x, point.y, size.width, size.height].map(Double.init)
}
func children(_ element: AXUIElement) -> [AXUIElement] { attribute(element, kAXChildrenAttribute) as? [AXUIElement] ?? [] }
func windows(_ pid: pid_t) -> [AXUIElement] {
  let app = AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(app, 5)
  return attribute(app, kAXWindowsAttribute) as? [AXUIElement] ?? []
}
let menus: Set<String> = [kAXMenuBarRole, kAXMenuBarItemRole, kAXMenuRole, kAXMenuItemRole]
func find(_ element: AXUIElement, _ id: String, _ depth: Int) -> AXUIElement? {
  if (attribute(element, kAXIdentifierAttribute) as? String) == id { return element }
  if depth > 60 || menus.contains(attribute(element, kAXRoleAttribute) as? String ?? "") { return nil }
  for child in children(element) { if let found = find(child, id, depth + 1) { return found } }
  return nil
}
func found(_ pid: pid_t, _ id: String) -> AXUIElement? {
  for window in windows(pid) { if let hit = find(window, id, 0) { return hit } }
  return nil
}
func windowAt(_ pid: pid_t, _ p: CGPoint) -> Int64 {
  let info = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
  for w in info where (w[kCGWindowOwnerPID as String] as? pid_t) == pid && (w[kCGWindowLayer as String] as? Int) == 0 {
    guard let b = w[kCGWindowBounds as String] as? [String: Double] else { continue }
    if p.x >= b["X"]! && p.y >= b["Y"]! && p.x < b["X"]! + b["Width"]! && p.y < b["Y"]! + b["Height"]! {
      return Int64(w[kCGWindowNumber as String] as? Int ?? 0)
    }
  }
  return 0
}
func ownerOnTop(_ p: CGPoint) -> (pid_t, String) {
  let info = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
  for w in info where (w[kCGWindowLayer as String] as? Int) == 0 && (w[kCGWindowAlpha as String] as? Double ?? 0) > 0 {
    guard let b = w[kCGWindowBounds as String] as? [String: Double], p.x >= b["X"]!, p.y >= b["Y"]!, p.x < b["X"]! + b["Width"]!, p.y < b["Y"]! + b["Height"]! else { continue }
    return (w[kCGWindowOwnerPID as String] as? pid_t ?? 0, w[kCGWindowOwnerName as String] as? String ?? "a window")
  }
  return (0, "nothing")
}
func aimed(_ event: CGEvent, _ window: Int64) {
  event.setIntegerValueField(.mouseEventWindowUnderMousePointer, value: window)
  event.setIntegerValueField(.mouseEventWindowUnderMousePointerThatCanHandleThisEvent, value: window)
}

let args = CommandLine.arguments
guard args.count >= 2 else { die("usage: pacing-probe <clock|access|front|place|find|press|hover|scroll> ...") }
func pid() -> pid_t {
  guard args.count > 2, let p = pid_t(args[2]) else { die("\(args[1]) takes a pid") }
  return p
}
func number(_ at: Int) -> Double {
  guard args.count > at, let n = Double(args[at]) else { die("\(args[1]) takes numbers") }
  return n
}

switch args[1] {
case "clock":
  var info = mach_timebase_info_data_t()
  mach_timebase_info(&info)
  let media = CACurrentMediaTime()
  let continuous = Double(mach_continuous_time()) * Double(info.numer) / Double(info.denom)
  emit(["offset_ns": (continuous - media * 1e9).rounded()])
case "access":
  let session = CGSessionCopyCurrentDictionary() as? [String: Any]
  emit(["ax": AXIsProcessTrusted(), "locked": (session?["CGSSessionScreenIsLocked"] as? Bool) ?? false] as [String: Any])
case "front":
  NSRunningApplication(processIdentifier: pid())?.activate(options: [.activateAllWindows])
  for window in windows(pid()) { AXUIElementPerformAction(window, kAXRaiseAction as CFString) }
  emit(true)
case "place":
  guard let window = windows(pid()).first else { die("no window to place") }
  var at = CGPoint(x: number(3), y: number(4))
  var size = CGSize(width: number(5), height: number(6))
  AXUIElementSetAttributeValue(window, kAXPositionAttribute as CFString, AXValueCreate(.cgPoint, &at)!)
  AXUIElementSetAttributeValue(window, kAXSizeAttribute as CFString, AXValueCreate(.cgSize, &size)!)
  emit(frame(window))
case "find":
  guard args.count > 3 else { die("find takes a pid and an identifier") }
  if let hit = found(pid(), args[3]) { emit(["frame": frame(hit), "children": children(hit).count] as [String: Any]) } else { emit(NSNull()) }
case "press":
  guard args.count > 3, let hit = found(pid(), args[3]) else { emit(["pressed": false]); exit(0) }
  emit(["pressed": AXUIElementPerformAction(hit, kAXPressAction as CFString) == .success])
case "hover":
  let at = CGPoint(x: number(3), y: number(4))
  guard let event = CGEvent(mouseEventSource: CGEventSource(stateID: .privateState), mouseType: .mouseMoved, mouseCursorPosition: at, mouseButton: .left) else { die("no pointer event") }
  aimed(event, windowAt(pid(), at))
  event.postToPid(pid())
  emit(true)
case "scroll":
  let at = CGPoint(x: number(3), y: number(4))
  let (dy, steps, apart) = (number(5), Int(number(6)), useconds_t(number(7) * 1000))
  let (top, name) = ownerOnTop(at)
  if top != pid() {
    FileHandle.standardError.write(Data("\(name) covers the app's window at \(Int(at.x)),\(Int(at.y)), so a scroll there wouldn't reach the app".utf8))
    exit(3)
  }
  let back = CGEvent(source: nil)?.location ?? at
  CGWarpMouseCursorPosition(at)
  usleep(30_000)
  let each = Int32((-dy / Double(steps)).rounded())
  for _ in 0..<steps {
    guard let event = CGEvent(scrollWheelEvent2Source: CGEventSource(stateID: .hidSystemState), units: .pixel, wheelCount: 1, wheel1: each, wheel2: 0, wheel3: 0) else { die("no wheel event") }
    event.location = at
    event.post(tap: .cghidEventTap)
    usleep(apart)
  }
  CGWarpMouseCursorPosition(back)
  emit(["window": windowAt(pid(), at)])
default:
  die("unknown command \(args[1])")
}
