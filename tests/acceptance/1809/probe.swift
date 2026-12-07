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
  let kids = depth > 40 ? [] : children(element)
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
func windowList(_ pid: pid_t, layer: Int) -> [[String: Any]] {
  let info = CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as? [[String: Any]] ?? []
  return info.compactMap { w in
    guard (w[kCGWindowOwnerPID as String] as? pid_t) == pid, (w[kCGWindowLayer as String] as? Int) == layer,
      let b = w[kCGWindowBounds as String] as? [String: Double], b["Width"] != nil else { return nil }
    return ["id": w[kCGWindowNumber as String] as? Int ?? 0, "frame": [b["X"] ?? 0, b["Y"] ?? 0, b["Width"] ?? 0, b["Height"] ?? 0]]
  }
}
func barItems(_ pid: pid_t) -> [AXUIElement] {
  guard let value = attribute(app(pid), "AXExtrasMenuBar"), CFGetTypeID(value) == AXUIElementGetTypeID() else { return [] }
  return children(value as! AXUIElement)
}
func statusItems(_ pid: pid_t) -> [AXUIElement] {
  var found = barItems(pid)
  if !found.isEmpty { return found }
  for w in windowList(pid, layer: 25) {
    let f = w["frame"] as! [Double]
    var element: AXUIElement?
    var owner: pid_t = 0
    if AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(f[0] + f[2] / 2), Float(f[1] + f[3] / 2), &element) == .success,
      let e = element, AXUIElementGetPid(e, &owner) == .success, owner == pid { found.append(e) }
  }
  return found
}
func titleOf(_ item: AXUIElement) -> Any {
  (string(item, kAXTitleAttribute) ?? string(item, kAXDescriptionAttribute) ?? string(item, kAXValueAttribute)).map { $0 as Any } ?? NSNull()
}
func openMenu(_ item: AXUIElement) -> AXUIElement? {
  children(item).first { string($0, kAXRoleAttribute) == "AXMenu" && frame($0)[3] > 0 }
}
func post(_ pid: pid_t, _ code: CGKeyCode, _ flags: CGEventFlags) {
  let source = CGEventSource(stateID: .privateState)
  for down in [true, false] {
    guard let event = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: down) else { die("no key event") }
    event.flags = flags
    event.postToPid(pid)
    usleep(25_000)
  }
}
func dockItems() -> [AXUIElement] {
  guard let dock = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.dock").first else { return [] }
  return children(app(dock.processIdentifier)).flatMap { children($0) }.filter { string($0, kAXRoleAttribute) == "AXDockItem" }
}
func urlPath(_ item: AXUIElement) -> String? {
  guard let value = attribute(item, kAXURLAttribute) else { return nil }
  if let url = value as? URL { return url.resolvingSymlinksInPath().path }
  if let s = value as? String { return URL(string: s)?.resolvingSymlinksInPath().path }
  return nil
}

let args = CommandLine.arguments
guard args.count >= 2 else { die("usage: probe <access|windows|tree|front|key|item|pressitem|dock> ...") }
func pid(_ at: Int) -> pid_t {
  guard args.count > at, let p = pid_t(args[at]) else { die("\(args[1]) takes a pid") }
  return p
}

switch args[1] {
case "access":
  let session = CGSessionCopyCurrentDictionary() as? [String: Any]
  let locked = (session?["CGSSessionScreenIsLocked"] as? Bool) ?? false
  emit(["ax": AXIsProcessTrusted(), "screen": CGPreflightScreenCaptureAccess(), "locked": locked] as [String: Any])
case "windows":
  let own = windows(pid(2)).map(frame)
  emit(windowList(pid(2), layer: 0).filter { w in
    let f = w["frame"] as! [Double]
    return own.contains { a in zip(a, f).allSatisfy { abs($0 - $1) < 2 } }
  })
case "tree":
  emit(windows(pid(2)).map { ["frame": frame($0), "tree": node($0, 0)] as [String: Any] })
case "front":
  NSRunningApplication(processIdentifier: pid(2))?.activate(options: [.activateAllWindows])
  for window in windows(pid(2)) { AXUIElementPerformAction(window, kAXRaiseAction as CFString) }
  emit(true)
case "key":
  guard args.count > 3, let code = UInt16(args[3]) else { die("key takes a pid and a key code") }
  var flags: CGEventFlags = []
  if args.contains("cmd") { flags.insert(.maskCommand) }
  if args.contains("shift") { flags.insert(.maskShift) }
  post(pid(2), CGKeyCode(code), flags)
  emit(true)
case "item":
  emit(statusItems(pid(2)).map { ["title": titleOf($0), "frame": frame($0)] as [String: Any] })
case "pressitem":
  guard let item = statusItems(pid(2)).first else { emit(["found": false]); break }
  let result = AXUIElementPerformAction(item, kAXPressAction as CFString)
  usleep(500_000)
  let menu = openMenu(item)
  if let menu = menu { AXUIElementPerformAction(menu, kAXCancelAction as CFString) }
  emit(["found": true, "pressed": result == .success, "code": result.rawValue, "menu": menu != nil] as [String: Any])
case "dock":
  guard args.count > 3 else { die("dock takes a pid and the app's executable") }
  let want = URL(fileURLWithPath: args[3]).resolvingSymlinksInPath().path
  let items = dockItems()
  guard let item = items.first(where: { urlPath($0) == want }) else {
    emit(["found": false, "items": items.map { ["title": titleOf($0), "url": urlPath($0).map { $0 as Any } ?? NSNull()] as [String: Any] }] as [String: Any])
    break
  }
  let result = AXUIElementPerformAction(item, kAXPressAction as CFString)
  emit(["found": true, "pressed": result == .success, "code": result.rawValue] as [String: Any])
default:
  die("unknown command \(args[1])")
}
