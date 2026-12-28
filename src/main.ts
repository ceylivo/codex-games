import { AudioEngine } from "./audio";
import { InputManager } from "./input";
import { SaveManager } from "./storage";
import { GameUI } from "./ui";
import "./style.css";
import "./brand.css";

const root = document.querySelector<HTMLElement>("#ui-root");
const canvas = document.querySelector<HTMLCanvasElement>("#world");
const preloader = document.querySelector<HTMLElement>("#loading");

function setLoadingProgress(progress: number, stage: string, detail: string): void {
  const value = Math.max(0, Math.min(100, Math.round(progress)));
  const bar = preloader?.querySelector<HTMLElement>("#loading-progress");
  const progressTrack = preloader?.querySelector<HTMLElement>('[role="progressbar"]');
  const stageLabel = preloader?.querySelector<HTMLElement>("#loading-stage");
  const detailLabel = preloader?.querySelector<HTMLElement>("#loading-detail");

  if (bar) bar.style.width = `${value}%`;
  progressTrack?.setAttribute("aria-valuenow", String(value));
  if (stageLabel) stageLabel.textContent = stage;
  if (detailLabel) detailLabel.textContent = detail;
}

function dismissPreloader(): void {
  if (!preloader?.isConnected) return;

  setLoadingProgress(100, "GRID READY", "WELCOME TO THE NIGHT CIRCUIT");
  // Allow the final progress state to paint before beginning the exit transition.
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      preloader.classList.add("loaded");
      window.setTimeout(() => {
        if (preloader.isConnected) preloader.remove();
      }, 700);
    });
  });
}

function showFatal(message: string): void {
  if (!preloader) {
    console.error("NYXVELO startup failed:", message);
    return;
  }

  preloader.classList.remove("loaded");
  preloader.setAttribute("role", "alert");
  preloader.setAttribute("aria-live", "assertive");
  preloader.innerHTML = `
    <img class="loading-logo" src="/brand/logo/nyxvelo-stacked.svg" alt="NYXVELO" />
    <div class="loading-label">THE GRID IS NOT READY</div>
    <p class="loading-error"></p>
    <button class="primary-cta" id="retry-startup" type="button"><span>TRY AGAIN</span><b>↻</b></button>
  `;
  const errorText = preloader.querySelector<HTMLElement>(".loading-error");
  if (errorText) errorText.textContent = message;
  preloader.querySelector<HTMLButtonElement>("#retry-startup")?.addEventListener("click", () => window.location.reload());
}

async function boot(): Promise<void> {
  if (!root || !canvas) {
    showFatal("The game canvas or interface root is missing. Refresh the page to try again.");
    return;
  }

  setLoadingProgress(10, "CHECKING GRAPHICS", "VERIFYING WEBGL 2 SUPPORT");
  const gl = canvas.getContext("webgl2", { antialias: true });
  if (!gl) {
    showFatal("This device does not support WebGL 2. Try a recent version of Chrome, Edge, Firefox or Safari with hardware acceleration enabled.");
    return;
  }

  const save = new SaveManager();
  const audio = new AudioEngine();
  const input = new InputManager(root);

  try {
    setLoadingProgress(18, "LOADING THE 3D ENGINE", "PREPARING PHYSICS AND RENDERING MODULES");
    const [{ default: RAPIER }, { NightlineGame }] = await Promise.all([
      import("@dimforge/rapier3d-compat"),
      import("./game")
    ]);
    setLoadingProgress(34, "STARTING THE ENGINE", "INITIALISING VEHICLE PHYSICS");
    await RAPIER.init();
    setLoadingProgress(48, "BUILDING THE CIRCUIT", "LOADING THE NIGHT CITY");

    const physics = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const game = new NightlineGame(canvas, physics, save.value.settings.quality, save.value.selectedVehicle);
    game.setControls(() => input.read());
    setLoadingProgress(82, "PREPARING YOUR GARAGE", "CONNECTING THE DRIVER INTERFACE");

    const ui = new GameUI(root, save.value, {
      start: (mode, vehicle) => {
        audio.unlock(save.value.settings.masterVolume);
        game.start(mode, vehicle);
      },
      pause: () => game.pause(),
      resume: () => game.resume(),
      backToMenu: () => game.stopToMenu(),
      camera: () => game.toggleCamera(),
      save: (mutator) => { save.update(mutator); ui.updateSave(structuredClone(save.value)); },
      setting: (quality, shadows) => game.setQuality(quality, shadows),
      volume: (volume) => audio.setVolume(volume),
      vehicleSelected: (vehicle) => game.setPreviewVehicle(vehicle),
      fullscreen: () => {
        if (!document.fullscreenElement) void document.documentElement.requestFullscreen().catch(() => undefined);
        else void document.exitFullscreen();
      },
      soundUnlock: () => audio.unlock(save.value.settings.masterVolume)
    });

    game.callbacks({
      onSnapshot: (snapshot) => {
        ui.update(snapshot);
        audio.update(snapshot.speed, snapshot.drifting, snapshot.gear);
      },
      onFinish: (result) => {
        audio.blip(740, 0.25);
        ui.finish(result);
      },
      onReady: () => audio.blip(620, 0.12),
      onCamera: (mode) => ui.updateCamera(mode),
      onAutoPause: () => ui.show("pause")
    });

    if (save.value.settings.masterVolume === 0) audio.setVolume(0);
    const cameraShortcut = (event: KeyboardEvent) => {
      const editing = event.target instanceof HTMLElement && Boolean(event.target.closest("input, textarea, select, [contenteditable='true']"));
      if (event.key.toLowerCase() === "c" && !event.repeat && !editing) game.toggleCamera();
    };
    document.addEventListener("keydown", cameraShortcut);

    setLoadingProgress(94, "GRID READY", "FINISHING FINAL CHECKS");
    window.setTimeout(dismissPreloader, 240);

    if ("serviceWorker" in navigator && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let didReload = false;
      const reloadWhenControlled = () => {
        if (!hadController && !didReload && navigator.serviceWorker.controller) {
          didReload = true;
          window.location.reload();
        }
      };
      navigator.serviceWorker.addEventListener("controllerchange", reloadWhenControlled);
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).then(reloadWhenControlled).catch((error: unknown) => {
        console.warn("NYXVELO offline cache could not be registered", error);
      });
    }

    window.addEventListener("beforeunload", () => {
      document.removeEventListener("keydown", cameraShortcut);
      input.dispose();
      game.dispose();
      audio.dispose();
      physics.free();
    });
  } catch (error) {
    console.error("NYXVELO boot failed", error);
    input.dispose();
    showFatal("The 3D engine could not initialise. Check your browser's graphics support and refresh the page.");
  }
}

void boot();
