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
func text(_ element: AXUIElement, _ name: String) -> Any {
  guard let value = attribute(element, name) else { return NSNull() }
  if let s = value as? String { return s.isEmpty ? NSNull() : s }
  if let n = value as? NSNumber { return n.stringValue }
  return NSNull()
}
func string(_ element: AXUIElement, _ name: String) -> String? { text(element, name) as? String }
func frame(_ element: AXUIElement) -> [Double] {
  var point = CGPoint.zero
  var size = CGSize.zero
  if let v = attribute(element, kAXPositionAttribute) { AXValueGetValue(v as! AXValue, .cgPoint, &point) }
  if let v = attribute(element, kAXSizeAttribute) { AXValueGetValue(v as! AXValue, .cgSize, &size) }
  return [point.x, point.y, size.width, size.height].map(Double.init)
}
func children(_ element: AXUIElement) -> [AXUIElement] { attribute(element, kAXChildrenAttribute) as? [AXUIElement] ?? [] }
func node(_ element: AXUIElement, _ depth: Int) -> [String: Any] {
  let kids = depth > 60 ? [] : children(element)
  return [
    "role": text(element, kAXRoleAttribute),
    "title": text(element, kAXTitleAttribute),
    "description": text(element, kAXDescriptionAttribute),
    "value": text(element, kAXValueAttribute),
    "identifier": text(element, kAXIdentifierAttribute),
    "frame": frame(element),
    "children": kids.map { node($0, depth + 1) },
  ]
}
func app(_ pid: pid_t) -> AXUIElement {
  let element = AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(element, 5)
  return element
}
func windows(_ pid: pid_t) -> [AXUIElement] { attribute(app(pid), kAXWindowsAttribute) as? [AXUIElement] ?? [] }
func windowList(_ pid: pid_t) -> [[String: Any]] {
  let info = CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as? [[String: Any]] ?? []
  return info.compactMap { w in
    guard (w[kCGWindowOwnerPID as String] as? pid_t) == pid, (w[kCGWindowLayer as String] as? Int) == 0,
      let b = w[kCGWindowBounds as String] as? [String: Double], b["Width"] != nil else { return nil }
    return ["id": w[kCGWindowNumber as String] as? Int ?? 0, "frame": [b["X"] ?? 0, b["Y"] ?? 0, b["Width"] ?? 0, b["Height"] ?? 0]]
  }
}
func find(_ element: AXUIElement, _ id: String, _ depth: Int) -> AXUIElement? {
  if string(element, kAXIdentifierAttribute) == id { return element }
  if depth > 60 { return nil }
  for child in children(element) { if let found = find(child, id, depth + 1) { return found } }
  return nil
}
func findInWindows(_ pid: pid_t, _ id: String) -> AXUIElement? {
  for window in windows(pid) { if let found = find(window, id, 0) { return found } }
  return nil
}
func post(_ pid: pid_t, _ code: CGKeyCode, _ flags: CGEventFlags, _ unicode: [UniChar]? = nil) {
  let source = CGEventSource(stateID: .privateState)
  for down in [true, false] {
    guard let event = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: down) else { die("no key event") }
    event.flags = flags
    if let unicode = unicode { event.keyboardSetUnicodeString(stringLength: unicode.count, unicodeString: unicode) }
    event.postToPid(pid)
    usleep(25_000)
  }
}
let KEYS: [Character: CGKeyCode] = [
  "a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9, "b": 11, "q": 12, "w": 13, "e": 14,
  "r": 15, "y": 16, "t": 17, "1": 18, "2": 19, "3": 20, "4": 21, "6": 22, "5": 23, "=": 24, "9": 25, "7": 26, "-": 27,
  "8": 28, "0": 29, "]": 30, "o": 31, "u": 32, "[": 33, "i": 34, "p": 35, "l": 37, "j": 38, "'": 39, "k": 40, ";": 41,
  "\\": 42, ",": 43, "/": 44, "n": 45, "m": 46, ".": 47, " ": 49, "`": 50,
]
let args = CommandLine.arguments
guard args.count >= 2 else { die("usage: probe <access|windows|tree|place|front|press|presswhen|key|type> ...") }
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
  emit(["ax": AXIsProcessTrusted(), "screen": CGPreflightScreenCaptureAccess(), "locked": locked] as [String: Any])
case "windows":
  let own = windows(pid(2)).map(frame)
  emit(windowList(pid(2)).filter { w in
    let f = w["frame"] as! [Double]
    return own.contains { a in zip(a, f).allSatisfy { abs($0 - $1) < 2 } }
  })
case "tree":
  emit(windows(pid(2)).map { ["frame": frame($0), "tree": node($0, 0)] as [String: Any] })
case "place":
  let largest = windows(pid(2)).max { a, b in
    let (x, y) = (frame(a), frame(b))
    return x[2] * x[3] < y[2] * y[3]
  }
  guard let window = largest else { die("no window to place") }
  var at = CGPoint(x: 0, y: 40)
  var size = CGSize(width: number(3), height: number(4))
  AXUIElementSetAttributeValue(window, kAXPositionAttribute as CFString, AXValueCreate(.cgPoint, &at)!)
  AXUIElementSetAttributeValue(window, kAXSizeAttribute as CFString, AXValueCreate(.cgSize, &size)!)
  emit(frame(window))
case "front":
  NSRunningApplication(processIdentifier: pid(2))?.activate(options: [.activateAllWindows])
  for window in windows(pid(2)) { AXUIElementPerformAction(window, kAXRaiseAction as CFString) }
  emit(true)
case "press":
  guard args.count > 3 else { die("press takes a pid and an identifier") }
  guard let target = findInWindows(pid(2), args[3]) else { emit(["found": false]); break }
  let result = AXUIElementPerformAction(target, kAXPressAction as CFString)
  emit(["found": true, "pressed": result == .success, "code": result.rawValue] as [String: Any])
case "presswhen":
  guard args.count > 4 else { die("presswhen takes a pid, an identifier and the card's value") }
  guard let card = findInWindows(pid(2), "question-card") else { emit(["found": false, "card": NSNull()]); break }
  let value = string(card, kAXValueAttribute)
  guard value == args[4] else { emit(["found": true, "card": value.map { $0 as Any } ?? NSNull(), "pressed": false] as [String: Any]); break }
  guard let target = find(card, args[3], 0) ?? findInWindows(pid(2), args[3]) else { emit(["found": false, "card": value!]); break }
  let result = AXUIElementPerformAction(target, kAXPressAction as CFString)
  emit(["found": true, "card": value!, "pressed": result == .success, "code": result.rawValue] as [String: Any])
case "key":
  var flags: CGEventFlags = []
  if args.contains("cmd") { flags.insert(.maskCommand) }
  if args.contains("shift") { flags.insert(.maskShift) }
  post(pid(2), CGKeyCode(number(3)), flags)
  emit(true)
case "type":
  guard args.count > 3 else { die("type takes a pid and text") }
  for character in args[3] {
    let lower = Character(character.lowercased())
    post(pid(2), KEYS[lower] ?? 0, character.isUppercase ? .maskShift : [], Array(String(character).utf16))
  }
  emit(true)
default:
  die("unknown command \(args[1])")
}
