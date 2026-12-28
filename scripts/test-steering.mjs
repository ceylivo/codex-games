import assert from "node:assert/strict";
import { normalizeSteering, steeringYawDelta } from "../src/steering.js";

assert.equal(normalizeSteering({ left: true, right: false }), 1, "keyboard/touch left must become positive-left steering");
assert.equal(normalizeSteering({ left: false, right: true }), -1, "keyboard/touch right must become negative-right steering");
assert.equal(normalizeSteering({ left: true, right: true }), 0, "opposed digital inputs cancel");
assert.equal(normalizeSteering({ left: false, right: false, gamepadAxis: -1 }), 1, "standard gamepad left axis maps to positive-left");
assert.equal(normalizeSteering({ left: false, right: false, gamepadAxis: 1 }), -1, "standard gamepad right axis maps to negative-right");
assert.equal(normalizeSteering({ left: true, right: false, gamepadAxis: -0.08 }), 1, "gamepad noise inside the dead zone does not override keyboard input");
assert.ok(steeringYawDelta(1, 12, 2.7, 0.48, 1 / 60) > 0, "positive steering turns left while moving forward");
assert.ok(steeringYawDelta(-1, 12, 2.7, 0.48, 1 / 60) < 0, "negative steering turns right while moving forward");
assert.ok(steeringYawDelta(1, -8, 2.7, 0.48, 1 / 60) < 0, "reverse motion reverses yaw response");
console.log("NYXVELO steering-direction checks passed.");
