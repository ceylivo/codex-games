/**
 * Convert device-specific steering into NYXVELO's positive-left convention.
 * Standard browser gamepad X axes are negative for left and positive for right.
 */
export function normalizeSteering(input) {
  const axis = Math.max(-1, Math.min(1, input.gamepadAxis ?? 0));
  if (Math.abs(axis) >= 0.12) return -axis;
  return Number(input.left) - Number(input.right);
}

/** Bicycle-model yaw delta for a vehicle whose local forward axis is -Z. */
export function steeringYawDelta(steer, speed, wheelBase, maxSteeringAngle, dt) {
  return (speed / wheelBase) * Math.tan(steer * maxSteeringAngle) * dt;
}
