import AppKit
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
let args = CommandLine.arguments
guard args.count == 4, let pid = pid_t(args[1]), let ms = Double(args[3]) else { die("usage: watch <pid> <page identifier> <ms>") }
let page = args[2]
let app = AXUIElementCreateApplication(pid)
AXUIElementSetMessagingTimeout(app, 2)
let start = Date()
var samples: [[String: Any]] = []
var last = ""
var prev = Date().timeIntervalSince1970 * 1000
while Date().timeIntervalSince(start) * 1000 < ms {
  let at = Date().timeIntervalSince1970 * 1000
  let windows = attribute(app, kAXWindowsAttribute) as? [AXUIElement] ?? []
  var found: AXUIElement? = nil
  for window in windows { if let p = find(window, page, 0) { found = p; break } }
  var card: Any = NSNull()
  var cardTexts: [String] = []
  var pageTexts: [String] = []
  if let found = found {
    words(found, &pageTexts, 0, ownValue: true)
    var shown = find(found, "question-card", 0)
    if shown == nil { for window in windows { if let c = find(window, "question-card", 0) { shown = c; break } } }
    if let shown = shown {
      card = string(shown, kAXValueAttribute) ?? NSNull()
      words(shown, &cardTexts, 0, ownValue: false)
    }
  }
  let sample: [String: Any] = ["card": card, "cardTexts": cardTexts, "pageTexts": pageTexts]
  let key = String(data: try! JSONSerialization.data(withJSONObject: sample, options: [.sortedKeys]), encoding: .utf8)!
  if key != last {
    var kept = sample
    kept["at"] = at
    kept["prev"] = prev
    samples.append(kept)
    last = key
  }
  prev = at
  usleep(20_000)
}
let data = try! JSONSerialization.data(withJSONObject: samples, options: [])
FileHandle.standardOutput.write(data)
FileHandle.standardOutput.write(Data("\n".utf8))
