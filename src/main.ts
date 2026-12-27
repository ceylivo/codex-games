import RAPIER from "@dimforge/rapier3d-compat";
import { AudioEngine } from "./audio";
import { NightlineGame } from "./game";
import { InputManager } from "./input";
import { SaveManager } from "./storage";
import { GameUI } from "./ui";
import "./style.css";
import "./brand.css";

const root = document.querySelector<HTMLElement>("#ui-root");
const canvas = document.querySelector<HTMLCanvasElement>("#world");
const loading = document.querySelector<HTMLElement>("#loading");

function showFatal(message: string): void {
  if (loading) loading.innerHTML = `<img class="loading-logo" src="/brand/logo/nyxvelo-stacked.svg" alt="NYXVELO" /><h2>CAN'T ENTER THE GRID</h2><p>${message}</p><button class="primary-cta" onclick="location.reload()"><span>TRY AGAIN</span><b>↻</b></button>`;
}

async function boot(): Promise<void> {
  if (!root || !canvas) throw new Error("The game canvas or interface root is missing.");
  const gl = canvas.getContext("webgl2", { antialias: true });
  if (!gl) {
    showFatal("This device does not support WebGL 2. Try a recent version of Chrome, Edge, Firefox or Safari with hardware acceleration enabled.");
    return;
  }
  const save = new SaveManager();
  const audio = new AudioEngine();
  const input = new InputManager(root);
  try {
    await RAPIER.init();
    const physics = new RAPIER.World({ x: 0, y: 0, z: 0 });
    const game = new NightlineGame(canvas, physics, save.value.settings.quality, save.value.selectedVehicle);
    game.setControls(() => input.read());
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
        audio.update(snapshot.speed, snapshot.nitro < 0.95);
      },
      onFinish: (result) => {
        audio.blip(740, 0.25);
        ui.finish(result);
      },
      onReady: () => audio.blip(620, 0.12),
      onCamera: (mode) => ui.updateCamera(mode)
    });
    if (save.value.settings.masterVolume === 0) audio.setVolume(0);
    const hideLoading = () => {
      loading?.classList.add("loaded");
      window.setTimeout(() => loading?.remove(), 700);
    };
    window.setTimeout(hideLoading, 450);
    document.addEventListener("keydown", (event) => {
      if (event.key.toLowerCase() === "c" && !event.repeat) game.toggleCamera();
    });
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
      input.dispose();
      game.dispose();
      audio.dispose();
      physics.free();
    });
  } catch (error) {
    console.error("NYXVELO boot failed", error);
    showFatal("The 3D engine could not initialise. Update your browser and refresh the page.");
  }
}

void boot();