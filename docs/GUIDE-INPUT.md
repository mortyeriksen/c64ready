<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: Joysticks, gamepads, mice, paddles and the keyboard and touch joysticks on the two control ports of C64 READY., and how to set them up. -->

# Input

Joysticks, mice, paddles and the keyboard and touch sticks on the two control
ports. Part of the [User Guide](USER-GUIDE.md).

## Control Ports

![The Control Ports card with a SWAP PORTS button and Port 1 / Port 2 device selectors. Port 2 is set to Key Joystick 1, showing its row of clickable key chips.](/guide/control-ports.webp)

Models the C64's two control ports.

| Control | What it does |
| --- | --- |
| **SWAP PORTS** | Swaps the devices assigned to Port 1 and Port 2, the quickest fix when a game expects the joystick in the other port. |
| **Port 1 / Port 2** selector | Chooses what's plugged into each port: **None**, **Joystick (gamepad)**, **Touch Joystick** (touch devices only), **Mouse (1351)**, **Mouse (NEOS)**, **Paddle**, **Key Joystick 1**, or **Key Joystick 2**. |

Choosing **Joystick (gamepad)** reveals a **Gamepad** row to bind a detected
physical gamepad to that port. A gamepad controls only one port at a time.
With both ports set to **Joystick** and one controller connected, the other
port shows **Unassigned**. Select the controller there to move it, or connect
a second gamepad. When both ports have a controller, picking the other
port's gamepad swaps them.

> **Default:** Port 2 is a **Key Joystick 1** (arrow keys to move, **J** / **K**
> to fire), so you can play straight away with no gamepad attached.

### Touch Joystick

Choosing **Touch Joystick** (touch devices only) shows a fixed overlay above the
screen and UI: an eight-way circular stick at the lower-left and **B** / **A**
buttons at the lower-right. **A** is FIRE. **B** presses up, which many games use
as a second button. In landscape the controls move to the corners of the screen,
and they stay available in fullscreen:

![The touch joystick in landscape fullscreen: the eight-way circular stick at the lower-left and the A / B fire buttons at the lower-right, over a game (Commando's title screen) filling the display.](/guide/touch-joystick.webp)

### Key Joystick

Choosing a **Key Joystick** shows a row of key chips in the port row, one per
direction and fire button. Tap or click and hold a chip to trigger that
direction or fire, so a key joystick is fully playable by touch on a phone or
tablet with no keyboard, and by mouse too. From the keyboard, Tab to a chip and
hold **Enter** or **Space**. Its **redefine** link opens this dialog:

![The Key Joystick dialog listing Up / Down / Left / Right / Fire A / Fire B bindings with REDEFINE ALL KEYS, RESET TO DEFAULTS and DONE buttons.](/guide/key-joystick.webp)

It maps six roles (up, down, left, right, fire A, fire B) to physical keys.

| Button | What it does |
| --- | --- |
| **REDEFINE ALL KEYS** | Walks through every control in turn, capturing the key you press for each. |
| **RESET TO DEFAULTS** | Restores the default bindings. |
| **DONE** | Closes the dialog. |

Click any single row to rebind just that one control. Defaults for Joy 1 are the
arrow keys with **J** (fire A) and **K** (fire B). Each key joystick has its own
set.
