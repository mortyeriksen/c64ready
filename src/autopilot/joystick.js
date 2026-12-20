// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

export const UP = 1, DOWN = 2, LEFT = 4, RIGHT = 8, FIRE = 16;
// The low byte goes to port 2. Higher bits drive the keyboard matrix.
export const SPACE = 0x100, RETURN = 0x200, F3 = 0x400;
