import ApplicationServices
import Foundation

setvbuf(stdout, nil, _IOLBF, 0)
let pid = pid_t(Int32(CommandLine.arguments[1])!)
let app = AXUIElementCreateApplication(pid)
AXUIElementSetMessagingTimeout(app, 120)
while true {
    let sent = Date().timeIntervalSince1970 * 1000
    var windows: CFTypeRef?
    let code = AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &windows)
    let answered = Date().timeIntervalSince1970 * 1000
    print("[\(sent),\(answered),\(code.rawValue)]")
    usleep(2000)
}
