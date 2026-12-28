export interface SteeringInput {
  left: boolean;
  right: boolean;
  gamepadAxis?: number;
}
export declare function normalizeSteering(input: SteeringInput): number;
export declare function steeringYawDelta(steer: number, speed: number, wheelBase: number, maxSteeringAngle: number, dt: number): number;
