import AppKit

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
var items: [NSStatusItem] = []
for (n, arg) in CommandLine.arguments.dropFirst().enumerated() {
  if let length = Double(arg) {
    let item = NSStatusBar.system.statusItem(withLength: CGFloat(length))
    item.button?.title = "c\(n)"
    items.append(item)
  } else {
    let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    item.button?.title = arg
    items.append(item)
  }
}
FileHandle.standardOutput.write(Data("ready \(items.count)\n".utf8))
app.run()
