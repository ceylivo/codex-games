export interface SteeringInput {
  left: boolean;
  right: boolean;
  /** Standard browser gamepad X axis: negative is left, positive is right. */
  gamepadAxis?: number;
}

/**
 * Converts hardware input to the game convention: positive steer is left,
 * negative steer is right. The gamepad takes priority outside its dead zone.
 */
export function normalizeSteering(input: SteeringInput): number {
  const axis = Math.max(-1, Math.min(1, input.gamepadAxis ?? 0));
  if (Math.abs(axis) >= 0.12) return -axis;
  return Number(input.left) - Number(input.right);
}

/** Kinematic bicycle yaw delta for the game's -Z forward direction. */
export function steeringYawDelta(steer: number, speed: number, wheelBase: number, maxSteeringAngle: number, dt: number): number {
  return (speed / wheelBase) * Math.tan(steer * maxSteeringAngle) * dt;
}
