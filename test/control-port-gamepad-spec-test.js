import assert from 'node:assert/strict';
import { assignGamepads } from '../src/control-port.js';

const devices = { 1: 'joystick', 2: 'joystick' };
const saved = { 1: null, 2: null };
const assigned = { 1: null, 2: null };
const pad = index => ({ index, id: 'Identical controller' });
function check(pads, expected, rule) {
  assignGamepads(pads, devices, saved, assigned);
  assert.deepEqual([assigned[1], assigned[2]], expected, rule);
  console.log('ok  - ' + rule);
}
check([], [null, null], 'no pads leaves both ports idle');
check([null, pad(1)], [null, 1], 'one controller drives only port 2 when both ports are unassigned');
check([pad(0), pad(1)], [0, 1], 'connecting an identical second controller keeps the first player on their port');
check([pad(0), null], [0, null], 'disconnecting one pad never duplicates the other');
saved[2] = 0;
check([pad(0), pad(1)], [1, 0], 'an explicit selection takes priority over automatic assignment');
saved[1] = 0;
check([pad(0)], [null, 0], 'duplicate saved selections still give the pad to one port only');
saved[1] = 1;
check([pad(0), pad(1)], [1, 0], 'reconnection restores distinct saved assignments');
check([null, pad(1)], [1, null], 'a missing saved device cannot borrow the other player’s pad');
devices[1] = 'none';
check([null, pad(1)], [null, 1], 'a single enabled port can use the remaining controller');
devices[1] = 'joystick';
devices[2] = 'keyboardJoystick1';
check([pad(0), pad(1)], [1, null], 'only joystick ports reserve physical controllers');
