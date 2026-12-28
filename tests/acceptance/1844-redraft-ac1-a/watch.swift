import ApplicationServices
import Foundation

func die(_ text: String) -> Never {
  FileHandle.standardError.write(Data("watch: \(text)\n".utf8))
  exit(2)
}
func now() -> Double { Date().timeIntervalSince1970 * 1000 }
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
func cardOn(_ windows: [AXUIElement], _ page: String) -> AXUIElement? {
  guard let shown = windows.lazy.compactMap({ find($0, page, 0) }).first else { return nil }
  return find(shown, "question-card", 0) ?? windows.lazy.compactMap({ find($0, "question-card", 0) }).first
}

let args = CommandLine.arguments
guard args.count == 4, let pid = pid_t(args[1]), let ms = Double(args[3]) else { die("usage: watch <pid> <page identifier> <ms>") }
let page = args[2]
let app = AXUIElementCreateApplication(pid)
AXUIElementSetMessagingTimeout(app, 2)
let start = now()
var reads: [[String: Any]] = []
var last = ""
var prevAt = start
while now() - start < ms {
  let at = now()
  let windows = attribute(app, kAXWindowsAttribute) as? [AXUIElement] ?? []
  var texts: [String] = []
  var state: Any = NSNull()
  if let card = cardOn(windows, page) {
    words(card, &texts, 0, ownValue: false)
    state = string(card, kAXValueAttribute) ?? NSNull()
  }
  let end = now()
  let seen: [String: Any] = ["card": state, "texts": texts]
  let key = String(data: try! JSONSerialization.data(withJSONObject: seen, options: [.sortedKeys]), encoding: .utf8)!
  if key != last {
    reads.append(["at": at, "end": end, "prevAt": prevAt, "card": state, "texts": texts])
    last = key
  }
  prevAt = at
  usleep(20_000)
}
FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: reads, options: []))
FileHandle.standardOutput.write(Data("\n".utf8))
