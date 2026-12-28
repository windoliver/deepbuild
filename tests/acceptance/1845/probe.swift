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
func children(_ element: AXUIElement) -> [AXUIElement] { attribute(element, kAXChildrenAttribute) as? [AXUIElement] ?? [] }
func identifiers(_ element: AXUIElement, _ depth: Int, _ into: inout [String]) {
  if let id = attribute(element, kAXIdentifierAttribute) as? String, !id.isEmpty { into.append(id) }
  if depth > 60 { return }
  for child in children(element) { identifiers(child, depth + 1, &into) }
}
func app(_ pid: pid_t) -> AXUIElement {
  let element = AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(element, 5)
  return element
}
func windows(_ pid: pid_t) -> [AXUIElement] { attribute(app(pid), kAXWindowsAttribute) as? [AXUIElement] ?? [] }
func onScreen(_ pid: pid_t) -> [[String: Any]] {
  let info = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
  return info.compactMap { w in
    guard (w[kCGWindowOwnerPID as String] as? pid_t) == pid, (w[kCGWindowLayer as String] as? Int) == 0,
      let b = w[kCGWindowBounds as String] as? [String: Double], (b["Width"] ?? 0) > 1 else { return nil }
    return ["id": w[kCGWindowNumber as String] as? Int ?? 0, "frame": [b["X"] ?? 0, b["Y"] ?? 0, b["Width"] ?? 0, b["Height"] ?? 0]]
  }
}
let args = CommandLine.arguments
guard args.count > 1 else { die("usage: probe access | state <pid> | front <pid>") }
func pid(_ at: Int) -> pid_t {
  guard args.count > at, let p = pid_t(args[at]) else { die("\(args[1]) takes a pid") }
  return p
}
switch args[1] {
case "access":
  let session = CGSessionCopyCurrentDictionary() as? [String: Any]
  let locked = (session?["CGSSessionScreenIsLocked"] as? Bool) ?? false
  emit(["ax": AXIsProcessTrusted(), "screen": CGPreflightScreenCaptureAccess(), "locked": locked, "displays": NSScreen.screens.count] as [String: Any])
case "state":
  let target = app(pid(2))
  let focused = attribute(target, kAXFocusedWindowAttribute).map { $0 as! AXUIElement }
  let main = focused.flatMap { attribute($0, kAXMainAttribute) as? Bool } ?? false
  var ids: [String] = []
  for window in windows(pid(2)) { identifiers(window, 0, &ids) }
  emit([
    "front": NSWorkspace.shared.frontmostApplication.map { Int($0.processIdentifier) } ?? -1,
    "frontmost": (attribute(target, kAXFrontmostAttribute) as? Bool) ?? false,
    "focusedWindow": focused != nil,
    "main": main,
    "windows": onScreen(pid(2)),
    "ids": ids,
  ] as [String: Any])
case "front":
  NSRunningApplication(processIdentifier: pid(2))?.activate(options: [.activateAllWindows])
  for window in windows(pid(2)) {
    AXUIElementPerformAction(window, kAXRaiseAction as CFString)
    AXUIElementSetAttributeValue(window, kAXMainAttribute as CFString, kCFBooleanTrue)
  }
  AXUIElementSetAttributeValue(app(pid(2)), kAXFrontmostAttribute as CFString, kCFBooleanTrue)
  emit(true)
default:
  die("unknown command \(args[1])")
}
