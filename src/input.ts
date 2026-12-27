export interface DriverInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  nitro: boolean;
}

export class InputManager {
  private keys = new Set<string>();
  private touch = new Map<string, boolean>();
  private gamepad = 0;
  private active = true;

  constructor(private readonly target: HTMLElement) {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.clear);
    document.addEventListener("visibilitychange", this.onVisibility);
    target.addEventListener("contextmenu", (event) => event.preventDefault());
    target.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerUp);
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
    this.keys.add(key);
  };

  private onKeyUp = (event: KeyboardEvent): void => { this.keys.delete(event.key.toLowerCase()); };
  private clear = (): void => { this.keys.clear(); this.touch.clear(); };
  private onVisibility = (): void => {
    this.active = !document.hidden;
    if (!this.active) this.clear();
  };

  private onPointerDown = (event: PointerEvent): void => {
    const control = (event.target as HTMLElement).closest<HTMLElement>("[data-control]")?.dataset.control;
    if (!control) return;
    event.preventDefault();
    this.touch.set(control, true);
    (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
  };

  private onPointerUp = (event: PointerEvent): void => {
    const control = (event.target as HTMLElement).closest<HTMLElement>("[data-control]")?.dataset.control;
    if (control) this.touch.set(control, false);
  };

  read(): DriverInput {
    if (!this.active) return { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
    const pressed = (...names: string[]) => names.some((name) => this.keys.has(name) || this.touch.get(name));
    let steer = Number(pressed("a", "arrowleft", "left")) * -1 + Number(pressed("d", "arrowright", "right"));
    let throttle = Number(pressed("w", "arrowup", "accelerate"));
    let brake = Number(pressed("s", "arrowdown", "brake"));
    const pads = navigator.getGamepads?.() ?? [];
    const pad = pads[this.gamepad] ?? pads.find(Boolean);
    if (pad) {
      const axis = Math.abs(pad.axes[0] ?? 0) > 0.12 ? pad.axes[0] : 0;
      steer = Math.abs(axis) > Math.abs(steer) ? axis : steer;
      throttle = Math.max(throttle, pad.buttons[7]?.value ?? 0, Number(Boolean(pad.buttons[0]?.pressed)));
      brake = Math.max(brake, pad.buttons[6]?.value ?? 0, Number(Boolean(pad.buttons[1]?.pressed)));
    }
    return {
      throttle: Math.min(1, throttle),
      brake: Math.min(1, brake),
      steer: Math.max(-1, Math.min(1, steer)),
      handbrake: pressed(" ", "space", "handbrake") || Boolean(pad?.buttons[2]?.pressed),
      nitro: pressed("shift", "nitro") || Boolean(pad?.buttons[3]?.pressed)
    };
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.clear);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.target.removeEventListener("pointerdown", this.onPointerDown);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("pointercancel", this.onPointerUp);
  }
}