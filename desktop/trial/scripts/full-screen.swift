// Opens a window, puts it into full screen for some seconds and leaves: swiftc full-screen.swift. The workflow uses it on
// the runner's Mac, where nobody can press the keys for it.

import AppKit

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let window = NSWindow(
    contentRect: NSRect(x: 100, y: 100, width: 600, height: 400),
    styleMask: [.titled, .resizable],
    backing: .buffered,
    defer: false
)
window.collectionBehavior = [.fullScreenPrimary]
window.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
for second in [2.0, 10.0] {
    DispatchQueue.main.asyncAfter(deadline: .now() + second) { window.toggleFullScreen(nil) }
}
DispatchQueue.main.asyncAfter(deadline: .now() + 14) { exit(0) }
app.run()
