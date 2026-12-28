import { normalizeSteering } from "./steering";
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
  private pointers = new Map<number, { control: string; element: HTMLElement }>();
  private active = true;

  constructor(private readonly target: HTMLElement) {
    window.addEventListener("keydown", this.onKeyDown, { passive: false });
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.clear);
    document.addEventListener("visibilitychange", this.onVisibility);
    target.addEventListener("contextmenu", this.preventContextMenu);
    target.addEventListener("pointerdown", this.onPointerDown, { passive: false });
    target.addEventListener("lostpointercapture", this.onLostPointerCapture);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerUp);
  }

  private preventContextMenu = (event: Event): void => event.preventDefault();

  private onKeyDown = (event: KeyboardEvent): void => {
    const key = event.key.toLowerCase();
    const field = event.target instanceof HTMLElement
      ? event.target.closest("input, textarea, select, [contenteditable='true']")
      : null;
    if (field) return;
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
    this.keys.add(key);
  };

  private onKeyUp = (event: KeyboardEvent): void => { this.keys.delete(event.key.toLowerCase()); };

  private clear = (): void => {
    this.keys.clear();
    for (const { element } of this.pointers.values()) element.classList.remove("is-active");
    this.pointers.clear();
    this.touch.clear();
  };

  private onVisibility = (): void => {
    this.active = !document.hidden;
    if (!this.active) this.clear();
  };

  private onPointerDown = (event: PointerEvent): void => {
    const element = (event.target as HTMLElement).closest<HTMLElement>("[data-control]");
    const control = element?.dataset.control;
    if (!element || !control || event.button !== 0 || this.pointers.has(event.pointerId)) return;
    event.preventDefault();
    this.pointers.set(event.pointerId, { control, element });
    this.touch.set(control, true);
    element.classList.add("is-active");
    try { element.setPointerCapture(event.pointerId); } catch { /* Pointer capture is not available in every embedded browser. */ }
  };

  private releasePointer(pointerId: number): void {
    const pointer = this.pointers.get(pointerId);
    if (!pointer) return;
    this.pointers.delete(pointerId);
    const stillPressed = Array.from(this.pointers.values()).some((active) => active.control === pointer.control);
    if (!stillPressed) {
      this.touch.set(pointer.control, false);
      pointer.element.classList.remove("is-active");
    }
  }

  private onPointerUp = (event: PointerEvent): void => this.releasePointer(event.pointerId);
  private onLostPointerCapture = (event: PointerEvent): void => this.releasePointer(event.pointerId);

  read(): DriverInput {
    if (!this.active) return { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
    const pressed = (...names: string[]) => names.some((name) => this.keys.has(name) || this.touch.get(name) === true);
    const pads = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads?.find((candidate) => candidate?.connected) ?? null;
    const axis = pad?.axes[0] ?? 0;
    const steer = normalizeSteering({
      left: pressed("a", "arrowleft", "left"),
      right: pressed("d", "arrowright", "right"),
      gamepadAxis: axis
    });
    const throttle = Math.max(Number(pressed("w", "arrowup", "accelerate")), pad?.buttons[7]?.value ?? 0, Number(Boolean(pad?.buttons[0]?.pressed)));
    const brake = Math.max(Number(pressed("s", "arrowdown", "brake")), pad?.buttons[6]?.value ?? 0, Number(Boolean(pad?.buttons[1]?.pressed)));
    return {
      throttle: Math.min(1, throttle),
      brake: Math.min(1, brake),
      steer,
      handbrake: pressed(" ", "space", "handbrake") || Boolean(pad?.buttons[2]?.pressed),
      nitro: pressed("shift", "nitro") || Boolean(pad?.buttons[3]?.pressed)
    };
  }

  dispose(): void {
    this.clear();
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.clear);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.target.removeEventListener("contextmenu", this.preventContextMenu);
    this.target.removeEventListener("pointerdown", this.onPointerDown);
    this.target.removeEventListener("lostpointercapture", this.onLostPointerCapture);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("pointercancel", this.onPointerUp);
  }
}
