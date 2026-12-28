import CoreGraphics
import Foundation

func emit(_ value: Any) {
  let data = try! JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed])
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write(Data("\n".utf8))
}

let args = CommandLine.arguments
guard args.count >= 3, let pid = pid_t(args[1]), let id = UInt32(args[2]) else {
  FileHandle.standardError.write(Data("usage: cover <pid> <window id>\n".utf8))
  exit(2)
}

func rect(_ window: [String: Any]) -> CGRect {
  let b = window[kCGWindowBounds as String] as? [String: Double] ?? [:]
  return CGRect(x: b["X"] ?? 0, y: b["Y"] ?? 0, width: b["Width"] ?? 0, height: b["Height"] ?? 0)
}

let session = CGSessionCopyCurrentDictionary() as? [String: Any] ?? [:]
let locked = (session["CGSSessionScreenIsLocked"] as? Bool) ?? false
let own = (CGWindowListCopyWindowInfo([.optionIncludingWindow], CGWindowID(id)) as? [[String: Any]] ?? []).first
let frame = own.map(rect) ?? CGRect.zero
let onscreen = (own?[kCGWindowIsOnscreen as String] as? Bool) ?? false
let above = CGWindowListCopyWindowInfo([.optionOnScreenAboveWindow, .excludeDesktopElements], CGWindowID(id)) as? [[String: Any]] ?? []
var covered = 0.0
for window in above {
  let owner = window[kCGWindowOwnerPID as String] as? pid_t
  let layer = (window[kCGWindowLayer as String] as? Int) ?? 0
  let alpha = (window[kCGWindowAlpha as String] as? Double) ?? 1
  if owner == pid || layer < 0 || layer > 8 || alpha <= 0.05 { continue }
  let cut = rect(window).intersection(frame)
  if !cut.isNull { covered += Double(cut.width) * Double(cut.height) }
}
let area = Double(frame.width) * Double(frame.height)
emit(["locked": locked, "onscreen": onscreen, "covered": area > 0 ? min(1, covered / area) : 0] as [String: Any])
