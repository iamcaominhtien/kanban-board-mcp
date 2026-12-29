// An app with one window that goes into full screen after 3 s and leaves it after 25 s.
import AppKit
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let window = NSWindow(contentRect: NSRect(x: 100, y: 100, width: 600, height: 400), styleMask: [.titled, .resizable, .closable], backing: .buffered, defer: false)
window.title = "lab"
window.collectionBehavior = [.fullScreenPrimary]
window.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
DispatchQueue.main.asyncAfter(deadline: .now() + 3) { window.toggleFullScreen(nil) }
DispatchQueue.main.asyncAfter(deadline: .now() + 15) { window.toggleFullScreen(nil) }
DispatchQueue.main.asyncAfter(deadline: .now() + 19) { exit(0) }
app.run()
