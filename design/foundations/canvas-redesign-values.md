# Canvas redesign: named values

Build with these names. The source is `design/scripts/canvas-redesign/kit.py`.

## Colours

| Name | Light look | Dark look | Used for |
|---|---|---|---|
| `--plane` | `#cfd3c8` | `#101613` | The surface the frames sit on |
| `--plane-dot` | `#a9afa0` | `#26332c` | Dots of the plane |
| `--panel` | `#ffffff` | `#18211c` | Top bar, side panels, tool bar, menus, dialogs |
| `--panel-2` | `#f3f4ef` | `#222e27` | Fields, pointed-at rows, quiet areas |
| `--panel-3` | `#e8eae2` | `#2c3a32` | Pressed controls |
| `--border` | `#d7dbd1` | `#324238` | Dividers and control outlines |
| `--border-strong` | `#7d887e` | `#6f8578` | Outline of an input or an unticked box |
| `--text` | `#1c2620` | `#e8f0ea` | Main text |
| `--text-muted` | `#4d5a51` | `#a3b6a9` | Secondary text |
| `--text-off` | `#8d978f` | `#6b7d72` | Unavailable controls |
| `--accent` | `#2e6f40` | `#7ee2a0` | Main buttons, active tab, links |
| `--accent-hover` | `#275f37` | `#9aeab5` | Main button pointed at |
| `--on-accent` | `#ffffff` | `#0c1a11` | Text on a main button |
| `--accent-soft` | `#dff3e4` | `#213a2b` | Selected row, active tool |
| `--select` | `#2e6f40` | `#7ee2a0` | Selection outline and handles |
| `--select-halo` | `#ffffff` | `#0c1a11` | 1px ring outside the outline, so it shows on any frame |
| `--guide` | `#c2410c` | `#ff9d6b` | Snapping guides and drop mark |
| `--focus` | `#1d5fd1` | `#8ab4ff` | Keyboard focus ring |
| `--danger` | `#a93822` | `#ff9a85` | Delete and errors |
| `--danger-soft` | `#fbe9e5` | `#3d1f19` | Error background |
| `--warn-soft` | `#fff3cf` | `#3a3014` | Warning background |
| `--warn-text` | `#5c4300` | `#ffe29a` | Warning text |
| `--info-soft` | `#e5eefb` | `#182a42` | Notice background |
| `--info-text` | `#1d3f73` | `#b8d3ff` | Notice text |
| `--ai` | `#6d3fd1` | `#a98bff` | Outline of what AI just changed |
| `--ai-soft` | `#efe8fd` | `#2a2140` | AI chip, AI notice |
| `--ai-text` | `#5a2fb8` | `#d3c2ff` | Text on ai-soft |
| `--comment` | `#8a6410` | `#f0c467` | Comment pins |
| `--on-comment` | `#ffffff` | `#231a04` | Number inside a comment pin |
| `--scrim` | `rgba(20,28,23,.45)` | `rgba(0,0,0,.6)` | Behind a dialog |
| `--shadow` | `0 8px 24px rgba(28,38,32,.18)` | `0 8px 24px rgba(0,0,0,.55)` | Floating bars, menus, dialogs |

## Sizes and type (same in both looks)

| Name | Value | Used for |
|---|---|---|
| `--bar-h` | `52px` | Top bar height |
| `--left-w` | `232px` | Left panel opened out (window 1600px or wider, or pinned) |
| `--left-rail-w` | `56px` | Left panel as it opens in a window under 1600px |
| `--right-w` | `288px` | Right panel, only while something is selected or asked for |
| `--control-h` | `36px` | Buttons, fields, rows, menu items |
| `--tool-h` | `40px` | Tool bar buttons and Insert: an icon, its name and shortcut in a hint |
| `--tool-w` | `40px` | Tool bar button width |
| `--handle` | `9px` | Resize handle square |
| `--pin` | `28px` | Comment pin |
| `--space-1` | `4px` | Between icon and its small label |
| `--space-2` | `8px` | Between controls in a group |
| `--space-3` | `12px` | Panel padding |
| `--space-4` | `16px` | Between groups |
| `--space-6` | `24px` | Dialog padding |
| `--radius-s` | `8px` | Fields, rows, menu items |
| `--radius-m` | `12px` | Buttons, menus, cards |
| `--radius-l` | `16px` | Tool bar, dialogs |
| `--font` | `'Plus Jakarta Sans', system-ui, sans-serif` | All editor text |
| `--text-xs` | `11px` | Section titles, badges |
| `--text-s` | `12px` | Hints, secondary lines |
| `--text-m` | `14px` | Controls and body |
| `--text-l` | `18px` | Dialog titles |

## Times

| Name | Time | Curve | Used for |
|---|---|---|---|
| `--t-press` | 80ms | ease-out | Button goes down |
| `--t-hover` | 120ms | ease-out | Background changes under the pointer; menu appears |
| `--t-drop` | 100ms | linear | Drop mark moves to its new place |
| `--t-panel` | 180ms | ease-out | Panel, tab, dialog appear |
| `--t-look` | 200ms | ease-in-out | Switching between the light and dark look |
| `--t-toast` | 200ms | ease-out | Message slides in |
| `--t-toast-stay` | 6000ms | none | How long a message with Undo stays; it stays while pointed at |
| `--t-zoom` | 250ms | ease-in-out | Zooming into or out of a frame |
| `--t-tip-wait` | 500ms | none | Pointer rest before a hint shows |

With “reduce motion” on in the system, every time above except `--t-tip-wait` and `--t-toast-stay` is 0.
