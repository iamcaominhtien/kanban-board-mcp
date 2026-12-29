// Prints what each sign of full screen says, once a second.
import AppKit
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let sky = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_NOW)
typealias Conn = @convention(c) () -> Int32
typealias Spaces = @convention(c) (Int32) -> Unmanaged<CFArray>
let conn = unsafeBitCast(dlsym(sky, "SLSMainConnectionID"), to: Conn.self)()
let spaces = dlsym(sky, "SLSCopyManagedDisplaySpaces").map { unsafeBitCast($0, to: Spaces.self) }
var turn = 0
func look() {
  turn += 1
  let screen = NSScreen.main!
  print("== \(turn) options=\(app.currentSystemPresentationOptions.rawValue) menuBarVisible=\(NSMenu.menuBarVisible()) frame=\(screen.frame) visible=\(screen.visibleFrame) safeTop=\(screen.safeAreaInsets.top) front=\(NSWorkspace.shared.frontmostApplication?.localizedName ?? "-")")
  if let list = spaces?(conn).takeRetainedValue() as? [[String: Any]] {
    for display in list { if let now = display["Current Space"] as? [String: Any] { print("  space type=\(now["type"] ?? "?") id=\(now["ManagedSpaceID"] ?? "?")") } }
  }
  let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
  for w in list {
    let b = w["kCGWindowBounds"] as? [String: Any] ?? [:]
    print("  \(w["kCGWindowOwnerName"] ?? "?") layer=\(w["kCGWindowLayer"] ?? "?") alpha=\(w["kCGWindowAlpha"] ?? "?") \(b["X"] ?? "")/\(b["Y"] ?? "") \(b["Width"] ?? "")x\(b["Height"] ?? "")")
  }
  fflush(stdout)
}
Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in look(); if turn >= 24 { exit(0) } }
app.run()
