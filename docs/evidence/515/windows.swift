import CoreGraphics
import Foundation

let pid = Int32(CommandLine.arguments[1])!
let info = CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as? [[String: Any]] ?? []
let windows = info.compactMap { w -> [String: Any]? in
  guard (w[kCGWindowOwnerPID as String] as? Int32) == pid, (w[kCGWindowLayer as String] as? Int) == 0,
    let b = w[kCGWindowBounds as String] as? [String: Double] else { return nil }
  return ["id": w[kCGWindowNumber as String] as? Int ?? 0, "w": b["Width"] ?? 0, "h": b["Height"] ?? 0,
    "onscreen": w[kCGWindowIsOnscreen as String] as? Bool ?? false]
}
print(String(data: try! JSONSerialization.data(withJSONObject: windows), encoding: .utf8)!)
