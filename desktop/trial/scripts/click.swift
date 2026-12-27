// Clicks once at a place of the screen: swift click.swift X Y. The workflow uses it on the runner's Mac.

import CoreGraphics
import Foundation

let numbers = CommandLine.arguments.dropFirst().compactMap(Double.init)
guard numbers.count == 2 else {
    print("usage: swift click.swift X Y")
    exit(2)
}
let place = CGPoint(x: numbers[0], y: numbers[1])
for type in [CGEventType.mouseMoved, .leftMouseDown, .leftMouseUp] {
    CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: place, mouseButton: .left)?.post(tap: .cghidEventTap)
    usleep(100_000)
}
