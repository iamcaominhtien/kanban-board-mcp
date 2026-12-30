// Home of Kanban Board as a Plasma wallpaper, so Plasma draws the icons over it. The app draws the pictures; this
// shows the latest one, tells the app which windows hide the desktop, and passes on a click on a free place. An icon
// keeps its own clicks: the handler below only watches, and stays quiet over an icon or a widget.
import QtQuick 2.15
import QtQuick.Window 2.15
import org.kde.taskmanager 0.1 as TaskManager

Rectangle {
    id: root
    color: "#0e1a3a"

    // written by the app: where it listens, with the word only this session knows
    // `wallpaper` is gone while Plasma takes this wallpaper down
    readonly property string base: (wallpaper && wallpaper.configuration.Url) || ""
    readonly property string screenKey: [Screen.virtualX, Screen.virtualY, Screen.width, Screen.height].join(",")
    property Item watcher: null
    property int frame: 0
    property bool secondShown: false
    property bool waiting: false
    property int misses: 0

    onBaseChanged: restart()
    onScreenKeyChanged: restart()

    function restart() {
        frame = 0;
        waiting = false;
        next();
        report.restart();
    }

    // Asks for the next picture; the app answers when there is one.
    function next() {
        if (!base || waiting) return;
        var request = new XMLHttpRequest();
        var asked = base + screenKey;
        waiting = true;
        request.onreadystatechange = function () {
            if (request.readyState !== XMLHttpRequest.DONE || asked !== base + screenKey) return;
            waiting = false;
            if (request.status !== 200) {
                missed();
                return;
            }
            var answer = JSON.parse(request.responseText);
            misses = 0;
            if (answer.raise) raise(answer.raise);
            if (answer.frame > frame) load(answer.frame);
            else next();
        };
        request.open("GET", base + "/next?screen=" + screenKey + "&after=" + frame);
        request.send();
    }

    // The app is not there: an old board must not look as if it were live.
    function missed() {
        misses += 1;
        if (misses > 1) {
            first.visible = false;
            second.visible = false;
        }
        retry.restart();
    }

    function load(number) {
        frame = number;
        var back = secondShown ? first : second;
        back.source = base + "/frame?screen=" + screenKey + "&n=" + number;
    }

    function shown(image) {
        if (image.status === Image.Error) {
            // ask for the latest again: on a page at rest no newer picture may ever come
            frame = 0;
            missed();
            return;
        }
        if (image.status !== Image.Ready) return;
        secondShown = image === second;
        first.visible = !secondShown;
        second.visible = secondShown;
        next();
    }

    // Brings up the app's window, as a click on it in the task bar does: under Wayland the app may not do that itself.
    function raise(pid) {
        for (var i = 0; i < every.count; i++) {
            var at = every.makeModelIndex(i);
            if (every.data(at, TaskManager.AbstractTasksModel.AppPid) === pid) {
                every.requestActivate(at);
                return;
            }
        }
    }

    function post(path, body) {
        if (!base) return;
        var request = new XMLHttpRequest();
        request.open("POST", base + path);
        request.send(JSON.stringify(body));
    }

    // The name the app knows a key by, or the character it types; "" for one that stays Plasma's: any with Ctrl, Alt
    // or Meta, and the function keys.
    function keyName(event) {
        if (event.modifiers & (Qt.ControlModifier | Qt.AltModifier | Qt.MetaModifier)) return "";
        var names = {};
        names[Qt.Key_Tab] = names[Qt.Key_Backtab] = "Tab";
        names[Qt.Key_Return] = names[Qt.Key_Enter] = "Enter";
        names[Qt.Key_Escape] = "Escape";
        names[Qt.Key_Backspace] = "Backspace";
        names[Qt.Key_Delete] = "Delete";
        names[Qt.Key_Up] = "Up";
        names[Qt.Key_Down] = "Down";
        names[Qt.Key_Left] = "Left";
        names[Qt.Key_Right] = "Right";
        names[Qt.Key_Home] = "Home";
        names[Qt.Key_End] = "End";
        names[Qt.Key_PageUp] = "PageUp";
        names[Qt.Key_PageDown] = "PageDown";
        return names[event.key] || (event.text >= " " ? event.text : "");
    }

    // Whether an icon or a widget lies at this place of the desktop window.
    function taken(item, x, y) {
        var children = item.children;
        for (var i = 0; i < children.length; i++) {
            var child = children[i];
            if (!child || !child.visible || child === root.watcher) continue;
            var at = child.mapFromItem(item, x, y);
            if (child.width > 0 && child.height > 0 && child.contains(at)
                    && /FolderItemDelegate|AppletContainer|AppletInterface_/.test(String(child))) return true;
            if (taken(child, at.x, at.y)) return true;
        }
        return false;
    }

    // the part of the screen that panels leave free, as the containment knows it
    function freeArea() {
        for (var item = root.parent; item; item = item.parent) {
            if (item.availableScreenRect !== undefined) return item.availableScreenRect;
        }
        return Qt.rect(0, 0, root.width, root.height);
    }

    function sendWindows() {
        var windows = [];
        for (var i = 0; i < tasks.count; i++) {
            var window = seen.objectAt(i);
            if (!window || window.hidden || !window.geometry) continue;
            var g = window.geometry;
            windows.push({ x: g.x, y: g.y, width: g.width, height: g.height, fullscreen: window.full });
        }
        var area = freeArea();
        post("/windows", {
            screen: screenKey,
            area: { x: Screen.virtualX + area.x, y: Screen.virtualY + area.y, width: area.width, height: area.height },
            windows: windows
        });
    }

    // the person's own picture, while the app has drawn nothing or does not answer
    Image {
        anchors.fill: parent
        source: (wallpaper && wallpaper.configuration.Before) || ""
        fillMode: Image.PreserveAspectCrop
        asynchronous: true
        visible: !first.visible && !second.visible
    }
    Image { id: first; anchors.fill: parent; cache: false; asynchronous: true; visible: false; onStatusChanged: root.shown(first) }
    Image { id: second; anchors.fill: parent; cache: false; asynchronous: true; visible: false; onStatusChanged: root.shown(second) }

    Timer { id: retry; interval: 1000; onTriggered: root.next() }
    Timer { id: report; interval: 200; onTriggered: root.sendWindows() }

    TaskManager.VirtualDesktopInfo { id: desktops }
    TaskManager.ActivityInfo { id: activities }
    TaskManager.TasksModel {
        id: tasks
        filterByScreen: true
        screenGeometry: Qt.rect(Screen.virtualX, Screen.virtualY, Screen.width, Screen.height)
        filterByVirtualDesktop: true
        virtualDesktop: desktops.currentDesktop
        filterByActivity: true
        activity: activities.currentActivity
        groupMode: TaskManager.TasksModel.GroupDisabled
    }
    // every window, also on another desktop or screen: the one to bring up may be anywhere
    TaskManager.TasksModel {
        id: every
        groupMode: TaskManager.TasksModel.GroupDisabled
    }
    Instantiator {
        id: seen
        model: tasks
        delegate: QtObject {
            readonly property var geometry: model.Geometry
            readonly property bool hidden: model.IsMinimized === true || model.IsWindow !== true
            readonly property bool full: model.IsFullScreen === true
            onGeometryChanged: report.restart()
            onHiddenChanged: report.restart()
            onFullChanged: report.restart()
        }
        onObjectAdded: report.restart()
        onObjectRemoved: report.restart()
    }

    // Lies over the whole desktop and only watches: the icons below get every click as before. A PointHandler, which
    // only looks: a TapHandler here kept icons from opening. A click on a free place gives Home the keyboard, until a
    // click elsewhere takes it back
    Component {
        id: over
        Item {
            id: surface
            anchors.fill: parent
            z: 100000
            Keys.onPressed: {
                var name = root.keyName(event);
                if (!name) return;
                root.post("/key", { screen: root.screenKey, key: name, shift: Boolean(event.modifiers & Qt.ShiftModifier) });
                event.accepted = true;
            }
            PointHandler {
                property point from
                property point last
                acceptedButtons: Qt.LeftButton
                onPointChanged: if (active) last = point.position
                onActiveChanged: {
                    if (active) {
                        from = point.position;
                        last = point.position;
                    } else if (Math.abs(last.x - from.x) < 10 && Math.abs(last.y - from.y) < 10
                            && !root.taken(root.Window.contentItem, last.x, last.y)) {
                        root.post("/tap", { screen: root.screenKey, x: last.x, y: last.y });
                        surface.forceActiveFocus();
                    }
                }
            }
        }
    }

    // the window is there only a moment after the wallpaper is
    Timer {
        interval: 200
        repeat: true
        running: root.watcher === null
        onTriggered: if (root.Window.contentItem) root.watcher = over.createObject(root.Window.contentItem)
    }

    Component.onCompleted: restart()
    Component.onDestruction: if (watcher) watcher.destroy()
}
