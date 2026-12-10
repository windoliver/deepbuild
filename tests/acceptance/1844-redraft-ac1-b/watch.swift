import ApplicationServices
import Foundation

func die(_ text: String) -> Never {
  FileHandle.standardError.write(Data("watch: \(text)\n".utf8))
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
func children(_ element: AXUIElement) -> [AXUIElement] { attribute(element, kAXChildrenAttribute) as? [AXUIElement] ?? [] }
func find(_ element: AXUIElement, _ id: String, _ depth: Int) -> AXUIElement? {
  if string(element, kAXIdentifierAttribute) == id { return element }
  if depth > 60 { return nil }
  for child in children(element) { if let found = find(child, id, depth + 1) { return found } }
  return nil
}
func words(_ element: AXUIElement, _ into: inout [String], _ depth: Int, ownValue: Bool) {
  let names = ownValue ? [kAXTitleAttribute, kAXDescriptionAttribute, kAXValueAttribute] : [kAXTitleAttribute, kAXDescriptionAttribute]
  for name in names { if let s = string(element, name) { into.append(s) } }
  if depth > 60 { return }
  for child in children(element) { words(child, &into, depth + 1, ownValue: true) }
}
func millis() -> Double { Date().timeIntervalSince1970 * 1000 }

let args = CommandLine.arguments
guard args.count == 4, let pid = pid_t(args[1]), let most = Double(args[3]) else { die("usage: watch <pid> <page identifier> <most ms>") }
let page = args[2]
let app = AXUIElementCreateApplication(pid)
AXUIElementSetMessagingTimeout(app, 2)
let start = millis()
var last = ""
var prev = start
while millis() - start < most {
  let at = millis()
  let windows = attribute(app, kAXWindowsAttribute) as? [AXUIElement] ?? []
  var card: Any = NSNull()
  var said: [String] = []
  var whole = true
  if let shownPage = windows.lazy.compactMap({ find($0, page, 0) }).first, let shown = find(shownPage, "question-card", 0) {
    let before = string(shown, kAXValueAttribute)
    words(shown, &said, 0, ownValue: false)
    let after = string(shown, kAXValueAttribute)
    whole = before == after
    card = before ?? NSNull()
  }
  if whole {
    let reading: [String: Any] = ["card": card, "words": said]
    let key = String(data: try! JSONSerialization.data(withJSONObject: reading, options: [.sortedKeys]), encoding: .utf8)!
    if key != last {
      var line = reading
      line["at"] = at
      line["prev"] = prev
      FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: line, options: []))
      FileHandle.standardOutput.write(Data("\n".utf8))
      last = key
    }
  }
  prev = at
  usleep(20_000)
}
