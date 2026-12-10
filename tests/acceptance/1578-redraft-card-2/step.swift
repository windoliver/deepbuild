import AppKit
import ApplicationServices
import Foundation

func emit(_ value: Any) {
  let data = try! JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed])
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write(Data("\n".utf8))
}
func die(_ text: String) -> Never {
  FileHandle.standardError.write(Data("step: \(text)\n".utf8))
  exit(2)
}
func now() -> Double { Date().timeIntervalSince1970 * 1000 }

var longest = 0.0
func timedAttribute(_ element: AXUIElement, _ name: String) -> AnyObject? {
  var value: AnyObject?
  let start = now()
  let result = AXUIElementCopyAttributeValue(element, name as CFString, &value)
  longest = max(longest, now() - start)
  return result == .success ? value : nil
}
func text(_ element: AXUIElement, _ name: String) -> String? {
  guard let value = timedAttribute(element, name) else { return nil }
  if let s = value as? String { return s.isEmpty ? nil : s }
  if let n = value as? NSNumber { return n.stringValue }
  return nil
}
func nameOf(_ element: AXUIElement) -> String? {
  text(element, kAXTitleAttribute) ?? text(element, kAXDescriptionAttribute) ?? text(element, kAXValueAttribute)
}
func matches(_ element: AXUIElement, _ wanted: String, _ role: String?) -> Bool {
  guard let name = nameOf(element), name.contains(wanted) else { return false }
  return role == nil || text(element, kAXRoleAttribute) == role
}
func find(_ element: AXUIElement, _ wanted: String, _ role: String?, _ depth: Int) -> AXUIElement? {
  if matches(element, wanted, role) { return element }
  if depth > 40 { return nil }
  for child in timedAttribute(element, kAXChildrenAttribute) as? [AXUIElement] ?? [] {
    if let found = find(child, wanted, role, depth + 1) { return found }
  }
  return nil
}

let args = CommandLine.arguments
guard args.count == 8, let pid = pid_t(args[2]), let watch = Double(args[7]) else {
  die("usage: step press <pid> <text> <role|-> <shown text|-> <shown role|-> <watch ms>")
}
let pressRole = args[4] == "-" ? nil : args[4]
let shownText = args[5] == "-" ? nil : args[5]
let shownRole = args[6] == "-" ? nil : args[6]
let application = AXUIElementCreateApplication(pid)
AXUIElementSetMessagingTimeout(application, 10)
func windows() -> [AXUIElement] { timedAttribute(application, kAXWindowsAttribute) as? [AXUIElement] ?? [] }

var target: AXUIElement?
for window in windows() {
  if let found = find(window, args[3], pressRole, 0) { target = found; break }
}
guard let pressed = target else {
  emit(["found": false])
  exit(0)
}
longest = 0
let at = now()
let result = AXUIElementPerformAction(pressed, kAXPressAction as CFString)
let pressMs = now() - at
longest = max(longest, pressMs)
var shownMs: Double?
while now() - at < watch || (shownText != nil && shownMs == nil && now() - at < 60000) {
  if let wanted = shownText, shownMs == nil {
    for window in windows() where find(window, wanted, shownRole, 0) != nil {
      shownMs = now() - at
      break
    }
  } else {
    _ = windows().first.map { timedAttribute($0, kAXChildrenAttribute) }
  }
}
var out: [String: Any] = ["found": true, "pressed": result == .success, "code": result.rawValue, "at": at, "pressMs": pressMs, "longestMs": longest, "endedAt": now()]
if let ms = shownMs { out["shownMs"] = ms }
emit(out)
